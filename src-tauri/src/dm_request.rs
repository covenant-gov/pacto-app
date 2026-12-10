/// DM request trust policy and spam retention knobs (data layer).

pub const BURST_WINDOW_SECS: i64 = 120;
pub const SPAM_RETENTION_SECS: i64 = 30 * 24 * 60 * 60;
pub const DM_MESSAGE_POLICY_KEY: &str = "dm_message_policy";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DmMessagePolicy {
    Everyone,
    Squads,
    Nobody,
}

impl DmMessagePolicy {
    pub fn parse(value: &str) -> Self {
        match value {
            "squads" => Self::Squads,
            "nobody" => Self::Nobody,
            _ => Self::Everyone,
        }
    }

    pub fn from_setting(value: Option<&str>) -> Self {
        value.map(Self::parse).unwrap_or(Self::Everyone)
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Everyone => "everyone",
            Self::Squads => "squads",
            Self::Nobody => "nobody",
        }
    }

    pub fn parse_strict(value: &str) -> Result<Self, String> {
        match value {
            "everyone" => Ok(Self::Everyone),
            "squads" => Ok(Self::Squads),
            "nobody" => Ok(Self::Nobody),
            _ => Err(format!("invalid dm message policy: {value}")),
        }
    }
}

/// Whether an inbound DM rumor should be stored. MLS welcomes never call this.
pub fn allow_incoming_dm(policy: DmMessagePolicy, shares_squad: bool, existing_chat: bool) -> bool {
    match policy {
        DmMessagePolicy::Everyone => true,
        DmMessagePolicy::Squads => shares_squad || existing_chat,
        DmMessagePolicy::Nobody => existing_chat,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn everyone_stores_strangers() {
        assert!(allow_incoming_dm(DmMessagePolicy::Everyone, false, false));
    }

    #[test]
    fn squads_stores_squad_or_existing() {
        assert!(allow_incoming_dm(DmMessagePolicy::Squads, true, false));
        assert!(allow_incoming_dm(DmMessagePolicy::Squads, false, true));
        assert!(!allow_incoming_dm(DmMessagePolicy::Squads, false, false));
    }

    #[test]
    fn nobody_stores_existing_only() {
        assert!(allow_incoming_dm(DmMessagePolicy::Nobody, true, true));
        assert!(!allow_incoming_dm(DmMessagePolicy::Nobody, true, false));
        assert!(!allow_incoming_dm(DmMessagePolicy::Nobody, false, false));
    }

    #[test]
    fn missing_setting_is_everyone() {
        assert_eq!(
            DmMessagePolicy::from_setting(None),
            DmMessagePolicy::Everyone
        );
        assert_eq!(
            DmMessagePolicy::from_setting(Some("nope")),
            DmMessagePolicy::Everyone
        );
    }
}
