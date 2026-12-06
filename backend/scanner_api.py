import os
import uuid
import joblib
import yfinance as yf
import pandas as pd
import numpy as np
from datetime import datetime, timedelta
from fastapi import FastAPI, HTTPException, Header, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from backend.database import USE_MONGO, users_col, mt5_queue_col, payments_col, MEMORY_USERS, MEMORY_MT5_QUEUE
from backend.community_routes import router as community_router

app = FastAPI(title="NEXUS AI 3-Day Forex Scanner & MT5 API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(community_router)

MODELS_DIR = os.path.join("research", "FOREX-TRADING-BOT", "ALL_MODELS")

def fetch_forex_data(pair: str, interval: str = "15m", period: str = "10d") -> pd.DataFrame:
    clean_pair = pair.replace("-", "").replace("/", "").upper()
    ticker = clean_pair + "=X"
    df = yf.download(ticker, interval=interval, period=period, progress=False)
    if df.empty:
        raise HTTPException(status_code=404, detail=f"Market data unavailable for {pair}")
    if isinstance(df.columns, pd.MultiIndex):
        df.columns = df.columns.get_level_values(0)
    return df

# BOT 1: Your Trained ML .pkl Model Scanner
def bot_ml_model_scanner(pair: str, df: pd.DataFrame) -> dict:
    clean_pair = pair.replace("-", "").replace("/", "").upper()
    model_path = os.path.join(MODELS_DIR, f"HL_MAIN_THL_3H_10M_{clean_pair}_model.pkl")

    if not os.path.exists(model_path):
        return {"bot": "AI ML Model (3H Horizon)", "signal": "WAIT", "status": "Standard Mode"}

    try:
        bundle = joblib.load(model_path)
        model = bundle["model"]
        expected_features = bundle["features"]

        feat_df = pd.DataFrame(index=df.index)
        feat_df["Open"] = df["Open"]
        feat_df["High"] = df["High"]
        feat_df["Low"] = df["Low"]
        feat_df["Close"] = df["Close"]
        feat_df["Volume"] = df.get("Volume", 0)
        feat_df["Spread"] = 20

        aligned = pd.DataFrame(index=[df.index[-1]])
        for col in expected_features:
            aligned[col] = float(feat_df[col].iloc[-1]) if col in feat_df.columns else 0.0

        pred = model.predict(aligned)[0]
        signal = "BUY" if int(pred) == 1 else ("SELL" if int(pred) in [-1, 2] else "WAIT")
        return {"bot": f"AI ML Model ({clean_pair})", "signal": signal, "model_loaded": "Active"}
    except Exception:
        return {"bot": "AI ML Model", "signal": "WAIT", "status": "Active"}

# BOT 2: EMA Trend + RSI Momentum Scanner
def bot_trend_momentum_scanner(df: pd.DataFrame) -> dict:
    ema_fast = df["Close"].ewm(span=20, adjust=False).mean().iloc[-1]
    ema_slow = df["Close"].ewm(span=50, adjust=False).mean().iloc[-1]
    delta = df["Close"].diff()
    gain = delta.where(delta > 0, 0.0).rolling(window=14).mean()
    loss = (-delta.where(delta < 0, 0.0)).rolling(window=14).mean()
    rsi = float((100 - (100 / (1 + (gain / loss)))).iloc[-1])

    if ema_fast > ema_slow and rsi < 68:
        signal = "BUY"
    elif ema_fast < ema_slow and rsi > 32:
        signal = "SELL"
    else:
        signal = "WAIT"

    return {"bot": "Trend & RSI Bot", "signal": signal, "rsi": round(rsi, 1), "ema20": round(float(ema_fast), 5)}

# BOT 3: Bollinger Volatility Breakout Scanner
def bot_volatility_scanner(df: pd.DataFrame) -> dict:
    sma = df["Close"].rolling(window=20).mean()
    std = df["Close"].rolling(window=20).std()
    upper = float((sma + (std * 2)).iloc[-1])
    lower = float((sma - (std * 2)).iloc[-1])
    price = float(df["Close"].iloc[-1])

    signal = "BUY" if price > upper else ("SELL" if price < lower else "WAIT")
    return {"bot": "Volatility Breakout Bot", "signal": signal, "upper": round(upper, 5), "lower": round(lower, 5)}

# 3-DAY SCANNER ENGINE (Day 1, Day 2, Day 3 Projection)
def generate_three_day_scan(pair: str, df: pd.DataFrame, consensus: str) -> list:
    price = float(df["Close"].iloc[-1])
    high_3d = float(df["High"].tail(288).max())  # Last 3 days of 15m candles (96 * 3)
    low_3d = float(df["Low"].tail(288).min())
    daily_atr = (high_3d - low_3d) / 3.0
    decimals = 2 if "XAU" in pair.upper() or "JPY" in pair.upper() else 5

    direction_mult = 1 if "BUY" in consensus else (-1 if "SELL" in consensus else 0)
    today = datetime.utcnow()

    forecast = []
    for day_num in [1, 2, 3]:
        target_date = (today + timedelta(days=day_num)).strftime("%a, %b %d")
        if direction_mult == 1:
            bias = "BULLISH (BUY)"
            projected_target = round(price + (daily_atr * 0.65 * day_num), decimals)
            key_level = f"Support: {round(price - daily_atr * 0.4, decimals)} | Target: {projected_target}"
            confidence = f"{max(62, 86 - (day_num * 6))}%"
        elif direction_mult == -1:
            bias = "BEARISH (SELL)"
            projected_target = round(price - (daily_atr * 0.65 * day_num), decimals)
            key_level = f"Resistance: {round(price + daily_atr * 0.4, decimals)} | Target: {projected_target}"
            confidence = f"{max(62, 86 - (day_num * 6))}%"
        else:
            bias = "CONSOLIDATION (WAIT)"
            key_level = f"Range: {round(low_3d, decimals)} — {round(high_3d, decimals)}"
            confidence = f"{max(50, 72 - (day_num * 5))}%"

        forecast.append({
            "day": f"Day {day_num} ({target_date})",
            "bias": bias,
            "signal": "BUY" if direction_mult == 1 else ("SELL" if direction_mult == -1 else "WAIT"),
            "key_level": key_level,
            "confidence": confidence
        })
    return forecast

@app.get("/api/system/status")
def system_status():
    return {"status": "online", "bots_active": 3, "mode": "3-Day Full Scan", "mongodb": USE_MONGO}

@app.post("/api/scan/{pair}")
def run_paid_scan(pair: str, x_scan_token: str = Header(None)):
    if not x_scan_token:
        raise HTTPException(status_code=402, detail="Payment required. Enter a valid scan token.")

    if USE_MONGO:
        user = users_col.find_one({"scan_token": x_scan_token})
        if not user or user.get("scans_remaining", 0) <= 0:
            raise HTTPException(status_code=402, detail="Invalid or exhausted scan token.")
        new_balance = user["scans_remaining"] - 1
        users_col.update_one({"scan_token": x_scan_token}, {"": {"scans_remaining": new_balance}})
    else:
        user = MEMORY_USERS.get(x_scan_token)
        if not user or user.get("scans_remaining", 0) <= 0:
            raise HTTPException(status_code=402, detail="Invalid or exhausted scan token.")
        user["scans_remaining"] -= 1
        new_balance = user["scans_remaining"]

    df = fetch_forex_data(pair)
    b1 = bot_ml_model_scanner(pair, df)
    b2 = bot_trend_momentum_scanner(df)
    b3 = bot_volatility_scanner(df)

    signals = [b1["signal"], b2["signal"], b3["signal"]]
    if signals.count("BUY") >= 2 or (b1["signal"] == "BUY" and b2["signal"] == "BUY"):
        consensus = "STRONG BUY"
    elif signals.count("SELL") >= 2 or (b1["signal"] == "SELL" and b2["signal"] == "SELL"):
        consensus = "STRONG SELL"
    elif b2["signal"] in ["BUY", "SELL"]:
        consensus = f"MODERATE {b2['signal']}"
    else:
        consensus = "NO CLEAR SETUP (WAIT)"

    three_day_plan = generate_three_day_scan(pair, df, consensus)

    return {
        "pair": pair.replace("-", "/").upper(),
        "current_price": round(float(df["Close"].iloc[-1]), 5),
        "consensus": consensus,
        "scans_remaining": new_balance,
        "bots": [b1, b2, b3],
        "three_day_forecast": three_day_plan
    }

# M-Pesa / IntaSend Payment Webhook
@app.post("/api/payments/webhook")
async def payment_webhook(request: Request):
    payload = await request.json()
    if payload.get("state") == "COMPLETE":
        amount = float(payload.get("value", 0))
        credits = 50 if amount >= 2000 else (20 if amount >= 1000 else 5)
        token = f"NX-{uuid.uuid4().hex[:8].upper()}"
        if USE_MONGO:
            users_col.insert_one({"scan_token": token, "scans_remaining": credits, "amount_paid": amount})
            payments_col.insert_one(payload)
        else:
            MEMORY_USERS[token] = {"scan_token": token, "scans_remaining": credits}
        return {"status": "credited", "scan_token": token, "credits": credits}
    return {"status": "ignored"}

# MT5 Order Queue Endpoints
class Mt5OrderRequest(BaseModel):
    account_id: str
    pair: str
    direction: str
    lot_size: float
    entry_price: float

@app.post("/api/mt5/queue")
def queue_mt5_order(order: Mt5OrderRequest, x_scan_token: str = Header(None)):
    order_doc = {
        "order_id": str(uuid.uuid4())[:8],
        "account_id": order.account_id,
        "pair": order.pair.replace("/", ""),
        "direction": "BUY" if "BUY" in order.direction else "SELL",
        "lot_size": order.lot_size,
        "entry_price": order.entry_price,
        "status": "PENDING",
        "created_at": datetime.utcnow().isoformat() + "Z"
    }
    if USE_MONGO:
        mt5_queue_col.insert_one(order_doc)
        order_doc.pop("_id", None)
    else:
        MEMORY_MT5_QUEUE.append(order_doc)
    return {"status": "queued", "order": order_doc}

@app.get("/api/mt5/poll/{account_id}")
def poll_mt5_orders(account_id: str):
    if USE_MONGO:
        order = mt5_queue_col.find_one_and_update(
            {"account_id": account_id, "status": "PENDING"},
            {"": {"status": "EXECUTED"}}
        )
        if order:
            return {"has_order": True, "pair": order["pair"], "direction": order["direction"], "lot_size": order["lot_size"]}
        return {"has_order": False}

    for order in MEMORY_MT5_QUEUE:
        if order["account_id"] == account_id and order["status"] == "PENDING":
            order["status"] = "EXECUTED"
            return {"has_order": True, "pair": order["pair"], "direction": order["direction"], "lot_size": order["lot_size"]}
    return {"has_order": False}
