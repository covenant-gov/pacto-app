//! Curated Commons region catalog and NIP-32 `pacto.region` labels.

use nostr_sdk::prelude::*;
use serde::Deserialize;
use std::collections::HashMap;
use std::sync::OnceLock;

use crate::nostr_tags;

pub const PACTO_REGION_LABEL: &str = "pacto.region";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RegionLevel {
    Country,
    Subdivision,
    Metro,
}

#[derive(Debug, Clone, Deserialize)]
pub struct RegionEntry {
    pub code: String,
    pub level: RegionLevel,
    pub parent: Option<String>,
    pub names: RegionNames,
    pub center: [f64; 2],
    #[serde(rename = "radiusKm")]
    pub radius_km: f64,
    #[serde(default)]
    pub deprecated: bool,
    #[serde(default)]
    pub successor: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct RegionNames {
    pub en: String,
    pub es: String,
}

#[derive(Deserialize)]
struct RegionFile {
    regions: Vec<RegionEntry>,
}

struct Catalog {
    by_code: HashMap<String, RegionEntry>,
}

fn catalog() -> &'static Catalog {
    static CATALOG: OnceLock<Catalog> = OnceLock::new();
    CATALOG.get_or_init(|| {
        const RAW: &str = include_str!("../../src/lib/commons/regions.json");
        let parsed: RegionFile = serde_json::from_str(RAW).expect("regions.json");
        let mut by_code = HashMap::with_capacity(parsed.regions.len());
        for row in parsed.regions {
            by_code.insert(row.code.clone(), row);
        }
        Catalog { by_code }
    })
}

fn normalize_code(code: &str) -> String {
    code.trim().to_ascii_lowercase()
}

pub fn get_region(code: &str) -> Option<&'static RegionEntry> {
    catalog().by_code.get(&normalize_code(code))
}

pub fn resolve_region(code: &str) -> Option<&'static RegionEntry> {
    let mut current = get_region(code)?;
    let mut seen = std::collections::HashSet::new();
    while current.deprecated {
        if !seen.insert(current.code.as_str()) {
            return None;
        }
        let succ = current.successor.as_deref()?;
        current = get_region(succ)?;
    }
    Some(current)
}

/// Country → … → leaf.
pub fn ancestry(code: &str) -> Vec<&'static RegionEntry> {
    let Some(leaf) = resolve_region(code) else {
        return Vec::new();
    };
    let mut chain = Vec::new();
    let mut cur = Some(leaf);
    let mut seen = std::collections::HashSet::new();
    while let Some(row) = cur {
        if !seen.insert(row.code.as_str()) {
            break;
        }
        chain.push(row);
        cur = row.parent.as_deref().and_then(get_region);
    }
    chain.reverse();
    chain
}

pub fn is_valid_region_code(code: &str) -> bool {
    resolve_region(code).is_some()
}

/// Reject unknown; resolve deprecated; emit `L pacto.region` plus one `l` per ancestry.
pub fn region_label_tags(code: &str) -> Result<Vec<Tag>, String> {
    let leaf = resolve_region(code).ok_or_else(|| format!("Unknown region: {code}"))?;
    let chain = ancestry(&leaf.code);
    let mut tags = Vec::with_capacity(1 + chain.len());
    tags.push(nostr_tags::uppercase_letter_tag(
        Alphabet::L,
        [PACTO_REGION_LABEL],
    ));
    for row in chain {
        tags.push(nostr_tags::letter_tag(
            Alphabet::L,
            [row.code.as_str(), PACTO_REGION_LABEL],
        ));
    }
    Ok(tags)
}

fn tag_vec(tag: &Tag) -> Vec<String> {
    tag.clone().to_vec()
}

/// Region `l` values marked `pacto.region` (unresolved).
pub fn region_l_values(tags: &Tags) -> Vec<String> {
    let mut out = Vec::new();
    for tag in tags.iter() {
        if !nostr_tags::is_letter(tag, Alphabet::L) {
            continue;
        }
        let v = tag_vec(tag);
        if v.get(2).map(String::as_str) != Some(PACTO_REGION_LABEL) {
            continue;
        }
        if let Some(code) = v.get(1) {
            if !code.is_empty() {
                out.push(code.clone());
            }
        }
    }
    out
}

pub fn leaf_region_code(tags: &Tags) -> Option<String> {
    let codes = region_l_values(tags);
    let mut best: Option<&'static RegionEntry> = None;
    for raw in codes {
        let Some(row) = resolve_region(&raw) else {
            continue;
        };
        let rank = |l: RegionLevel| match l {
            RegionLevel::Country => 1,
            RegionLevel::Subdivision => 2,
            RegionLevel::Metro => 3,
        };
        best = Some(match best {
            None => row,
            Some(cur)
                if rank(row.level) > rank(cur.level)
                    || (rank(row.level) == rank(cur.level) && row.code.len() > cur.code.len()) =>
            {
                row
            }
            Some(cur) => cur,
        });
    }
    best.map(|r| r.code.clone())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn label_parts(tags: &[Tag]) -> Vec<Vec<String>> {
        tags.iter().map(tag_vec).collect()
    }

    #[test]
    fn catalog_has_required_metros_and_locales() {
        for code in [
            "us-ca-bayarea",
            "us-wa-seattle",
            "co-dc-bogota",
            "es-ct-barcelona",
            "co-ant-medellin",
        ] {
            let row = get_region(code).expect(code);
            assert_eq!(row.level, RegionLevel::Metro);
            assert!(!row.names.en.is_empty());
            assert!(!row.names.es.is_empty());
            assert!(!row.deprecated);
        }
    }

    #[test]
    fn resolve_follows_deprecated_successor() {
        assert!(get_region("us-ca-sf").unwrap().deprecated);
        assert_eq!(resolve_region("us-ca-sf").unwrap().code, "us-ca-bayarea");
        assert!(resolve_region("not-a-place").is_none());
    }

    #[test]
    fn bay_area_labels_are_namespace_plus_three_l() {
        let tags = region_label_tags("us-ca-bayarea").unwrap();
        let expected: Vec<Vec<String>> = vec![
            vec!["L".into(), PACTO_REGION_LABEL.into()],
            vec!["l".into(), "us".into(), PACTO_REGION_LABEL.into()],
            vec!["l".into(), "us-ca".into(), PACTO_REGION_LABEL.into()],
            vec![
                "l".into(),
                "us-ca-bayarea".into(),
                PACTO_REGION_LABEL.into(),
            ],
        ];
        assert_eq!(label_parts(&tags), expected);
    }

    #[test]
    fn subdivision_and_country_label_counts() {
        let ca = region_label_tags("us-ca").unwrap();
        let l_count = ca
            .iter()
            .filter(|t| nostr_tags::is_letter(t, Alphabet::L))
            .count();
        assert_eq!(l_count, 2);
        let us = region_label_tags("us").unwrap();
        let l_count = us
            .iter()
            .filter(|t| nostr_tags::is_letter(t, Alphabet::L))
            .count();
        assert_eq!(l_count, 1);
    }

    #[test]
    fn unknown_code_is_rejected() {
        assert!(region_label_tags("not-a-place").is_err());
    }

    #[test]
    fn deprecated_code_emits_successor_labels() {
        let tags = region_label_tags("us-ca-sf").unwrap();
        let parts = label_parts(&tags);
        assert!(parts.iter().any(|p| p.get(1).map(String::as_str) == Some("us-ca-bayarea")));
        assert!(!parts.iter().any(|p| p.get(1).map(String::as_str) == Some("us-ca-sf")));
    }
}
