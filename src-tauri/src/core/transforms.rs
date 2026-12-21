use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Map, Value};

use super::models::{TransformMode, TransformResult};

const MAX_TS_DEPTH: usize = 8;

/// Apply a deterministic transform to `input`.
///
/// Never silently swallows failure: when a transform cannot run (for example,
/// `TS` on non-JSON), `applied` is `false` and `fallback_reason` explains why.
pub fn apply_transform(input: &str, mode: TransformMode) -> TransformResult {
    match mode {
        TransformMode::Raw => TransformResult {
            mode,
            output: input.to_string(),
            applied: true,
            redacted: false,
            fallback_reason: None,
            warning: None,
        },
        TransformMode::Ts => transform_json_to_ts(input),
        TransformMode::Env => transform_to_env(input),
        TransformMode::OneLine => transform_to_one_line(input),
        TransformMode::Case => transform_case_tokens(input),
    }
}

fn fail(mode: TransformMode, reason: impl Into<String>) -> TransformResult {
    TransformResult {
        mode,
        output: String::new(),
        applied: false,
        redacted: false,
        fallback_reason: Some(reason.into()),
        warning: None,
    }
}

// ---------------------------------------------------------------------------
// TS: JSON -> TypeScript interface / type
// ---------------------------------------------------------------------------

struct TsBuilder {
    interfaces: Vec<String>,
    used_names: BTreeSet<String>,
}

impl TsBuilder {
    fn new() -> Self {
        Self {
            interfaces: Vec::new(),
            used_names: BTreeSet::new(),
        }
    }

    fn alloc_name(&mut self, desired: &str) -> String {
        let base = to_pascal_ident(desired);
        if self.used_names.insert(base.clone()) {
            return base;
        }
        let mut idx = 2usize;
        loop {
            let candidate = format!("{base}{idx}");
            if self.used_names.insert(candidate.clone()) {
                return candidate;
            }
            idx += 1;
        }
    }

    fn build_object_interface(
        &mut self,
        suggested_name: &str,
        objects: &[&Map<String, Value>],
        depth: usize,
    ) -> String {
        let name = self.alloc_name(suggested_name);
        if depth > MAX_TS_DEPTH {
            self.interfaces
                .push(format!("export interface {name} {{\n  [key: string]: unknown;\n}}"));
            return name;
        }

        let total = objects.len();
        let mut key_counts: BTreeMap<String, usize> = BTreeMap::new();
        let mut key_values: BTreeMap<String, Vec<&Value>> = BTreeMap::new();

        for obj in objects {
            for (k, v) in *obj {
                *key_counts.entry(k.clone()).or_insert(0) += 1;
                key_values.entry(k.clone()).or_default().push(v);
            }
        }

        let mut lines = Vec::with_capacity(key_counts.len());
        for (key, vals) in key_values {
            let count = key_counts.get(&key).copied().unwrap_or(0);
            let optional = if count < total { "?" } else { "" };
            let ts_type = self.infer_union_type(&vals, &key, depth + 1);
            let prop_name = format_ts_prop_key(&key);
            lines.push(format!("  {prop_name}{optional}: {ts_type};"));
        }

        let body = if lines.is_empty() {
            format!("export interface {name} {{}}")
        } else {
            format!("export interface {name} {{\n{}\n}}", lines.join("\n"))
        };
        self.interfaces.push(body);
        name
    }

