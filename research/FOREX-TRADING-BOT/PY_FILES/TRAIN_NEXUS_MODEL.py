import os
import sys
import joblib
import numpy as np
import pandas as pd
import MetaTrader5 as mt5
from lightgbm import LGBMClassifier, early_stopping, log_evaluation
from sklearn.metrics import roc_auc_score
from sklearn.utils.class_weight import compute_class_weight

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from func import apply_features

# ==========================================================
# 1. TARGET PAIR SETTINGS (Change to XAUUSDm, GBPUSDm, etc.)
# ==========================================================
MT5_SYMBOL = "EURUSDm"       # Must match your MT5 Market Watch symbol
CLEAN_SYMBOL = "EURUSD"      # Clean name for saving the .pkl file
N_BARS = 15000               # ~5 months of 10-minute candles
HORIZON_CANDLES = 18         # 18 x 10m = 3 Hours (THL_3H)

print(f"=== STARTING AI TRAINING FOR {CLEAN_SYMBOL} ({MT5_SYMBOL}) ===")

# 2. DOWNLOAD FRESH CANDLES FROM OPEN METATRADER 5 TERMINAL
if not mt5.initialize():
    raise RuntimeError("MT5 failed to initialize. Open MetaTrader 5 desktop app and log in first!")

mt5.symbol_select(MT5_SYMBOL, True)
rates = mt5.copy_rates_from_pos(MT5_SYMBOL, mt5.TIMEFRAME_M10, 1, N_BARS)
mt5.shutdown()

if rates is None or len(rates) < 1000:
    raise RuntimeError(f"Failed to download candles for {MT5_SYMBOL}. Verify symbol name in MT5 Market Watch!")

data = pd.DataFrame(rates)
data["Date"] = pd.to_datetime(data["time"], unit="s")
data.rename(columns={
    "open": "Open", "high": "High", "low": "Low",
    "close": "Close", "tick_volume": "Volume", "spread": "Spread"
}, inplace=True)
data = data[["Date", "Open", "High", "Low", "Close", "Volume", "Spread"]]

# Remove rollover hours (21:00 - 22:59)
data = data[~data["Date"].dt.hour.isin([21, 22])].reset_index(drop=True)
print(f"[1/4] Downloaded {len(data)} clean 10M candles from MT5.")

# 3. ENGINEER 150+ TECHNICAL FEATURES
df = apply_features(data)
df.dropna(inplace=True)
df.reset_index(drop=True, inplace=True)
print(f"[2/4] Engineered {len(df.columns)} features.")

# 4. GENERATE BUY / LOSS LABELS (1.75x ATR TP vs SL)
tp_mult, sl_mult = 1.75, 1.75
labels = []
for i in range(len(df) - HORIZON_CANDLES - 1):
    entry = df["Close"].iloc[i]
    atr = df["ATR"].iloc[i]
    tp = entry + tp_mult * atr
    sl = entry - sl_mult * atr
    buf = 0.1 * atr

    highs = df["High"].iloc[i+1 : i+1+HORIZON_CANDLES].values
    lows = df["Low"].iloc[i+1 : i+1+HORIZON_CANDLES].values

    lbl = -1
    for h in range(HORIZON_CANDLES):
        hit_tp = highs[h] > tp + buf
        hit_sl = lows[h] < sl - buf
        if hit_tp and hit_sl:
            break
        elif hit_tp:
            lbl = 1
            break
        elif hit_sl:
            lbl = 0
            break
    labels.append(lbl)

df = df.iloc[:len(labels)].copy()
df["TARGET"] = labels
df = df[df["TARGET"].isin([0, 1])].reset_index(drop=True)

# 5. TIME-SERIES SAFE TRAIN / VALIDATION SPLIT
feature_cols = [c for c in df.columns if c not in ["Date", "TARGET"]]
X = df[feature_cols]
y = df["TARGET"]

split = int(len(X) * 0.85)
X_train, X_val = X.iloc[:split], X.iloc[split:]
y_train, y_val = y.iloc[:split], y.iloc[split:]

classes = np.unique(y_train)
weights = compute_class_weight("balanced", classes=classes, y=y_train)
weight_dict = {classes[i]: weights[i] for i in range(len(classes))}

print(f"[3/4] Training LightGBM AI Model on {len(X_train)} setups...")
model = LGBMClassifier(
    n_estimators=600,
    learning_rate=0.03,
    num_leaves=31,
    subsample_for_bin=50000,
    colsample_bytree=0.8,
    subsample=0.8,
    random_state=42,
    n_jobs=-1,
    class_weight=weight_dict
)

model.fit(
    X_train, y_train,
    eval_set=[(X_val, y_val)],
    eval_metric="auc",
    callbacks=[early_stopping(50), log_evaluation(50)]
)

val_preds = model.predict_proba(X_val, num_iteration=model.best_iteration_)[:, 1]
val_auc = roc_auc_score(y_val, val_preds)

# 6. SAVE MODEL DIRECTLY INTO ALL_MODELS FOR YOUR LIVE SCANNER
base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
models_dir = os.path.join(base_dir, "ALL_MODELS")
os.makedirs(models_dir, exist_ok=True)
save_path = os.path.join(models_dir, f"HL_MAIN_THL_3H_10M_{CLEAN_SYMBOL}_model.pkl")

joblib.dump({
    "model": model,
    "features": feature_cols,
    "target": "THL_3H",
    "best_iteration": model.best_iteration_,
    "val_auc": val_auc,
    "feature_importance": model.feature_importances_.tolist()
}, save_path)

print(f"\n[4/4] SUCCESS! Model saved to: {save_path}")
print(f"Validation Accuracy Score (ROC-AUC): {val_auc:.4f}")
