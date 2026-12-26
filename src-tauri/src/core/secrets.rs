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

const SENSITIVE_KEYS: &[&str] = &[
    "password",
    "passwd",
    "secret",
    "clientsecret",
    "apikey",
    "accesstoken",
    "authtoken",
    "refreshtoken",
    "privatekey",
    "signingsecret",
    "webhooksecret",
    "dbpassword",
    "apitoken",
    "secretkey",
];

fn yaml_secret_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r##"(?im)^\s*(?:password|passwd|api_key|apikey|secret|secret_key|client_secret|access_token|auth_token|private_key|db_password|signing_secret|webhook_secret)\s*:\s*['"]?([^\s'"#]{6,})['"]?\s*(?:#.*)?$"##,
        )
        .expect("static YAML secret regex must compile")
    })
}

fn cli_flag_secret_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r#"(?i)(?:--(?:password|passwd|api-key|apikey|token|secret|client-secret)(?:=|\s+))['"]?([^\s'"]{6,})"#,
        )
        .expect("static CLI flag secret regex must compile")
    })
}

fn curl_user_secret_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"(?i)\bcurl\b[^\n]*?\s(?:-u|--user)\s+[^\s:'"]+:([^\s'"]{4,})"#)
            .expect("static curl user secret regex must compile")
    })
}

fn is_placeholder_secret(value: &str) -> bool {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return true;
    }
    let lower = trimmed.to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "null"
            | "none"
            | "changeme"
            | "example"
            | "placeholder"
            | "redacted"
            | "undefined"
            | "true"
            | "false"
    ) || lower.starts_with("your_")
        || lower.starts_with("your-")
        || trimmed.starts_with('<')
        || trimmed.starts_with("***")
        || trimmed.starts_with("•••")
}

fn normalize_key(key: &str) -> String {
    key.chars()
        .filter(|c| *c != '_' && *c != '-')
        .flat_map(|c| c.to_lowercase())
        .collect()
}

fn scan_json_value_for_secret(value: &serde_json::Value, depth: usize, budget: &mut usize) -> bool {
    if depth > 8 || *budget == 0 {
        return false;
    }
    *budget -= 1;

    match value {
        serde_json::Value::Object(map) => {
            for (key, val) in map {
                if let serde_json::Value::String(s) = val {
                    let norm = normalize_key(key);
                    if SENSITIVE_KEYS.contains(&norm.as_str())
                        && s.trim().chars().count() >= 6
                        && !is_placeholder_secret(s)
                    {
                        return true;
                    }
                } else if scan_json_value_for_secret(val, depth + 1, budget) {
                    return true;
                }
            }
            false
        }
        serde_json::Value::Array(items) => items
            .iter()
            .any(|item| scan_json_value_for_secret(item, depth + 1, budget)),
        _ => false,
    }
}

fn detect_json_secret(trimmed: &str) -> bool {
    if !((trimmed.starts_with('{') && trimmed.ends_with('}'))
        || (trimmed.starts_with('[') && trimmed.ends_with(']')))
    {
        return false;
    }
    let Ok(parsed) = serde_json::from_str::<serde_json::Value>(trimmed) else {
        return false;
    };
    let mut budget = 512usize;
    scan_json_value_for_secret(&parsed, 0, &mut budget)
}

fn detect_yaml_secret(trimmed: &str) -> bool {
    yaml_secret_regex()
        .captures_iter(trimmed)
        .filter_map(|cap| cap.get(1))
        .any(|m| !is_placeholder_secret(m.as_str()))
}

fn detect_cli_secret(trimmed: &str) -> bool {
    cli_flag_secret_regex()
        .captures_iter(trimmed)
        .filter_map(|cap| cap.get(1))
        .any(|m| !is_placeholder_secret(m.as_str()))
        || curl_user_secret_regex()
            .captures_iter(trimmed)
            .filter_map(|cap| cap.get(1))
            .any(|m| !is_placeholder_secret(m.as_str()))
}

/// High-precision pattern and structured matcher for credentials and secret tokens.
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
    if detect_json_secret(trimmed) {
        return Some("JSON Secret");
    }
    if detect_yaml_secret(trimmed) {
        return Some("YAML Secret");
    }
    if detect_cli_secret(trimmed) {
        return Some("CLI Secret");
    }
    None
}

/// Mask a secret string, optionally using zero-leak full redaction (`••••••••••••••••`).
pub fn mask_secret_with_mode(raw: &str, strict: bool) -> String {
    if strict {
        return "••••••••••••••••".to_string();
    }
    mask_secret(raw)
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

/// Build a safe, truncated preview for non-secret or secret text entries.
pub fn build_preview_with_mode(raw: &str, is_secret: bool, strict_mask: bool) -> String {
    if is_secret {
        return mask_secret_with_mode(raw, strict_mask);
    }
    let normalized = raw.replace("\r\n", "\n").trim().to_string();
    if normalized.chars().count() <= MAX_PREVIEW_CHARS {
        return normalized;
    }
    let mut out: String = normalized.chars().take(MAX_PREVIEW_CHARS).collect();
    out.push('…');
    out
}

/// Build a safe, truncated preview using the default masking mode.
pub fn build_preview(raw: &str, is_secret: bool) -> String {
    build_preview_with_mode(raw, is_secret, false)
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
        let db = format!(
            "postgres://{}:{}@db.internal:5432/app",
            "admin", "s3cr3tPass"
        );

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
        assert_eq!(
            detect_secret("https://api.example.com/v2/users?page=1"),
            None
        );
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

    #[test]
    fn detects_structured_json_yaml_and_cli_secrets() {
        let json_secret = r#"{"user":"alice","credentials":{"client_secret":"s3cr3tValue987"}}"#;
        let yaml_secret = "service: api\n  db_password: superSecretPassword!\n";
        let cli_flag = "mycli deploy --token=prodToken99887766 --env=prod";
        let curl_user = "curl -u admin:pass1234 https://api.example.com/v1/health";
        let multi_secret = "export API_KEY=demo123456\n-----BEGIN EC PRIVATE KEY-----\nMHcCAQEE";

        assert_eq!(detect_secret(json_secret), Some("JSON Secret"));
        assert_eq!(detect_secret(yaml_secret), Some("YAML Secret"));
        assert_eq!(detect_secret(cli_flag), Some("CLI Secret"));
        assert_eq!(detect_secret(curl_user), Some("CLI Secret"));
        assert!(detect_secret(multi_secret).is_some());
    }

    #[test]
    fn ignores_placeholders_demo_json_and_invalid_jwt() {
        let demo_json = r#"{"user_id":1042,"db":{"host":"127.0.0.1","port":5432}}"#;
        let placeholder_json = r#"{"password":"changeme","api_key":"your_api_key_here"}"#;
        let placeholder_yaml = "password: <enter-password>\napi_key: placeholder\n";
        let invalid_jwt = "eyJhbGciOiJIUzI1NiJ9.notbase64";
        assert_eq!(detect_secret(demo_json), None);
        assert_eq!(detect_secret(placeholder_json), None);
        assert_eq!(detect_secret(placeholder_yaml), None);
        assert_eq!(detect_secret(invalid_jwt), None);
    }

    #[test]
    fn strict_mask_reveals_zero_characters() {
        let fake_stripe = ["sk", "live", "51ABCdef12345678909f2a"].join("_");
        assert_eq!(
            mask_secret_with_mode(&fake_stripe, true),
            "••••••••••••••••"
        );
        assert_eq!(
            build_preview_with_mode(&fake_stripe, true, true),
            "••••••••••••••••"
        );
    }
}
