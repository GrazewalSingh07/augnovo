//! augnovo-crawler
//!
//! Concurrent website crawler. Reads a crawl spec from CLI args, emits NDJSON
//! events on stdout matching the shape produced by the Python crawler:
//!
//!   {"type":"status","message":"..."}
//!   {"type":"page","url":"...","title":"...","markdown":"...",
//!    "word_count":N,"content_hash":"...","status":"crawled"}
//!   {"type":"page","url":"...","status":"failed","error":"..."}
//!   {"type":"progress","crawled":N,"total":N}
//!
//! Callers (Python AI service) spawn this as a subprocess and read stdout line
//! by line. All logging goes to stderr so it never mixes with the event stream.

use anyhow::Result;
use clap::Parser;
use reqwest::Client;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncWriteExt, BufWriter};
use tokio::sync::{Mutex, Semaphore};
use url::Url;

mod extract;
mod sitemap;

use extract::{extract_links, extract_title, html_to_markdown};

/// CLI spec for a single crawl job.
#[derive(Parser, Debug)]
#[command(name = "augnovo-crawler", version, about)]
struct Args {
    /// Seed URL to start from.
    #[arg(long)]
    base_url: String,

    /// Maximum number of pages to keep (respects plan cap).
    #[arg(long, default_value_t = 50)]
    max_pages: usize,

    /// Max BFS depth from the seed URL.
    #[arg(long, default_value_t = 3)]
    max_depth: usize,

    /// How many HTTP requests to run in parallel.
    #[arg(long, default_value_t = 10)]
    concurrency: usize,

    /// Per-request timeout in seconds.
    #[arg(long, default_value_t = 30)]
    timeout_secs: u64,

    /// Minimum words per page — below this, page is dropped.
    #[arg(long, default_value_t = 10)]
    min_words: usize,
}

// ── Event shapes — must stay in sync with the Python crawler event schema. ──

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
enum Event {
    Status {
        message: String,
    },
    Page(PageEvent),
    Progress {
        crawled: usize,
        total: usize,
    },
}

#[derive(Serialize)]
struct PageEvent {
    url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    markdown: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    word_count: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    content_hash: Option<String>,
    status: &'static str, // "crawled" | "failed"
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

#[tokio::main(flavor = "multi_thread", worker_threads = 4)]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_writer(std::io::stderr)
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();

    let args = Args::parse();
    let base = Url::parse(&args.base_url)?;

    let client = Client::builder()
        .user_agent("AugnovoBot/1.0 (+https://augnovo.com/bot-info)")
        .timeout(Duration::from_secs(args.timeout_secs))
        .gzip(true)
        .brotli(true)
        .build()?;

    // stdout writer — one NDJSON event per line.
    let stdout = tokio::io::stdout();
    let writer = Arc::new(Mutex::new(BufWriter::new(stdout)));

    emit(&writer, Event::Status { message: "Starting crawl…".into() }).await?;

    // Seed the work queue: sitemap first if available, otherwise base URL.
    let mut queue: Vec<(Url, usize)> = Vec::new();
    let mut visited: HashSet<String> = HashSet::new();

    if let Ok(urls) = sitemap::discover(&client, &base, args.max_pages).await {
        if !urls.is_empty() {
            emit(
                &writer,
                Event::Status {
                    message: format!("Sitemap found ({} URLs)…", urls.len()),
                },
            )
            .await?;
            for u in urls.into_iter().take(args.max_pages) {
                let key = normalize_url(&u);
                if !visited.contains(&key) && is_indexable(&u) {
                    visited.insert(key);
                    queue.push((u, 0));
                }
            }
        }
    }
    if queue.is_empty() {
        visited.insert(normalize_url(&base));
        queue.push((base.clone(), 0));
    }

    // Shared state for BFS.
    let queue = Arc::new(Mutex::new(queue));
    let visited = Arc::new(Mutex::new(visited));
    let content_hashes = Arc::new(Mutex::new(HashSet::<String>::new()));
    let completed = Arc::new(Mutex::new(0usize));
    let sem = Arc::new(Semaphore::new(args.concurrency));

