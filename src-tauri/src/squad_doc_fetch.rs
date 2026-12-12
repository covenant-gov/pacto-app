//! Privacy-safe, on-demand HTTP for squad doc previews and link health.
//!
//! Every request uses [`crate::net_transport::http_client_builder`] (Tor when
//! that setting is on), sends no cookies or Referer, and never includes the
//! URL fragment or secret-named query pairs.

use std::net::{Ipv4Addr, Ipv6Addr};
use std::time::Duration;

use base64::{Engine as _, engine::general_purpose};
use reqwest::header::{ACCEPT, HeaderMap, HeaderValue};
use scraper::{Html, Selector};
use serde::{Deserialize, Serialize};

use crate::url_secrets::strip_fetch_secrets;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(12);
const MAX_HTML_BYTES: usize = 64 * 1024;
const MAX_FAVICON_BYTES: usize = 32 * 1024;
const MAX_TITLE_CHARS: usize = 200;
const MAX_FAVICON_DATA_URL_CHARS: usize = 48_000;

const ALLOWED_FAVICON_TYPES: &[&str] = &[
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/gif",
    "image/webp",
    "image/x-icon",
    "image/vnd.microsoft.icon",
];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LinkStatus {
    Ok,
    NotFound,
    NeedsLogin,
    Broken,
    Unreachable,
}

impl LinkStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            LinkStatus::Ok => "ok",
            LinkStatus::NotFound => "not_found",
            LinkStatus::NeedsLogin => "needs_login",
            LinkStatus::Broken => "broken",
            LinkStatus::Unreachable => "unreachable",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "ok" => Some(LinkStatus::Ok),
            "not_found" => Some(LinkStatus::NotFound),
            "needs_login" => Some(LinkStatus::NeedsLogin),
            "broken" => Some(LinkStatus::Broken),
            "unreachable" => Some(LinkStatus::Unreachable),
            _ => None,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocProbe {
    pub title: Option<String>,
    pub favicon_data_url: Option<String>,
    pub status: LinkStatus,
}

/// Fragment and secret-named query pairs dropped. Refuses a leftover `#`.
pub fn doc_fetch_url(raw: &str) -> Result<String, String> {
    let stripped = strip_fetch_secrets(raw.trim());
    if stripped.contains('#') {
        return Err("fetch url still contains a fragment".into());
    }
    let parsed = url::Url::parse(&stripped).map_err(|_| "squad_doc_invalid_url".to_string())?;
    let http = matches!(parsed.scheme(), "http" | "https");
    if !http || parsed.host_str().is_none_or(|h| h.is_empty()) || fetch_host_blocked(&parsed) {
        return Err("squad_doc_invalid_url".into());
    }
    Ok(stripped)
}

/// Loopback, RFC1918, link-local, and localhost names. Hostnames are not
/// resolved here so Tor SOCKS DNS is not bypassed.
fn fetch_host_blocked(parsed: &url::Url) -> bool {
    match parsed.host() {
        Some(url::Host::Domain(host)) => {
            let host = host.trim_end_matches('.').to_ascii_lowercase();
            host == "localhost" || host.ends_with(".localhost") || host.ends_with(".local")
        }
        Some(url::Host::Ipv4(ip)) => ipv4_blocked(ip),
        Some(url::Host::Ipv6(ip)) => ipv6_blocked(ip),
        None => true,
    }
}

fn ipv4_blocked(ip: Ipv4Addr) -> bool {
    ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.octets()[0] == 0
        || ip.is_broadcast()
        || matches!(ip.octets(), [100, b, ..] if (64..128).contains(&b))
}

/// IPv4 carried in mapped, IPv4-compatible (`::a.b.c.d`), NAT64 well-known (`64:ff9b::/96`), or 6to4 (`2002::/16`).
fn ipv6_embedded_v4(ip: Ipv6Addr) -> Option<Ipv4Addr> {
    if let Some(v4) = ip.to_ipv4() {
        return Some(v4);
    }
    let s = ip.segments();
    if s[0] == 0x64 && s[1] == 0xff9b && s[2] == 0 && s[3] == 0 && s[4] == 0 && s[5] == 0 {
        return Some(Ipv4Addr::new(
            (s[6] >> 8) as u8,
            s[6] as u8,
            (s[7] >> 8) as u8,
            s[7] as u8,
        ));
    }
    if s[0] == 0x2002 {
        return Some(Ipv4Addr::new(
            (s[1] >> 8) as u8,
            s[1] as u8,
            (s[2] >> 8) as u8,
            s[2] as u8,
        ));
    }
    None
}

