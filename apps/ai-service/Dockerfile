# ────────────────────────────────────────────────────────────────────────────
# Build context is the REPO ROOT (see .github/workflows/deploy.yml) so this
# Dockerfile can pull in sibling directories — specifically apps/crawler-rs/
# for the Rust binary that ships alongside the Python AI service.
# ────────────────────────────────────────────────────────────────────────────

# ── Stage 1: build the Rust crawler binary ──────────────────────────────────
FROM rust:1.75-slim AS crawler-build
WORKDIR /build

# Copy Cargo manifest first to leverage layer caching — deps rebuild only when
# Cargo.toml changes, not on every source edit.
COPY apps/crawler-rs/Cargo.toml ./Cargo.toml
RUN mkdir -p src && echo "fn main(){}" > src/main.rs && cargo fetch

COPY apps/crawler-rs/src ./src
RUN cargo build --release --locked --bin augnovo-crawler

# ── Stage 2: Python runtime ─────────────────────────────────────────────────
FROM python:3.11-slim

WORKDIR /app

# System deps for PyMuPDF
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Python deps
COPY apps/ai-service/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Rust crawler binary — the Python `crawler.py` invokes it as a subprocess
# when USE_RUST_CRAWLER=1 is set. Presence of the binary is what enables the
# switch; the Python path stays as the default until then.
COPY --from=crawler-build /build/target/release/augnovo-crawler /usr/local/bin/augnovo-crawler

# App code
COPY apps/ai-service/main.py .
COPY apps/ai-service/app/ ./app/
COPY apps/ai-service/pageindex_lib/ ./pageindex_lib/
COPY apps/ai-service/chatindex_lib/ ./chatindex_lib/
COPY apps/ai-service/condb_lib/ ./condb_lib/
COPY apps/ai-service/openkb_lib/ ./openkb_lib/

EXPOSE 80

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "80"]
