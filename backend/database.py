import os
from datetime import datetime
from dotenv import load_dotenv

load_dotenv()

MONGO_URI = os.getenv("MONGO_URI", "mongodb://localhost:27017")
DB_NAME = os.getenv("DB_NAME", "nexus_forex")

USE_MONGO = False
try:
    from pymongo import MongoClient
    client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=2000)
    client.server_info()
    db = client[DB_NAME]
    users_col = db["users"]
    posts_col = db["posts"]
    mt5_queue_col = db["mt5_queue"]
    payments_col = db["payments"]
    USE_MONGO = True
    print("[DB] Connected to MongoDB successfully.")
except Exception as e:
    print(f"[DB] MongoDB not reachable ({e}). Running in local fallback mode.")

# Fallback memory store if MongoDB isn't installed/started yet
MEMORY_USERS = {
    "NEXUS-TRIAL-123": {"username": "TrialTrader", "scan_token": "NEXUS-TRIAL-123", "scans_remaining": 15}
}
MEMORY_POSTS = []
MEMORY_MT5_QUEUE = []

if USE_MONGO and not users_col.find_one({"scan_token": "NEXUS-TRIAL-123"}):
    users_col.insert_one({
        "username": "TrialTrader",
        "scan_token": "NEXUS-TRIAL-123",
        "scans_remaining": 15
    })