fn ipv6_blocked(ip: Ipv6Addr) -> bool {
    if ip.is_loopback() || ip.is_unspecified() || ip.is_unicast_link_local() {
        return true;
    }
    if ip.segments()[0] & 0xfe00 == 0xfc00 {
        return true;
    }
    ipv6_embedded_v4(ip).is_some_and(ipv4_blocked)
}

pub fn classify_http_status(code: u16) -> LinkStatus {
    match code {
        200..=299 => LinkStatus::Ok,
        401 | 403 | 407 => LinkStatus::NeedsLogin,
        404 | 410 => LinkStatus::NotFound,
        _ => LinkStatus::Unreachable,
    }
}

fn privacy_client_builder() -> Result<reqwest::ClientBuilder, String> {
    Ok(crate::net_transport::http_client_builder()?
        .timeout(REQUEST_TIMEOUT)
        .referer(false)
        .default_headers(privacy_headers()))
}

/// Follow only when the hop is a public http(s) URL with no leftover secrets or userinfo.
fn redirect_target_ok(url: &url::Url) -> bool {
    if fetch_host_blocked(url) || !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    let Ok(stripped) = doc_fetch_url(url.as_str()) else {
        return false;
    };
    let Ok(clean) = url::Url::parse(&stripped) else {
        return false;
    };
    clean.scheme() == url.scheme()
        && clean.host() == url.host()
        && clean.port() == url.port()
        && clean.path() == url.path()
        && clean.query() == url.query()
}

fn privacy_client() -> Result<reqwest::Client, String> {
    privacy_client_builder()?
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 5 || !redirect_target_ok(attempt.url()) {
                attempt.error("blocked redirect")
            } else {
                attempt.follow()
            }
        }))
        .build()
        .map_err(|e| e.to_string())
}

fn favicon_client() -> Result<reqwest::Client, String> {
    privacy_client_builder()?
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| e.to_string())
}

fn same_origin(a: &url::Url, b: &url::Url) -> bool {
    a.scheme() == b.scheme()
        && a.host() == b.host()
        && a.port_or_known_default() == b.port_or_known_default()
}

fn privacy_headers() -> HeaderMap {
    let mut headers = HeaderMap::new();
    if let Ok(accept) = HeaderValue::from_str("text/html,application/xhtml+xml;q=0.9,*/*;q=0.8") {
        headers.insert(ACCEPT, accept);
    }
    headers
}

fn clip_title(raw: &str) -> Option<String> {
    let trimmed = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if trimmed.is_empty() {
        return None;
    }
    let mut out = String::new();
    for (i, ch) in trimmed.chars().enumerate() {
        if i >= MAX_TITLE_CHARS {
            break;
        }
        out.push(ch);
    }
    if out.is_empty() { None } else { Some(out) }
}

/// Title and same-document favicon href from an HTML snippet. No network.
pub fn parse_preview_html(html: &str, page_url: &str) -> (Option<String>, Option<String>) {
    let document = Html::parse_document(html);
    let mut title = None;
    if let Ok(og) = Selector::parse("meta[property=\"og:title\"]") {
        title = document
            .select(&og)
            .filter_map(|el| el.value().attr("content"))
            .find_map(clip_title);
    }
    if title.is_none() {
        if let Ok(sel) = Selector::parse("title") {
            title = document
                .select(&sel)
                .next()
                .and_then(|el| clip_title(&el.text().collect::<String>()));
        }
    }

    let mut candidates = Vec::new();
    if let Ok(sel) = Selector::parse("link[rel]") {
        for link in document.select(&sel) {
            let rel = link.value().attr("rel").unwrap_or("").to_ascii_lowercase();
            if !rel.contains("icon") {
                continue;
            }
            if let Some(href) = link.value().attr("href") {
                candidates.push((href.to_string(), rel));
            }
        }
    }

    let favicon_url = ranked_favicon_hrefs(&candidates)
        .into_iter()
        .find_map(|href| resolve_url(page_url, href));
    (title, favicon_url)
}

