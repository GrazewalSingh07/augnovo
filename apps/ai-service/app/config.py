import os
from dotenv import load_dotenv

load_dotenv()

MONGODB_URI = os.getenv("MONGODB_URI", "mongodb://localhost:27017/augnovo")
LLM_MODEL = os.getenv("LLM_MODEL", "openrouter/google/gemini-flash-2.5")
OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "")

os.environ["OPENROUTER_API_KEY"] = OPENROUTER_API_KEY
