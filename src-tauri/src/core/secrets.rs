use std::sync::OnceLock;

use regex::Regex;
use sha2::{Digest, Sha256};

use super::models::{ContentKind, MAX_PREVIEW_CHARS};

struct SecretRule {
    label: &'static str,
    regex: Regex,
}

fn secret_rules() -> &'static [SecretRule] {
    static RULES: OnceLock<Vec<SecretRule>> = OnceLock::new();
    RULES.get_or_init(|| {
        let defs: &[(&'static str, &'static str)] = &[
            (
                "PEM Key",
                r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----",
            ),
            (
                "Stripe Key",
                r"\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b",
            ),
            (
                "Stripe Webhook",
                r"\bwhsec_[A-Za-z0-9]{16,}\b",
            ),
            (
                "Anthropic Key",
                r"\bsk-ant-[A-Za-z0-9_-]{16,}\b",
            ),
            (
                "OpenAI Key",
                r"\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}\b",
            ),
            (
                "GitHub Token",
                r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{22,}\b",
            ),
            (
                "AWS Key",
                r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b",
            ),
            (
                "Slack Token",
                r"\bxox[baprs]-[A-Za-z0-9-]{10,}\b",
            ),
            (
                "npm Token",
                r"\bnpm_[A-Za-z0-9]{20,}\b",
            ),
            (
                "JWT",
                r"\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b",
            ),
            (
                "Auth Header",
                r"(?i)\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{12,}",
            ),
            (
                "DB URL",
                r"(?i)\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|rediss|amqp|amqps)://[^:\s/@]+:[^@\s]+@[^\s]+",
            ),
            (
                "Env Secret",
                r"(?im)^\s*(?:export\s+)?[A-Z0-9_]*(?:API_KEY|SECRET_KEY|PRIVATE_KEY|DB_PASSWORD|CLIENT_SECRET|ACCESS_TOKEN|AUTH_TOKEN|SIGNING_SECRET|WEBHOOK_SECRET)\s*=\s*['\x22]?[^\s'\x22]{6,}",
            ),
        ];

        defs.iter()
            .map(|(label, pattern)| SecretRule {
                label,
                regex: Regex::new(pattern).expect("static secret regex must compile"),
            })
            .collect()
    })
}

/// High-precision pattern matcher for credentials and secret tokens.
///
/// Intentionally avoids Shannon entropy guessing to prevent false-positive
/// masking/burning of UUIDs, git SHAs, or integrity hashes.
pub fn detect_secret(raw: &str) -> Option<&'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    for rule in secret_rules() {
        if rule.regex.is_match(trimmed) {
            return Some(rule.label);
        }
    }
    None
}

/// Strictly mask a secret string into a single-line safe preview.
///
/// Secrets shorter than 12 characters reveal zero characters (`••••••••`).
/// Longer secrets reveal only a short non-sensitive prefix and the final 4 chars.
pub fn mask_secret(raw: &str) -> String {
    let compact = raw.lines().next().unwrap_or("").trim();
    let chars: Vec<char> = compact.chars().collect();
    if chars.len() < 12 {
        return "••••••••".to_string();
    }

    let prefix_len = if let Some(pos) = compact.find(['_', '-']) {
        (pos + 1).clamp(3, 8).min(chars.len().saturating_sub(6))
    } else if compact.starts_with("Bearer ") || compact.starts_with("bearer ") {
        7
    } else if compact.starts_with("Basic ") || compact.starts_with("basic ") {
        6
    } else if let Some(scheme_end) = compact.find("://") {
        (scheme_end + 3).min(12)
    } else {
        4
    };

    let prefix: String = chars[..prefix_len].iter().collect();
    let suffix: String = chars[chars.len() - 4..].iter().collect();
    format!("{prefix}••••{suffix}")
}

/// Build a safe, truncated preview for non-secret text entries.
pub fn build_preview(raw: &str, is_secret: bool) -> String {
    if is_secret {
        return mask_secret(raw);
    }
    let normalized = raw.replace("\r\n", "\n").trim().to_string();
    if normalized.chars().count() <= MAX_PREVIEW_CHARS {
        return normalized;
    }
    let mut out: String = normalized.chars().take(MAX_PREVIEW_CHARS).collect();
    out.push('…');
    out
}

/// Classify content with precedence: `Secret > Json > Url > Email > Cmd > Code > Text`.
pub fn classify_content(raw: &str, is_secret: bool) -> ContentKind {
    if is_secret {
        return ContentKind::Secret;
    }
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return ContentKind::Text;
    }

    if ((trimmed.starts_with('{') && trimmed.ends_with('}'))
        || (trimmed.starts_with('[') && trimmed.ends_with(']')))
        && serde_json::from_str::<serde_json::Value>(trimmed).is_ok()
    {
        return ContentKind::Json;
    }

    if !trimmed.contains('\n')
        && !trimmed.contains(' ')
        && (trimmed.starts_with("https://")
            || trimmed.starts_with("http://")
            || trimmed.starts_with("ws://")
            || trimmed.starts_with("wss://"))
    {
        return ContentKind::Url;
    }

    if looks_like_email(trimmed) {
        return ContentKind::Email;
    }

    if looks_like_cmd(trimmed) {
        return ContentKind::Cmd;
    }

    if looks_like_code(trimmed) {
        return ContentKind::Code;
    }

    ContentKind::Text
}

fn looks_like_email(text: &str) -> bool {
    if text.contains('\n') || text.contains(' ') {
        return false;
    }
    let Some((local, domain)) = text.split_once('@') else {
        return false;
    };
    !local.is_empty()
        && !domain.is_empty()
        && !domain.contains('@')
        && domain.contains('.')
        && !domain.starts_with('.')
        && !domain.ends_with('.')
}