fn href_looks_svg(href: &str) -> bool {
    href.split(['?', '#'])
        .next()
        .unwrap_or(href)
        .to_ascii_lowercase()
        .ends_with(".svg")
}

fn favicon_candidate_usable(href: &str, rel: &str) -> bool {
    !rel.split_whitespace().any(|token| token == "mask-icon") && !href_looks_svg(href)
}

fn ranked_favicon_hrefs(candidates: &[(String, String)]) -> Vec<&str> {
    let usable: Vec<(&str, &str)> = candidates
        .iter()
        .filter(|(href, rel)| favicon_candidate_usable(href, rel))
        .map(|(href, rel)| (href.as_str(), rel.as_str()))
        .collect();
    let mut out = Vec::new();
    if let Some((href, _)) = usable
        .iter()
        .find(|(_, rel)| rel.contains("apple-touch-icon"))
    {
        out.push(*href);
    }
    for (href, _) in &usable {
        if href.to_ascii_lowercase().contains(".png") && !out.contains(href) {
            out.push(*href);
        }
    }
    for (href, _) in &usable {
        if !out.contains(href) {
            out.push(*href);
        }
    }
    out
}

fn resolve_url(base: &str, href: &str) -> Option<String> {
    let href = href.trim();
    if href.is_empty() {
        return None;
    }
    let base_url = url::Url::parse(base).ok()?;
    let resolved = base_url.join(href).ok()?;
    if !matches!(resolved.scheme(), "http" | "https") || !same_origin(&base_url, &resolved) {
        return None;
    }
    doc_fetch_url(resolved.as_str()).ok()
}

fn favicon_data_url(content_type: &str, bytes: &[u8]) -> Option<String> {
    if bytes.is_empty() || bytes.len() > MAX_FAVICON_BYTES {
        return None;
    }
    let mime = content_type
        .split_once(';')
        .map(|(m, _)| m)
        .unwrap_or(content_type)
        .trim()
        .to_ascii_lowercase();
    if !ALLOWED_FAVICON_TYPES.contains(&mime.as_str()) {
        return None;
    }
    let encoded = general_purpose::STANDARD.encode(bytes);
    let data = format!("data:{mime};base64,{encoded}");
    if data.len() > MAX_FAVICON_DATA_URL_CHARS {
        None
    } else {
        Some(data)
    }
}

pub fn valid_favicon_data_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if !trimmed.starts_with("data:image/") || trimmed.len() > MAX_FAVICON_DATA_URL_CHARS {
        return None;
    }
    let rest = trimmed.strip_prefix("data:")?;
    let (mime, payload) = rest.split_once(";base64,")?;
    if !ALLOWED_FAVICON_TYPES.contains(&mime) || payload.is_empty() {
        return None;
    }
    if general_purpose::STANDARD.decode(payload).is_err()
        && general_purpose::STANDARD_NO_PAD.decode(payload).is_err()
    {
        return None;
    }
    Some(trimmed.to_string())
}

/// `Ok(true)` keep reading, `Ok(false)` stop (cap hit, silent), `Err` if overflow is refused.
fn take_limited_chunk(
    out: &mut Vec<u8>,
    data: &[u8],
    max: usize,
    reject_overflow: bool,
) -> Result<bool, String> {
    if data.is_empty() {
        return Ok(true);
    }
    let room = max.saturating_sub(out.len());
    if room == 0 {
        return if reject_overflow {
            Err("truncated".into())
        } else {
            Ok(false)
        };
    }
    if data.len() > room {
        if reject_overflow {
            return Err("truncated".into());
        }
        out.extend_from_slice(&data[..room]);
        return Ok(false);
    }
    out.extend_from_slice(data);
    if out.len() >= max {
        return if reject_overflow {
            Err("truncated".into())
        } else {
            Ok(false)
        };
    }
    Ok(true)
}

async fn read_limited(
    response: reqwest::Response,
    max: usize,
    reject_overflow: bool,
) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    let mut response = response;
    loop {
        let chunk = response.chunk().await.map_err(|e| e.to_string())?;
        match chunk {
            Some(data) => {
                if !take_limited_chunk(&mut out, &data, max, reject_overflow)? {
                    break;
                }
            }
            None => break,
        }
    }
    Ok(out)
}