    fn infer_union_type(&mut self, values: &[&Value], key_hint: &str, depth: usize) -> String {
        if values.is_empty() {
            return "unknown".to_string();
        }
        if depth > MAX_TS_DEPTH {
            return "unknown".to_string();
        }

        let mut obj_samples: Vec<&Map<String, Value>> = Vec::new();
        let mut array_elems: Vec<&Value> = Vec::new();
        let mut types: Vec<String> = Vec::new();

        for val in values {
            match val {
                Value::Null => push_unique(&mut types, "null".to_string()),
                Value::Bool(_) => push_unique(&mut types, "boolean".to_string()),
                Value::Number(_) => push_unique(&mut types, "number".to_string()),
                Value::String(_) => push_unique(&mut types, "string".to_string()),
                Value::Array(items) => {
                    for item in items {
                        array_elems.push(item);
                    }
                    if items.is_empty() {
                        push_unique(&mut types, "unknown[]".to_string());
                    }
                }
                Value::Object(map) => obj_samples.push(map),
            }
        }

        if !obj_samples.is_empty() {
            let iface_name = self.build_object_interface(key_hint, &obj_samples, depth);
            push_unique(&mut types, iface_name);
        }

        if !array_elems.is_empty() {
            types.retain(|t| t != "unknown[]");
            let item_hint = format!("{key_hint}Item");
            let elem_type = self.infer_union_type(&array_elems, &item_hint, depth + 1);
            let arr_type = if elem_type.contains(" | ") {
                format!("({elem_type})[]")
            } else {
                format!("{elem_type}[]")
            };
            push_unique(&mut types, arr_type);
        }

        if types.is_empty() {
            "unknown".to_string()
        } else {
            types.join(" | ")
        }
    }
}

fn push_unique(vec: &mut Vec<String>, item: String) {
    if !vec.contains(&item) {
        vec.push(item);
    }
}

fn is_valid_ts_ident(key: &str) -> bool {
    let mut chars = key.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    if !(first.is_ascii_alphabetic() || first == '_' || first == '$') {
        return false;
    }
    chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$')
}

fn format_ts_prop_key(key: &str) -> String {
    if is_valid_ts_ident(key) {
        key.to_string()
    } else {
        let escaped = key.replace('\\', "\\\\").replace('"', "\\\"");
        format!("\"{escaped}\"")
    }
}

fn to_pascal_ident(raw: &str) -> String {
    let parts: Vec<&str> = raw
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|s| !s.is_empty())
        .collect();
    if parts.is_empty() {
        return "NestedItem".to_string();
    }
    let mut out = String::new();
    for part in parts {
        let mut chars = part.chars();
        if let Some(first) = chars.next() {
            out.push(first.to_ascii_uppercase());
            out.push_str(chars.as_str());
        }
    }
    if out.chars().next().is_some_and(|c| c.is_ascii_digit()) {
        out.insert(0, 'T');
    }
    out
}

fn transform_json_to_ts(input: &str) -> TransformResult {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return fail(TransformMode::Ts, "Input is empty; expected a JSON object or array.");
    }
    let Ok(value) = serde_json::from_str::<Value>(trimmed) else {
        return fail(TransformMode::Ts, "Input is not valid JSON.");
    };

    let mut builder = TsBuilder::new();
    let output = match value {
        Value::Object(map) => {
            builder.build_object_interface("Root", &[&map], 0);
            builder.interfaces.into_iter().rev().collect::<Vec<_>>().join("\n\n")
        }
        Value::Array(items) => {
            if items.is_empty() {
                "export type Root = unknown[];".to_string()
            } else {
                let refs: Vec<&Value> = items.iter().collect();
                let elem_type = builder.infer_union_type(&refs, "RootItem", 1);
                let arr = if elem_type.contains(" | ") {
                    format!("export type Root = ({elem_type})[];")
                } else {
                    format!("export type Root = {elem_type}[];")
                };
                if builder.interfaces.is_empty() {
                    arr
                } else {
                    let mut blocks = vec![arr];
                    blocks.extend(builder.interfaces.into_iter().rev());
                    blocks.join("\n\n")
                }
            }
        }
        _ => {
            return fail(
                TransformMode::Ts,
                "Root JSON must be an object or array to generate TypeScript interfaces.",
            );
        }
    };

    TransformResult {
        mode: TransformMode::Ts,
        output,
        applied: true,
        redacted: false,
        fallback_reason: None,
        warning: None,
    }
}