fn looks_like_cmd(text: &str) -> bool {
    let first = text.lines().next().unwrap_or("").trim();
    let prefixes = [
        "$ ",
        "git ",
        "npm ",
        "npx ",
        "pnpm ",
        "yarn ",
        "cargo ",
        "docker ",
        "docker-compose ",
        "kubectl ",
        "curl ",
        "wget ",
        "ssh ",
        "scp ",
        "pip ",
        "pip3 ",
        "python ",
        "python3 ",
        "node ",
        "go ",
        "brew ",
        "apt ",
        "apt-get ",
        "sudo ",
        "make ",
        "ls ",
        "cd ",
        "grep ",
        "rg ",
        "chmod ",
    ];
    prefixes.iter().any(|p| first.starts_with(p))
}

fn looks_like_code(text: &str) -> bool {
    let code_markers = [
        "SELECT ",
        "INSERT ",
        "UPDATE ",
        "DELETE ",
        "const ",
        "let ",
        "function ",
        "export ",
        "import ",
        "fn ",
        "pub fn ",
        "def ",
        "class ",
        "interface ",
        "type ",
        "=>",
        "===",
        "->",
    ];
    let upper_check = text.to_ascii_uppercase();
    if upper_check.starts_with("SELECT ")
        || upper_check.starts_with("INSERT ")
        || upper_check.starts_with("UPDATE ")
        || upper_check.starts_with("DELETE ")
    {
        return true;
    }
    code_markers.iter().any(|marker| text.contains(marker))
        || (text.contains('\n') && (text.contains('{') || text.contains(';')))
}

pub fn sha256_bytes(text: &str) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(text.as_bytes());
    let result = hasher.finalize();
    let mut out = [0u8; 32];
    out.copy_from_slice(&result);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_stripe_github_aws_jwt_and_db_urls() {
        let stripe = ["sk", "live", "51ABCdef1234567890xyz"].join("_");
        let gh = ["ghp", "1234567890abcdefghijklmnop"].join("_");
        let aws = ["AKIA", "IOSFODNN7EXAMPLE"].join("");
        let jwt = [
            "eyJhbGciOiJIUzI1NiJ9",
            "eyJzdWIiOiIxMjM0NTY3ODkwIn0",
            "dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U",
        ]
        .join(".");
        let db = format!("postgres://{}:{}@db.internal:5432/app", "admin", "s3cr3tPass");

        assert_eq!(detect_secret(&stripe), Some("Stripe Key"));
        assert_eq!(detect_secret(&gh), Some("GitHub Token"));
        assert_eq!(detect_secret(&aws), Some("AWS Key"));
        assert_eq!(detect_secret(&jwt), Some("JWT"));
        assert_eq!(detect_secret(&db), Some("DB URL"));
    }

    #[test]
    fn detects_pem_openai_anthropic_slack_and_env_secrets() {
        let pem = format!("-----BEGIN {} PRIVATE KEY-----\nMIIB...", "RSA");
        let openai = ["sk", "proj", "abcdefghijklmnopqrstuvwxyz1234"].join("-");
        let anthropic = ["sk", "ant", "api03-abcdefghijklmnopqrst"].join("-");
        let slack = ["xoxb", "1234567890", "abcdefghijkl"].join("-");
        let env = "STRIPE_API_KEY=demo_value_99887766";

        assert_eq!(detect_secret(&pem), Some("PEM Key"));
        assert_eq!(detect_secret(&openai), Some("OpenAI Key"));
        assert_eq!(detect_secret(&anthropic), Some("Anthropic Key"));
        assert_eq!(detect_secret(&slack), Some("Slack Token"));
        assert_eq!(detect_secret(env), Some("Env Secret"));
    }

    #[test]
    fn does_not_flag_uuids_git_shas_or_plain_code() {
        assert_eq!(detect_secret("550e8400-e29b-41d4-a716-446655440000"), None);
        assert_eq!(detect_secret("f47ac10b58cc4372a5670e02b2c3d479"), None);
        assert_eq!(detect_secret("https://api.example.com/v2/users?page=1"), None);
        assert_eq!(detect_secret("const greeting = 'hello world';"), None);
    }

    #[test]
    fn masks_short_and_long_secrets_safely() {
        assert_eq!(mask_secret("shortkey"), "••••••••");
        let fake_stripe = ["sk", "live", "51ABCdef12345678909f2a"].join("_");
        let masked = mask_secret(&fake_stripe);
        assert!(masked.starts_with("sk_"));
        assert!(masked.contains("••••"));
        assert!(masked.ends_with("9f2a"));
        assert!(!masked.contains("51ABCdef"));
    }

    #[test]
    fn classifies_content_by_precedence() {
        let db = format!("postgres://{}:{}@localhost/db", "user", "pass");
        assert_eq!(classify_content(&db, true), ContentKind::Secret);
        assert_eq!(classify_content(r#"{"id": 1}"#, false), ContentKind::Json);
        assert_eq!(
            classify_content("https://github.com/clipchord/clipchord", false),
            ContentKind::Url
        );
        assert_eq!(
            classify_content("dev@clipchord.dev", false),
            ContentKind::Email
        );
        assert_eq!(
            classify_content("docker compose up -d", false),
            ContentKind::Cmd
        );
        assert_eq!(
            classify_content("SELECT user_id FROM accounts;", false),
            ContentKind::Code
        );
        assert_eq!(
            classify_content("Sprint retro notes for Friday", false),
            ContentKind::Text
        );
    }

    #[test]
    fn sha256_is_deterministic_and_distinct() {
        let a = sha256_bytes("alpha");
        let b = sha256_bytes("alpha");
        let c = sha256_bytes("beta");
        assert_eq!(a, b);
        assert_ne!(a, c);
    }
}
