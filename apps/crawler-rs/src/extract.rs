//! HTML → title / markdown / links extraction.
//!
//! Cheap regex-adjacent implementation for parity with the Python crawler.
//! If quality becomes a bottleneck, swap in `readability-rs` or `dom_smoothie`
//! for main-content extraction — both give measurably cleaner output on
//! marketing sites, at a small CPU cost.

use scraper::{Html, Selector};
use url::Url;

pub fn extract_title(html: &str) -> String {
    let doc = Html::parse_document(html);
    let sel = Selector::parse("title").unwrap();
    doc.select(&sel)
        .next()
        .map(|n| n.text().collect::<String>().trim().to_string())
        .unwrap_or_default()
}

pub fn extract_links(html: &str, base_url: &Url) -> Vec<Url> {
    let doc = Html::parse_document(html);
    let sel = Selector::parse("a[href]").unwrap();
    let mut out = Vec::new();
    for a in doc.select(&sel) {
        if let Some(href) = a.value().attr("href") {
            if let Ok(u) = base_url.join(href) {
                out.push(u);
            }
        }
    }
    out
}

/// Strip noise tags, keep basic structure. Same shape as the Python version.
pub fn html_to_markdown(html: &str) -> String {
    let doc = Html::parse_document(html);

    // Remove tags we never want in the extracted text.
    let strip = [
        Selector::parse("script").unwrap(),
        Selector::parse("style").unwrap(),
        Selector::parse("nav").unwrap(),
        Selector::parse("footer").unwrap(),
        Selector::parse("header").unwrap(),
        Selector::parse("aside").unwrap(),
        Selector::parse("noscript").unwrap(),
    ];

    // scraper doesn't have a mutate-in-place API, so we walk the tree and
    // exclude nodes whose ancestors match any stripped selector.
    let body_sel = Selector::parse("body").unwrap();
    let Some(body) = doc.select(&body_sel).next() else {
        return String::new();
    };

    let mut out = String::new();
    walk(&body, &doc, &strip, &mut out);

    // Collapse whitespace.
    out.lines()
        .map(|l| l.trim())
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

fn walk(
    node: &scraper::ElementRef,
    doc: &Html,
    strip: &[Selector],
    out: &mut String,
) {
    let _ = doc;

    for child in node.children() {
        if let Some(el) = scraper::ElementRef::wrap(child) {
            // Skip stripped subtrees.
            if strip.iter().any(|s| s.matches(&el)) {
                continue;
            }

            let tag = el.value().name();
            match tag {
                "h1" | "h2" | "h3" | "h4" | "h5" | "h6" => {
                    let hashes = "#".repeat(tag[1..].parse::<usize>().unwrap_or(1));
                    let text: String = el.text().collect::<String>().trim().to_string();
                    if !text.is_empty() {
                        out.push('\n');
                        out.push_str(&hashes);
                        out.push(' ');
                        out.push_str(&text);
                        out.push('\n');
                    }
                }
                "br" => out.push('\n'),
                "p" => {
                    out.push('\n');
                    walk(&el, doc, strip, out);
                    out.push('\n');
                }
                "li" => {
                    out.push_str("\n- ");
                    walk(&el, doc, strip, out);
                }
                _ => walk(&el, doc, strip, out),
            }
        } else if let Some(txt) = child.value().as_text() {
            let s: &str = txt.as_ref();
            let s = s.trim();
            if !s.is_empty() {
                out.push_str(s);
                out.push(' ');
            }
        }
    }
}