// ---------------------------------------------------------------------------
// ENV: JSON object or key=value / key: value lines -> safe escaped .env
// ---------------------------------------------------------------------------

fn sanitize_env_key(raw: &str) -> String {
    let mut out = String::new();
    let mut last_underscore = false;
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_uppercase());
            last_underscore = false;
        } else if !last_underscore && !out.is_empty() {
            out.push('_');
            last_underscore = true;
        }
    }
    let trimmed = out.trim_end_matches('_').to_string();
    if trimmed.is_empty() {
        "KEY".to_string()
    } else if trimmed.chars().next().is_some_and(|c| c.is_ascii_digit()) {
        format!("ENV_{trimmed}")
    } else {
        trimmed
    }
}

fn format_env_value(raw: &str) -> String {
    let needs_quotes = raw.is_empty()
        || raw.chars().any(|c| {
            c.is_whitespace() || matches!(c, '#' | '$' | '"' | '\'' | '\\' | ';' | '=')
        });
    if !needs_quotes {
        return raw.to_string();
    }
    let escaped = raw
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('\r', "")
        .replace('\n', "\\n")
        .replace('$', "\\$");
    format!("\"{escaped}\"")
}

fn flatten_json_env(prefix: &str, value: &Value, out: &mut Vec<(String, String)>) {
    match value {
        Value::Object(map) => {
            for (k, v) in map {
                let seg = sanitize_env_key(k);
                let next_key = if prefix.is_empty() {
                    seg
                } else {
                    format!("{prefix}_{seg}")
                };
                flatten_json_env(&next_key, v, out);
            }
        }
        Value::Array(items) => {
            let serialized = serde_json::to_string(items).unwrap_or_else(|_| "[]".to_string());
            out.push((prefix.to_string(), serialized));
        }
        Value::String(s) => out.push((prefix.to_string(), s.clone())),
        Value::Number(n) => out.push((prefix.to_string(), n.to_string())),
        Value::Bool(b) => out.push((prefix.to_string(), b.to_string())),
        Value::Null => out.push((prefix.to_string(), String::new())),
    }
}

fn parse_env_line_pair(line: &str) -> Option<(String, String)> {
    let trimmed = line.trim();
    if trimmed.is_empty() || trimmed.starts_with('#') {
        return None;
    }
    let trimmed = trimmed.strip_prefix("export ").unwrap_or(trimmed).trim();

    if let Some(eq_idx) = trimmed.find('=') {
        let key_part = trimmed[..eq_idx].trim();
        let val_part = trimmed[eq_idx + 1..].trim();
        if !key_part.is_empty()
            && !key_part.contains(' ')
            && !key_part.contains("://")
        {
            let unquoted = strip_matching_quotes(val_part);
            return Some((sanitize_env_key(key_part), unquoted.to_string()));
        }
    }

    if let Some(colon_idx) = trimmed.find(':') {
        // Avoid splitting URLs such as `https://example.com`.
        if trimmed[colon_idx..].starts_with("://") {
            return None;
        }
        let key_part = trimmed[..colon_idx].trim();
        let val_part = trimmed[colon_idx + 1..].trim();
        if !key_part.is_empty()
            && key_part
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
        {
            let unquoted = strip_matching_quotes(val_part);
            return Some((sanitize_env_key(key_part), unquoted.to_string()));
        }
    }
    None
}

fn strip_matching_quotes(s: &str) -> &str {
    if s.len() >= 2
        && ((s.starts_with('"') && s.ends_with('"')) || (s.starts_with('\'') && s.ends_with('\'')))
    {
        &s[1..s.len() - 1]
    } else {
        s
    }
}

