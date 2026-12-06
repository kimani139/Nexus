import os

os.makedirs("nexus-app/src", exist_ok=True)

with open("backend/community_routes.py", "w", encoding="utf-8") as f:
    f.write('''from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from datetime import datetime
import uuid, re
from backend.database import USE_MONGO, posts_col, MEMORY_POSTS

router = APIRouter(prefix="/api/community", tags=["TraderGram"])
SCAM_REGEX = re.compile(r"(http|www\\.|t\\.me|wa\\.me|whatsapp|telegram|\\+\\d{7,})", re.IGNORECASE)

class PostCreate(BaseModel):
    username: str
    pair: str
    direction: str
    comment: str
    image_data: str | None = None
    verified_bot_consensus: str | None = None

class ReplyCreate(BaseModel):
    username: str
    text: str

@router.get("/posts")
def get_community_feed():
    if USE_MONGO:
        return {"posts": list(posts_col.find({}, {"_id": 0}).sort("created_at", -1).limit(50))}
    return {"posts": list(reversed(MEMORY_POSTS))}

@router.post("/posts")
def create_post(post: PostCreate):
    if len(post.comment.strip()) < 2 and not post.image_data:
        raise HTTPException(status_code=400, detail="Write a caption or attach a chart photo.")
    if SCAM_REGEX.search(post.comment):
        raise HTTPException(status_code=400, detail="Links and phone numbers are blocked.")
    new_post = {
        "id": str(uuid.uuid4())[:8],
        "username": post.username.strip().lstrip("@") or "Trader",
        "pair": post.pair.upper(),
        "direction": post.direction.upper(),
        "comment": post.comment.strip(),
        "image_data": post.image_data,
        "verified_bot_consensus": post.verified_bot_consensus,
        "likes": 0,
        "replies": [],
        "created_at": datetime.utcnow().isoformat() + "Z",
    }
    if USE_MONGO:
        posts_col.insert_one(new_post)
        new_post.pop("_id", None)
    else:
        MEMORY_POSTS.append(new_post)
    return {"status": "posted", "post": new_post}

@router.post("/posts/{post_id}/like")
def like_post(post_id: str, action: str = "like"):
    inc = -1 if action == "unlike" else 1
    if USE_MONGO:
        post = posts_col.find_one({"id": post_id})
        if not post: raise HTTPException(status_code=404)
        new_likes = max(0, post.get("likes", 0) + inc)
        posts_col.update_one({"id": post_id}, {"$set": {"likes": new_likes}})
        return {"id": post_id, "likes": new_likes}
    for p in MEMORY_POSTS:
        if p["id"] == post_id:
            p["likes"] = max(0, p.get("likes", 0) + inc)
            return {"id": post_id, "likes": p["likes"]}
    raise HTTPException(status_code=404)

@router.post("/posts/{post_id}/reply")
def reply_to_post(post_id: str, reply: ReplyCreate):
    if SCAM_REGEX.search(reply.text):
        raise HTTPException(status_code=400, detail="Links blocked.")
    obj = {"user": reply.username.strip().lstrip("@") or "Trader", "text": reply.text.strip()}
    if USE_MONGO:
        posts_col.update_one({"id": post_id}, {"$push": {"replies": obj}})
        return {"status": "replied"}
    for p in MEMORY_POSTS:
        if p["id"] == post_id:
            p.setdefault("replies", []).append(obj)
            return {"status": "replied"}
    raise HTTPException(status_code=404)
''')
print("Backend updated!")