/// GET the fragment-free URL. `with_favicon` fetches a same-origin icon only on 2xx.
pub async fn probe_doc_url(raw_url: &str, with_favicon: bool) -> Result<DocProbe, String> {
    let fetch_url = doc_fetch_url(raw_url)?;
    let client = privacy_client()?;
    let response = match client.get(&fetch_url).send().await {
        Ok(response) => response,
        Err(_) => {
            return Ok(DocProbe {
                title: None,
                favicon_data_url: None,
                status: LinkStatus::Unreachable,
            });
        }
    };
    let status = classify_http_status(response.status().as_u16());
    if status != LinkStatus::Ok {
        return Ok(DocProbe {
            title: None,
            favicon_data_url: None,
            status,
        });
    }
    let page_url = page_url_after_redirect(&fetch_url, response.url().as_str());
    let bytes = match html_bytes_for_ok_status(read_limited(response, MAX_HTML_BYTES, false).await)
    {
        Ok(bytes) => bytes,
        Err(status) => {
            return Ok(DocProbe {
                title: None,
                favicon_data_url: None,
                status,
            });
        }
    };
    let html = String::from_utf8_lossy(&bytes);
    let (title, favicon_url) = parse_preview_html(&html, &page_url);
    let favicon_data_url = if with_favicon {
        if let Ok(icon_client) = favicon_client() {
            let href = favicon_url.unwrap_or_else(|| format!("{}/favicon.ico", origin(&page_url)));
            fetch_favicon(&icon_client, &page_url, &href).await
        } else {
            None
        }
    } else {
        None
    };
    Ok(DocProbe {
        title,
        favicon_data_url,
        status,
    })
}

fn html_bytes_for_ok_status(body: Result<Vec<u8>, String>) -> Result<Vec<u8>, LinkStatus> {
    body.map_err(|_| LinkStatus::Unreachable)
}

/// Favicon relative hrefs follow the URL after redirects, not the typed link.
fn page_url_after_redirect(requested: &str, final_url: &str) -> String {
    doc_fetch_url(final_url).unwrap_or_else(|_| requested.to_string())
}

fn origin(url: &str) -> String {
    url::Url::parse(url)
        .ok()
        .map(|u| {
            let host = u.host_str().unwrap_or("");
            match u.port() {
                Some(port) => format!("{}://{}:{}", u.scheme(), host, port),
                None => format!("{}://{}", u.scheme(), host),
            }
        })
        .unwrap_or_default()
}