fn transform_to_env(input: &str) -> TransformResult {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return fail(TransformMode::Env, "Input is empty; expected a JSON object or key/value pairs.");
    }

    let mut pairs: Vec<(String, String)> = Vec::new();
    if let Ok(value) = serde_json::from_str::<Value>(trimmed) {
        if let Value::Object(_) = value {
            flatten_json_env("", &value, &mut pairs);
        } else {
            return fail(TransformMode::Env, "ENV transform requires a JSON object or key/value lines.");
        }
    } else {
        for line in trimmed.lines() {
            if let Some(pair) = parse_env_line_pair(line) {
                pairs.push(pair);
            }
        }
    }

    if pairs.is_empty() {
        return fail(
            TransformMode::Env,
            "No JSON keys or key=value / key: value pairs detected.",
        );
    }

    let lines: Vec<String> = pairs
        .into_iter()
        .map(|(k, v)| format!("{k}={}", format_env_value(&v)))
        .collect();

    TransformResult {
        mode: TransformMode::Env,
        output: lines.join("\n"),
        applied: true,
        redacted: false,
        fallback_reason: None,
        warning: None,
    }
}

// ---------------------------------------------------------------------------
// 1-LINE: JSON minification or safe multiline collapse
// ---------------------------------------------------------------------------

fn transform_to_one_line(input: &str) -> TransformResult {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return fail(TransformMode::OneLine, "Input is empty.");
    }

    if (trimmed.starts_with('{') && trimmed.ends_with('}'))
        || (trimmed.starts_with('[') && trimmed.ends_with(']'))
    {
        if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
            if let Ok(minified) = serde_json::to_string(&val) {
                return TransformResult {
                    mode: TransformMode::OneLine,
                    output: minified,
                    applied: true,
                    redacted: false,
                    fallback_reason: None,
                    warning: None,
                };
            }
        }
    }

    let has_line_comment = trimmed
        .lines()
        .any(|line| line.trim_start().starts_with("//"));

    let mut joined = String::with_capacity(trimmed.len());
    for raw_line in trimmed.lines() {
        let mut line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        if let Some(stripped) = line.strip_suffix('\\') {
            line = stripped.trim_end();
        }
        if !joined.is_empty() {
            joined.push(' ');
        }
        let mut prev_ws = false;
        for ch in line.chars() {
            if ch.is_whitespace() {
                if !prev_ws {
                    joined.push(' ');
                    prev_ws = true;
                }
            } else {
                joined.push(ch);
                prev_ws = false;
            }
        }
    }

    TransformResult {
        mode: TransformMode::OneLine,
        output: joined,
        applied: true,
        redacted: false,
        fallback_reason: None,
        warning: if has_line_comment {
            Some("Contains `//` comments; collapsing may comment out following code.".to_string())
        } else {
            None
        },
    }
}

// ---------------------------------------------------------------------------
// CASE: Token-wise snake_case <-> camelCase conversion
// ---------------------------------------------------------------------------

fn snake_to_camel(token: &str) -> String {
    let mut out = String::with_capacity(token.len());
    let mut capitalize_next = false;
    let mut seen_alnum = false;

    for ch in token.chars() {
        if ch == '_' {
            if seen_alnum {
                capitalize_next = true;
            } else {
                out.push('_');
            }
            continue;
        }
        seen_alnum = true;
        if capitalize_next {
            out.push(ch.to_ascii_uppercase());
            capitalize_next = false;
        } else {
            out.push(ch.to_ascii_lowercase());
        }
    }
    out
}

fn camel_to_snake(token: &str) -> String {
    let chars: Vec<char> = token.chars().collect();
    let mut out = String::with_capacity(token.len() + 4);

    for i in 0..chars.len() {
        let ch = chars[i];
        if ch.is_ascii_uppercase() {
            if i > 0 {
                let prev = chars[i - 1];
                let next_is_lower = chars.get(i + 1).is_some_and(|c| c.is_ascii_lowercase());
                if prev.is_ascii_lowercase()
                    || prev.is_ascii_digit()
                    || (prev.is_ascii_uppercase() && next_is_lower)
                {
                    out.push('_');
                }
            }
            out.push(ch.to_ascii_lowercase());
        } else if ch.is_ascii_digit() && i > 0 && chars[i - 1].is_ascii_lowercase() {
            out.push('_');
            out.push(ch);
        } else {
            out.push(ch);
        }
    }
    out
}

