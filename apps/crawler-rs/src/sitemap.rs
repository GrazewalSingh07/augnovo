//! Sitemap.xml discovery — matches the Python `discover_sitemap_urls` shape.

use anyhow::Result;
use reqwest::Client;
use url::Url;

pub async fn discover(client: &Client, base: &Url, max: usize) -> Result<Vec<Url>> {
    let host = format!("{}://{}", base.scheme(), base.host_str().unwrap_or(""));
    let candidates = [
        format!("{}/sitemap.xml", host),
        format!("{}/sitemap_index.xml", host),
        format!("{}/sitemap/sitemap.xml", host),
    ];

    for cand in candidates {
        let Ok(resp) = client.get(&cand).send().await else { continue };
        if !resp.status().is_success() {
            continue;
        }
        let Ok(text) = resp.text().await else { continue };

        // Sitemap index — parse a handful of children in parallel.
        if text.to_lowercase().contains("<sitemapindex") {
            let child_urls: Vec<String> = collect_locs(&text).into_iter().take(5).collect();
            let mut all = Vec::new();
            for child_url in child_urls {
                if let Ok(resp) = client.get(&child_url).send().await {
                    if let Ok(t) = resp.text().await {
                        all.extend(collect_locs(&t));
                    }
                }
            }
            if !all.is_empty() {
                return Ok(all
                    .into_iter()
                    .filter_map(|u| Url::parse(&u).ok())
                    .take(max)
                    .collect());
            }
        }

        // Regular urlset.
        if text.contains("<url>") {
            let urls: Vec<Url> = collect_locs(&text)
                .into_iter()
                .filter_map(|u| Url::parse(&u).ok())
                .take(max)
                .collect();
            if !urls.is_empty() {
                return Ok(urls);
            }
        }
    }

    Ok(Vec::new())
}

fn collect_locs(xml: &str) -> Vec<String> {
    // Minimal regex-free extraction — sitemaps are simple enough.
    let mut out = Vec::new();
    let mut rest = xml;
    while let Some(open) = rest.find("<loc>") {
        let after = &rest[open + 5..];
        if let Some(close) = after.find("</loc>") {
            out.push(after[..close].trim().to_string());
            rest = &after[close + 6..];
        } else {
            break;
        }
    }
    out
}
