# augnovo-crawler (Rust)

Concurrent website crawler intended to progressively replace the Python
`_crawl_with_httpx` path in `apps/ai-service/app/services/crawler.py`. Ships
as a **single binary** that the AI service invokes as a subprocess. It emits
NDJSON events on stdout — one line per event — matching the exact shape the
Python crawler already produces, so downstream code (the backend proxy, the
`WebsiteCrawlModal` UI) needs no changes when we switch over.

## Why it exists

Python-with-concurrency is fast enough for now (~4 pages/sec on ascendion.com,
50 pages in ~12s). Once we're regularly crawling 5k+ page sites, Rust will pay
off — `reqwest + tokio` hits 100+ concurrent requests trivially, and
`scraper` extracts HTML at 1000+ pages/sec on a single core.

Two roads to that future exist in this repo simultaneously so we can migrate
one crawl at a time without a rewrite cliff.

## Build

Requires Rust 1.75+. Install via [rustup](https://rustup.rs).

```
cd apps/crawler-rs
cargo build --release
```

Binary lands at `target/release/augnovo-crawler`.

## Run standalone

```
./target/release/augnovo-crawler \
  --base-url https://ascendion.com \
  --max-pages 100 \
  --max-depth 3 \
  --concurrency 20
```

You'll see NDJSON events on stdout:

```json
{"type":"status","message":"Sitemap found (100 URLs)…"}
{"type":"page","url":"https://ascendion.com/","title":"Ascendion","markdown":"…","word_count":2324,"content_hash":"abc123…","status":"crawled"}
{"type":"progress","crawled":1,"total":100}
```

Logs go to stderr — stdout is reserved for NDJSON so it can be piped cleanly
into a Python consumer.

## Integration plan (Python subprocess)

Sketch of how `apps/ai-service/app/services/crawler.py` will call this once
we're ready to switch (not yet — Python path is still the default):

```python
import asyncio, json

async def _crawl_with_rust(base_url, max_pages, max_depth, concurrency=20):
    proc = await asyncio.create_subprocess_exec(
        "./bin/augnovo-crawler",
        "--base-url", base_url,
        "--max-pages", str(max_pages),
        "--max-depth", str(max_depth),
        "--concurrency", str(concurrency),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    async for line in proc.stdout:
        try:
            yield json.loads(line)
        except json.JSONDecodeError:
            continue
    await proc.wait()
```

Then `crawl_website` picks Rust vs Python based on an env flag or per-plan
setting:

```python
if os.getenv("USE_RUST_CRAWLER") == "1":
    async for e in _crawl_with_rust(...): yield e
else:
    async for e in _crawl_with_httpx(...): yield e
```

That way we can canary the Rust path on one bot at a time and roll back with
zero code changes if it misbehaves.

## Deployment

Two options — both keep the AI service as a single deployable:

1. **Bake the binary into the AI service Docker image** (recommended).
   Cross-compile for `x86_64-unknown-linux-musl` (fully static, no libc issues)
   or use a multi-stage Dockerfile with `cargo build --release`. Copy the
   binary into `/usr/local/bin/` in the runtime stage.

2. **Ship as a separate service.** Serve HTTP on a port, deploy independently.
   Only worth it if the crawler ends up being shared across multiple backend
   services.

For now: option 1 when we're ready to enable it.

## Event schema

Must stay in lockstep with `apps/ai-service/app/services/crawler.py`:

```json
{"type":"status","message":"..."}
{"type":"page","url":"...","title":"...","markdown":"...",
 "word_count":123,"content_hash":"...","status":"crawled"}
{"type":"page","url":"...","status":"failed","error":"..."}
{"type":"progress","crawled":42,"total":100}
```

If we change the schema, update both crawlers together plus the backend proxy
consumer in `apps/backend/src/routes/crawl.js`.

## What's here / what's still TODO

Shipped:
- Concurrent HTTP fetch pool (tokio + reqwest)
- Sitemap discovery (incl. sitemap index following)
- BFS from seed URL with depth cap
- Content-hash dedup
- Strict `max_pages` cap
- Same NDJSON event shape as Python
- Same `is_indexable` / `same_domain` filters

Deferred (in order of usefulness):
1. **`robots.txt` support** — parse Crawl-delay, obey Disallow rules
2. **Rate limiting per host** (leaky bucket) so we're a good citizen at high concurrency
3. **JS rendering path** — probably use headless_chrome or spawn Playwright as a sidecar; harder than the plain HTTP path
4. **Trafilatura-quality content extraction** — swap `html_to_markdown` for `readability-rs` / `dom_smoothie` for cleaner marketing-site output
5. **PyO3 build** as an alternative to subprocess if we ever want zero-IPC calls