fn convert_token_case(token: &str) -> (String, bool) {
    // Only convert tokens that mix letters with underscore or internal uppercase transitions.
    if token.contains('_') && token.chars().any(|c| c.is_ascii_alphabetic()) {
        // Leave pure SCREAMING_SNAKE_CASE constants untouched if all alpha chars are uppercase and len > 2
        let alpha_all_upper = token
            .chars()
            .filter(|c| c.is_ascii_alphabetic())
            .all(|c| c.is_ascii_uppercase());
        if alpha_all_upper && token.len() > 2 {
            let lowered = snake_to_camel(token);
            return (lowered, true);
        }
        let converted = snake_to_camel(token);
        let changed = converted != token;
        return (converted, changed);
    }

    let has_upper = token.chars().any(|c| c.is_ascii_uppercase());
    let has_lower = token.chars().any(|c| c.is_ascii_lowercase());
    if has_upper && has_lower {
        let converted = camel_to_snake(token);
        let changed = converted != token;
        return (converted, changed);
    }

    (token.to_string(), false)
}

fn transform_case_tokens(input: &str) -> TransformResult {
    if input.trim().is_empty() {
        return fail(TransformMode::Case, "Input is empty.");
    }

    let mut out = String::with_capacity(input.len());
    let chars: Vec<char> = input.chars().collect();
    let mut i = 0usize;
    let mut changed_any = false;
    let mut in_quote: Option<char> = None;

    while i < chars.len() {
        let ch = chars[i];

        if let Some(q) = in_quote {
            out.push(ch);
            if ch == '\\' && i + 1 < chars.len() {
                i += 1;
                out.push(chars[i]);
            } else if ch == q {
                in_quote = None;
            }
            i += 1;
            continue;
        }

        if matches!(ch, '"' | '\'' | '`') {
            in_quote = Some(ch);
            out.push(ch);
            i += 1;
            continue;
        }

        // Preserve URLs intact.
        let rest: String = chars[i..chars.len().min(i + 8)].iter().collect();
        if rest.starts_with("http://") || rest.starts_with("https://") {
            while i < chars.len() && !chars[i].is_whitespace() && !matches!(chars[i], ',' | ';' | ')' | ']') {
                out.push(chars[i]);
                i += 1;
            }
            continue;
        }

        if ch.is_ascii_alphanumeric() || ch == '_' {
            let start = i;
            while i < chars.len() && (chars[i].is_ascii_alphanumeric() || chars[i] == '_') {
                i += 1;
            }
            let token: String = chars[start..i].iter().collect();
            let (converted, changed) = convert_token_case(&token);
            if changed {
                changed_any = true;
            }
            out.push_str(&converted);
        } else {
            out.push(ch);
            i += 1;
        }
    }

    TransformResult {
        mode: TransformMode::Case,
        output: out,
        applied: changed_any,
        redacted: false,
        fallback_reason: if changed_any {
            None
        } else {
            Some("No snake_case or camelCase identifier tokens found.".to_string())
        },
        warning: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn raw_returns_exact_input() {
        let res = apply_transform("hello\n  world", TransformMode::Raw);
        assert!(res.applied);
        assert_eq!(res.output, "hello\n  world");
    }

    #[test]
    fn ts_generates_interface_for_nested_json_object() {
        let input = r#"{"user_id": 42, "content-type": "json", "meta": {"active": true}, "tags": []}"#;
        let res = apply_transform(input, TransformMode::Ts);
        assert!(res.applied);
        assert!(res.output.contains("export interface Root"));
        assert!(res.output.contains("user_id: number;"));
        assert!(res.output.contains("\"content-type\": string;"));
        assert!(res.output.contains("meta: Meta;"));
        assert!(res.output.contains("tags: unknown[];"));
        assert!(res.output.contains("export interface Meta"));
    }

    #[test]
    fn ts_merges_heterogeneous_array_and_marks_optional_fields() {
        let input = r#"[{"id": 1, "name": "a"}, {"id": 2, "email": "b@c.com"}]"#;
        let res = apply_transform(input, TransformMode::Ts);
        assert!(res.applied);
        assert!(res.output.contains("export type Root = RootItem[];"));
        assert!(res.output.contains("id: number;"));
        assert!(res.output.contains("name?: string;"));
        assert!(res.output.contains("email?: string;"));
    }

    #[test]
    fn ts_handles_empty_array_and_rejects_primitives_and_invalid_json() {
        let empty = apply_transform("[]", TransformMode::Ts);
        assert!(empty.applied);
        assert_eq!(empty.output, "export type Root = unknown[];");

        let prim = apply_transform("42", TransformMode::Ts);
        assert!(!prim.applied);
        assert!(prim.fallback_reason.is_some());

        let bad = apply_transform("not json", TransformMode::Ts);
        assert!(!bad.applied);
    }

    #[test]
    fn env_flattens_nested_json_and_escapes_injection_chars() {
        let input = r#"{"db": {"host": "localhost", "note": "line1\nINJECT=true"}, "cost": "$10 #promo"}"#;
        let res = apply_transform(input, TransformMode::Env);
        assert!(res.applied);
        assert!(res.output.contains("DB_HOST=localhost"));
        assert!(res.output.contains(r#"DB_NOTE="line1\nINJECT=true""#));
        assert!(res.output.contains(r#"COST="\$10 #promo""#));
    }

    #[test]
    fn env_parses_pairs_and_skips_bare_urls() {
        let input = "service-name: billing\nport: 8080\nhttps://example.com/health";
        let res = apply_transform(input, TransformMode::Env);
        assert!(res.applied);
        assert_eq!(res.output, "SERVICE_NAME=billing\nPORT=8080");
    }

    #[test]
    fn one_line_minifies_json_and_joins_shell_continuations() {
        let json = "{\n  \"a\": 1,\n  \"b\": [2, 3]\n}";
        let res = apply_transform(json, TransformMode::OneLine);
        assert!(res.applied);
        assert_eq!(res.output, r#"{"a":1,"b":[2,3]}"#);

        let shell = "curl -X POST \\\n  https://api.example.com \\\n  -d '{}'";
        let res2 = apply_transform(shell, TransformMode::OneLine);
        assert!(res2.applied);
        assert_eq!(res2.output, "curl -X POST https://api.example.com -d '{}'");
    }

    #[test]
    fn one_line_warns_on_double_slash_comments() {
        let res = apply_transform("// header comment\nconst x = 1;", TransformMode::OneLine);
        assert!(res.applied);
        assert!(res.warning.is_some());
    }

    #[test]
    fn case_converts_snake_and_camel_with_acronyms_and_digits() {
        let snake = apply_transform("SELECT user_id, api_v2_url FROM user_profiles;", TransformMode::Case);
        assert!(snake.applied);
        assert_eq!(snake.output, "SELECT userId, apiV2Url FROM userProfiles;");

        let camel = apply_transform(
            "const url = parseHTMLString(getUserID(), apiV2Url, \"keep_quoted_val\");",
            TransformMode::Case,
        );
        assert!(camel.applied);
        assert_eq!(
            camel.output,
            "const url = parse_html_string(get_user_id(), api_v2_url, \"keep_quoted_val\");"
        );
    }

    #[test]
    fn case_preserves_urls_and_reports_when_no_tokens_change() {
        let res = apply_transform("https://example.com/my_path/getUserID", TransformMode::Case);
        assert!(!res.applied);
        assert_eq!(res.output, "https://example.com/my_path/getUserID");
    }
}
