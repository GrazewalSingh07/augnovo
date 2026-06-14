from motor.motor_asyncio import AsyncIOMotorClient
from .config import MONGODB_URI

client: AsyncIOMotorClient = None
db = None

async def connect_db():
    global client, db
    client = AsyncIOMotorClient(MONGODB_URI)
    db = client.augnovo
    print("AI service connected to MongoDB")

async def close_db():
    if client:
        client.close()

def get_db():
    return db
