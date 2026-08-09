# Build context is the REPO ROOT (see .github/workflows/deploy.yml).
#
# The Rust crawler source lives in apps/crawler-rs/ but is intentionally NOT
# built here — Python's _crawl_with_httpx path (concurrent asyncio pool) is
# fast enough for our current traffic and skips ~5min of Rust build per deploy.
# To revive the Rust path: restore the multi-stage build (git log this file)
# and set USE_RUST_CRAWLER=1 on the AI service task def.

FROM python:3.11-slim

WORKDIR /app

# System deps for PyMuPDF
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

COPY apps/ai-service/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Install Chromium + all OS-level deps Playwright needs.
# --with-deps handles the apt packages so the slim base works.
RUN playwright install chromium --with-deps

COPY apps/ai-service/main.py .
COPY apps/ai-service/app/ ./app/
COPY apps/ai-service/pageindex_lib/ ./pageindex_lib/
COPY apps/ai-service/chatindex_lib/ ./chatindex_lib/
COPY apps/ai-service/condb_lib/ ./condb_lib/
COPY apps/ai-service/openkb_lib/ ./openkb_lib/

EXPOSE 80

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "80"]