async fn fetch_favicon(client: &reqwest::Client, page_url: &str, href: &str) -> Option<String> {
    let fetch_url = doc_fetch_url(href).ok()?;
    let page = url::Url::parse(page_url).ok()?;
    let icon = url::Url::parse(&fetch_url).ok()?;
    if !same_origin(&page, &icon) {
        return None;
    }
    let response = client.get(&fetch_url).send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("image/x-icon")
        .to_string();
    let bytes = read_limited(response, MAX_FAVICON_BYTES, true).await.ok()?;
    favicon_data_url(&content_type, &bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cryptpad_fragment_never_reaches_the_fetch_url() {
        let raw = "https://cryptpad.fr/pad/#/2/pad/edit/s3cretKey";
        let fetch = doc_fetch_url(raw).expect("strip");
        assert_eq!(fetch, "https://cryptpad.fr/pad/");
        assert!(!fetch.contains('#'));
        assert!(!fetch.contains("s3cretKey"));
        assert!(!fetch.contains("/2/pad/edit"));
    }

    #[test]
    fn secret_query_and_fragment_are_dropped_together() {
        let raw = "https://example.com/a?token=abc123&x=1#frag";
        let fetch = doc_fetch_url(raw).expect("strip");
        assert_eq!(fetch, "https://example.com/a?x=1");
        assert!(!fetch.contains("abc123"));
        assert!(!fetch.contains('#'));
        assert!(!fetch.contains("frag"));
    }

    #[test]
    fn empty_fragment_is_dropped() {
        assert_eq!(
            doc_fetch_url("https://example.com/a#").as_deref(),
            Ok("https://example.com/a")
        );
    }

    #[test]
    fn non_http_urls_are_refused() {
        assert!(doc_fetch_url("ftp://example.com/a#x").is_err());
        assert!(doc_fetch_url("javascript:alert(1)#x").is_err());
        assert!(doc_fetch_url("not a url").is_err());
    }

    #[test]
    fn leftover_hash_is_refused() {
        // Unparseable input is returned unchanged by strip_fetch_secrets; the
        // leftover `#` must still fail closed so a CryptPad key cannot slip through.
        assert!(doc_fetch_url("not a url#/2/pad/edit/s3cretKey").is_err());
    }

    #[test]
    fn private_and_loopback_hosts_are_refused() {
        assert!(doc_fetch_url("http://127.0.0.1/pad").is_err());
        assert!(doc_fetch_url("http://0.1.2.3/pad").is_err());
        assert!(doc_fetch_url("http://localhost/pad").is_err());
        assert!(doc_fetch_url("http://192.168.1.9/pad").is_err());
        assert!(doc_fetch_url("http://10.0.0.1/pad").is_err());
        assert!(doc_fetch_url("http://[::1]/pad").is_err());
        assert!(doc_fetch_url("http://[::127.0.0.1]/pad").is_err());
        assert!(doc_fetch_url("http://[::ffff:127.0.0.1]/pad").is_err());
        assert!(doc_fetch_url("http://[64:ff9b::c0a8:101]/pad").is_err());
        assert!(doc_fetch_url("http://[64:ff9b::a9fe:a9fe]/pad").is_err());
        assert!(doc_fetch_url("http://[2002:c0a8:101::1]/pad").is_err());
        assert!(doc_fetch_url("http://[64:ff9b::808:808]/pad").is_ok());
        assert!(doc_fetch_url("http://[2002:808:808::1]/pad").is_ok());
        assert!(doc_fetch_url("https://cryptpad.fr/pad").is_ok());
    }

    #[test]
    fn userinfo_never_reaches_the_fetch_url() {
        let fetch = doc_fetch_url("https://user:pass@example.com/a#frag").expect("strip");
        assert_eq!(fetch, "https://example.com/a");
        assert!(!fetch.contains("user"));
        assert!(!fetch.contains("pass"));
        let odd = doc_fetch_url("http:user:pass@example.com/doc").expect("strip");
        assert_eq!(odd, "http://example.com/doc");
        assert_eq!(
            doc_fetch_url("https://user:pass@example.com").expect("strip"),
            "https://example.com"
        );
        assert_eq!(
            doc_fetch_url("https://user:pass@example.com/my file").expect("strip"),
            "https://example.com/my file"
        );
        let slash = doc_fetch_url("http://good.com\\@evil.com/pad").expect("strip");
        assert!(slash.starts_with("http://good.com/"), "{slash}");
        assert!(!slash.starts_with("http://evil.com"), "{slash}");
    }

    #[test]
    fn favicon_read_rejects_overflow_html_read_truncates() {
        let mut fav = Vec::new();
        assert_eq!(take_limited_chunk(&mut fav, &[1], 2, true), Ok(true));
        assert_eq!(
            take_limited_chunk(&mut fav, &[2], 2, true),
            Err("truncated".into())
        );
        let mut exact = Vec::new();
        assert_eq!(
            take_limited_chunk(&mut exact, &[1, 2], 2, true),
            Err("truncated".into())
        );
        let mut html = Vec::new();
        assert_eq!(
            take_limited_chunk(&mut html, &[1, 2, 3], 2, false),
            Ok(false)
        );
        assert_eq!(html, vec![1, 2]);
    }

    #[test]
    fn redirect_hops_drop_secrets_and_private_hosts() {
        let ok = url::Url::parse("https://docs.example.com/pad").unwrap();
        assert!(redirect_target_ok(&ok));
        let token = url::Url::parse("https://docs.example.com/pad?token=abc").unwrap();
        assert!(!redirect_target_ok(&token));
        let user = url::Url::parse("https://user:pass@docs.example.com/pad").unwrap();
        assert!(!redirect_target_ok(&user));
        let loopback = url::Url::parse("http://127.0.0.1/pad").unwrap();
        assert!(!redirect_target_ok(&loopback));
        let tracker = url::Url::parse("https://docs.example.com/pad?x=1").unwrap();
        assert!(redirect_target_ok(&tracker));
    }

    #[test]
    fn dropped_body_on_ok_status_is_unreachable() {
        assert_eq!(
            html_bytes_for_ok_status(Err("eof".into())),
            Err(LinkStatus::Unreachable)
        );
        assert_eq!(
            html_bytes_for_ok_status(Ok(b"<html>".to_vec())).unwrap(),
            b"<html>"
        );
    }

    #[test]
    fn favicon_base_follows_the_redirected_page() {
        assert_eq!(
            page_url_after_redirect("https://t.co/x", "https://docs.example.com/pad/"),
            "https://docs.example.com/pad/"
        );
        let html = r#"<html><head><link rel="icon" href="icon.png"></head></html>"#;
        let (_, favicon) = parse_preview_html(html, "https://docs.example.com/pad/");
        assert_eq!(
            favicon.as_deref(),
            Some("https://docs.example.com/pad/icon.png")
        );
    }

    #[test]
    fn http_status_maps_login_walls_away_from_not_found() {
        assert_eq!(classify_http_status(200), LinkStatus::Ok);
        assert_eq!(classify_http_status(204), LinkStatus::Ok);
        assert_eq!(classify_http_status(401), LinkStatus::NeedsLogin);
        assert_eq!(classify_http_status(403), LinkStatus::NeedsLogin);
        assert_eq!(classify_http_status(404), LinkStatus::NotFound);
        assert_eq!(classify_http_status(410), LinkStatus::NotFound);
        assert_eq!(classify_http_status(500), LinkStatus::Unreachable);
        assert_eq!(classify_http_status(302), LinkStatus::Unreachable);
    }

    #[test]
    fn html_title_prefers_og_title_and_resolves_favicon() {
        let html = r#"
            <html><head>
            <title>Ignored</title>
            <meta property="og:title" content="  Meeting notes  ">
            <link rel="shortcut icon" href="/favicon.ico">
            <link rel="apple-touch-icon" href="https://cdn.example.com/a.png#token">
            </head></html>
        "#;
        let (title, favicon) = parse_preview_html(html, "https://docs.example.com/pad/#secret");
        assert_eq!(title.as_deref(), Some("Meeting notes"));
        assert_eq!(
            favicon.as_deref(),
            Some("https://docs.example.com/favicon.ico")
        );
    }

    #[test]
    fn favicon_href_must_share_the_page_origin() {
        let html = r#"
            <html><head>
            <link rel="icon" href="https://tracker.example/pixel.png">
            <link rel="apple-touch-icon" href="//cdn.example.com/a.png">
            </head></html>
        "#;
        let (_, favicon) = parse_preview_html(html, "https://docs.example.com/pad");
        assert_eq!(favicon, None);
        assert_eq!(
            resolve_url("https://docs.example.com/a", "/icons/app.png").as_deref(),
            Some("https://docs.example.com/icons/app.png")
        );
        assert_eq!(
            resolve_url(
                "https://docs.example.com/a",
                "https://cdn.example.com/a.png"
            ),
            None
        );
    }

    #[test]
    fn favicon_data_url_rejects_svg_and_oversize() {
        assert!(favicon_data_url("image/svg+xml", b"<svg></svg>").is_none());
        assert!(favicon_data_url("image/png", &[]).is_none());
        let ok = favicon_data_url("image/png", &[1, 2, 3]).expect("png");
        assert!(ok.starts_with("data:image/png;base64,"));
        assert_eq!(valid_favicon_data_url(&ok).as_deref(), Some(ok.as_str()));
        assert!(valid_favicon_data_url("https://example.com/favicon.ico").is_none());
        assert!(valid_favicon_data_url("data:image/svg+xml;base64,YQ==").is_none());
        assert!(valid_favicon_data_url("data:image/png;base64,not base64 at all!").is_none());
    }

    #[test]
    fn svg_and_mask_icon_links_do_not_block_a_later_ico() {
        let html = r#"
            <html><head>
            <link rel="mask-icon" href="/safari.svg">
            <link rel="icon" href="/icon.svg">
            <link rel="icon" href="/favicon.ico">
            </head></html>
        "#;
        let (_, favicon) = parse_preview_html(html, "https://docs.example.com/pad/");
        assert_eq!(
            favicon.as_deref(),
            Some("https://docs.example.com/favicon.ico")
        );
    }
}
