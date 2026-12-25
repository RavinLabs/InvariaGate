use regex::Regex;
use serde_json::Value;
use std::sync::OnceLock;

const SENSITIVE_KEYS: &[&str] = &[
    "authorization",
    "x-api-key",
    "api_key",
    "apikey",
    "fi-api-key",
    "fi_api_key",
    "fi-secret-key",
    "fi_secret_key",
    "nvidia_api_key",
    "openai_api_key",
    "secret",
    "password",
    "token",
    "bearer",
];

pub fn redact_text(input: &str) -> String {
    static BEARER_RE: OnceLock<Regex> = OnceLock::new();
    static KEYVAL_RE: OnceLock<Regex> = OnceLock::new();
    static NVAPI_RE: OnceLock<Regex> = OnceLock::new();
    static SK_RE: OnceLock<Regex> = OnceLock::new();

    let bearer = BEARER_RE.get_or_init(|| Regex::new(r"(?i)Bearer\s+[A-Za-z0-9._\-]+").unwrap());
    let keyval = KEYVAL_RE.get_or_init(|| {
        Regex::new(r"(?i)(fi_api_key|fi_secret_key|nvidia_api_key|openai_api_key|api_key|password|secret)\s*[:=]\s*[^\s,;\}]+").unwrap()
    });
    let nvapi = NVAPI_RE.get_or_init(|| Regex::new(r"nvapi-[A-Za-z0-9_\-]+").unwrap());
    let sk = SK_RE.get_or_init(|| Regex::new(r"sk-[A-Za-z0-9_\-]{12,}").unwrap());

    let s = bearer.replace_all(input, "Bearer [REDACTED]");
    let s = keyval.replace_all(&s, "$1=[REDACTED]");
    let s = nvapi.replace_all(&s, "[REDACTED]");
    let s = sk.replace_all(&s, "[REDACTED]");
    s.into_owned()
}

pub fn redact_json(val: &Value) -> Value {
    match val {
        Value::Object(map) => {
            let mut out = serde_json::Map::new();
            for (k, v) in map {
                let lower = k.to_lowercase();
                if SENSITIVE_KEYS.iter().any(|sk| lower.contains(sk)) {
                    out.insert(k.clone(), Value::String("[REDACTED]".to_string()));
                } else {
                    out.insert(k.clone(), redact_json(v));
                }
            }
            Value::Object(out)
        }
        Value::Array(arr) => Value::Array(arr.iter().map(redact_json).collect()),
        Value::String(s) => Value::String(redact_text(s)),
        _ => val.clone(),
    }
}