    // Simple work-stealing loop: keep spawning tasks until queue empties AND
    // no in-flight fetches remain to seed new links.
    let mut handles = Vec::new();
    loop {
        let next = {
            let mut q = queue.lock().await;
            q.pop()
        };

        let Some((url, depth)) = next else {
            // Wait a beat for in-flight fetches to enqueue more links.
            if handles.iter().any(|h: &tokio::task::JoinHandle<_>| !h.is_finished()) {
                tokio::time::sleep(Duration::from_millis(50)).await;
                continue;
            }
            break;
        };

        if *completed.lock().await >= args.max_pages {
            break;
        }

        let permit = sem.clone().acquire_owned().await?;
        let client = client.clone();
        let base = base.clone();
        let writer = writer.clone();
        let queue = queue.clone();
        let visited = visited.clone();
        let content_hashes = content_hashes.clone();
        let completed = completed.clone();
        let max_pages = args.max_pages;
        let max_depth = args.max_depth;
        let min_words = args.min_words;

        handles.push(tokio::spawn(async move {
            let _permit = permit; // hold until scope exits
            let outcome = fetch_and_extract(&client, &url, min_words).await;

            match outcome {
                Ok(Some(page)) => {
                    // Content-hash dedup + strict page cap under one lock.
                    let mut hashes = content_hashes.lock().await;
                    let mut done = completed.lock().await;
                    if hashes.contains(&page.hash) || *done >= max_pages {
                        return;
                    }
                    hashes.insert(page.hash.clone());
                    *done += 1;
                    drop(hashes);
                    drop(done);

                    let _ = emit(
                        &writer,
                        Event::Page(PageEvent {
                            url: url.to_string(),
                            title: Some(page.title),
                            markdown: Some(page.markdown),
                            word_count: Some(page.word_count),
                            content_hash: Some(page.hash),
                            status: "crawled",
                            error: None,
                        }),
                    )
                    .await;

                    // Enqueue newly discovered links (if under depth cap).
                    if depth < max_depth {
                        let mut seen = visited.lock().await;
                        let mut q = queue.lock().await;
                        for link in page.links {
                            if !same_domain(&base, &link) || !is_indexable(&link) {
                                continue;
                            }
                            let key = normalize_url(&link);
                            if seen.insert(key) {
                                q.push((link, depth + 1));
                            }
                        }
                    }

                    let done = *completed.lock().await;
                    let pending = queue.lock().await.len();
                    let _ = emit(
                        &writer,
                        Event::Progress {
                            crawled: done,
                            total: (done + pending).min(max_pages),
                        },
                    )
                    .await;
                }
                Ok(None) => { /* skipped, no event */ }
                Err(err) => {
                    let _ = emit(
                        &writer,
                        Event::Page(PageEvent {
                            url: url.to_string(),
                            title: None,
                            markdown: None,
                            word_count: None,
                            content_hash: None,
                            status: "failed",
                            error: Some(err.to_string()),
                        }),
                    )
                    .await;
                }
            }
        }));
    }

    for h in handles {
        let _ = h.await;
    }

    writer.lock().await.flush().await?;
    Ok(())
}

struct Page {
    title: String,
    markdown: String,
    word_count: usize,
    hash: String,
    links: Vec<Url>,
}

async fn fetch_and_extract(client: &Client, url: &Url, min_words: usize) -> Result<Option<Page>> {
    let resp = client.get(url.clone()).send().await?;
    if !resp.status().is_success() {
        anyhow::bail!("HTTP {}", resp.status());
    }
    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    if !content_type.contains("text/html") {
        return Ok(None);
    }
    let html = resp.text().await?;

    let markdown = html_to_markdown(&html);
    let word_count = markdown.split_whitespace().count();
    if word_count < min_words {
        anyhow::bail!("too little content ({} words)", word_count);
    }

    let mut hasher = Sha256::new();
    hasher.update(markdown.as_bytes());
    let hash = hex::encode(hasher.finalize());

    Ok(Some(Page {
        title: extract_title(&html),
        markdown,
        word_count,
        hash,
        links: extract_links(&html, url),
    }))
}

async fn emit(
    writer: &Arc<Mutex<BufWriter<tokio::io::Stdout>>>,
    event: Event,
) -> Result<()> {
    let mut line = serde_json::to_vec(&event)?;
    line.push(b'\n');
    let mut w = writer.lock().await;
    w.write_all(&line).await?;
    w.flush().await?;
    Ok(())
}

fn normalize_url(u: &Url) -> String {
    let path = u.path().trim_end_matches('/');
    let path = if path.is_empty() { "/" } else { path };
    format!("{}://{}{}", u.scheme(), u.host_str().unwrap_or(""), path).to_lowercase()
}

fn same_domain(a: &Url, b: &Url) -> bool {
    a.host_str() == b.host_str()
}

fn is_indexable(u: &Url) -> bool {
    let path = u.path().to_lowercase();
    const SKIP_EXTS: &[&str] = &[
        ".pdf", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".css", ".js", ".zip",
        ".mp4", ".mp3", ".webp",
    ];
    if SKIP_EXTS.iter().any(|e| path.ends_with(e)) {
        return false;
    }
    let s = u.as_str().to_lowercase();
    if s.starts_with("mailto:") || s.starts_with("tel:") || s.starts_with("javascript:") {
        return false;
    }
    true
}

// Poor-man's hex — avoids pulling in another crate.
mod hex {
    pub fn encode(bytes: impl AsRef<[u8]>) -> String {
        let bytes = bytes.as_ref();
        let mut s = String::with_capacity(bytes.len() * 2);
        for b in bytes {
            s.push_str(&format!("{:02x}", b));
        }
        s
    }
}
