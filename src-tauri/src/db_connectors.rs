use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tokio::net::TcpStream;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DbConnectionProfile {
    pub id: String,
    pub name: String,
    /// One of: "sqlite-bundled", "sqlite-file", "postgres", "mysql", "mongodb", "redis", "rest"
    pub kind: String,
    /// Connection URI, file path, or REST base URL (raw secret stored locally only, masked when sent to UI)
    pub target: String,
    #[serde(default)]
    pub has_secret: bool,
    #[serde(default)]
    pub read_only: bool,
    #[serde(default)]
    pub active: bool,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub last_status: Option<String>,
    #[serde(default)]
    pub last_latency_ms: Option<u64>,
    #[serde(default)]
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DbConnectionInput {
    pub id: Option<String>,
    pub name: String,
    pub kind: String,
    pub target: String,
    #[serde(default)]
    pub secret: Option<String>,
    #[serde(default)]
    pub read_only: bool,
    #[serde(default)]
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredDbConnection {
    profile: DbConnectionProfile,
    secret: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DbTableInfo {
    pub name: String,
    pub row_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DbTestResult {
    pub ok: bool,
    pub kind: String,
    pub verification_level: String,
    pub latency_ms: u64,
    pub message: String,
    pub tables: Vec<DbTableInfo>,
    pub detail: Option<Value>,
}

fn store_path(app_dir: &Path) -> PathBuf {
    app_dir.join("db_connections.json")
}

fn load_stored(app_dir: &Path) -> Vec<StoredDbConnection> {
    let path = store_path(app_dir);
    let raw = match fs::read_to_string(path) {
        Ok(s) => s,
        Err(_) => return Vec::new(),
    };
    serde_json::from_str::<Vec<StoredDbConnection>>(&raw).unwrap_or_default()
}

fn save_stored(app_dir: &Path, items: &[StoredDbConnection]) -> Result<(), String> {
    fs::create_dir_all(app_dir).map_err(|e| e.to_string())?;
    let data = serde_json::to_string_pretty(items).map_err(|e| e.to_string())?;
    fs::write(store_path(app_dir), data).map_err(|e| e.to_string())
}

pub fn mask_connection_target(target: &str) -> String {
    if let Some(scheme_pos) = target.find("://") {
        let rest = &target[scheme_pos + 3..];
        if let Some(at_pos) = rest.find('@') {
            let creds = &rest[..at_pos];
            if let Some(colon_pos) = creds.find(':') {
                let user = &creds[..colon_pos];
                return format!(
                    "{}://{}:****@{}",
                    &target[..scheme_pos],
                    user,
                    &rest[at_pos + 1..]
                );
            }
        }
    }
    target.to_string()
}

fn sanitize_profile(mut p: DbConnectionProfile) -> DbConnectionProfile {
    p.target = mask_connection_target(&p.target);
    p
}

pub fn list_connections(app_dir: &Path, bundled_db_path: &Path) -> Vec<DbConnectionProfile> {
    let stored = load_stored(app_dir);
    let has_active_external = stored.iter().any(|s| s.profile.active);

    let mut out = vec![DbConnectionProfile {
        id: "bundled-sqlite".to_string(),
        name: "Bundled Local SQLite".to_string(),
        kind: "sqlite-bundled".to_string(),
        target: bundled_db_path.to_string_lossy().to_string(),
        has_secret: false,
        read_only: false,
        active: !has_active_external,
        notes: Some("Default local sandbox & harness database".to_string()),
        last_status: Some("ready".to_string()),
        last_latency_ms: Some(0),
        updated_at: chrono::Utc::now().to_rfc3339(),
    }];

    for item in stored {
        out.push(sanitize_profile(item.profile));
    }
    out
}

pub fn save_connection(
    app_dir: &Path,
    input: DbConnectionInput,
) -> Result<DbConnectionProfile, String> {
    if input.name.trim().is_empty() {
        return Err("Connection name is required".to_string());
    }
    if input.target.trim().is_empty() {
        return Err("Connection path, URI, or URL is required".to_string());
    }

    let mut stored = load_stored(app_dir);
    let now = chrono::Utc::now().to_rfc3339();
    let id = input
        .id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("db_{}", uuid::Uuid::new_v4().simple()));

    let existing_idx = stored.iter().position(|s| s.profile.id == id);
    let preserved_secret = existing_idx.and_then(|idx| stored[idx].secret.clone());
    let final_secret = match input.secret {
        Some(s) if !s.trim().is_empty() => Some(s),
        _ => preserved_secret,
    };

    let has_secret = final_secret.is_some()
        || (input.target.contains("://")
            && input.target.contains('@')
            && input.target.contains(':'));

    let profile = DbConnectionProfile {
        id: id.clone(),
        name: input.name.trim().to_string(),
        kind: input.kind.trim().to_lowercase(),
        target: input.target.trim().to_string(),
        has_secret,
        read_only: input.read_only,
        active: existing_idx
            .map(|i| stored[i].profile.active)
            .unwrap_or(false),
        notes: input
            .notes
            .map(|n| n.trim().to_string())
            .filter(|n| !n.is_empty()),
        last_status: existing_idx.and_then(|i| stored[i].profile.last_status.clone()),
        last_latency_ms: existing_idx.and_then(|i| stored[i].profile.last_latency_ms),
        updated_at: now,
    };

    let entry = StoredDbConnection {
        profile: profile.clone(),
        secret: final_secret,
    };

    if let Some(idx) = existing_idx {
        stored[idx] = entry;
    } else {
        stored.push(entry);
    }

    save_stored(app_dir, &stored)?;
    Ok(sanitize_profile(profile))
}

pub fn delete_connection(app_dir: &Path, id: &str) -> Result<(), String> {
    if id == "bundled-sqlite" {
        return Err("Bundled Local SQLite cannot be deleted".to_string());
    }
    let mut stored = load_stored(app_dir);
    stored.retain(|s| s.profile.id != id);
    save_stored(app_dir, &stored)
}

pub fn set_active_connection(app_dir: &Path, id: &str) -> Result<(), String> {
    let mut stored = load_stored(app_dir);
    for item in &mut stored {
        item.profile.active = id != "bundled-sqlite" && item.profile.id == id;
    }
    save_stored(app_dir, &stored)
}

pub fn parse_host_port(uri: &str, default_port: u16) -> Result<(String, u16), String> {
    let without_scheme = uri.find("://").map(|i| &uri[i + 3..]).unwrap_or(uri);
    let authority_and_path = without_scheme.rsplit('@').next().unwrap_or(without_scheme);
    let authority = authority_and_path
        .split(['/', '?', '#'])
        .next()
        .unwrap_or("")
        .trim();

    if authority.is_empty() {
        return Err("Could not parse host from connection URI".to_string());
    }

    // Handle multiple comma-separated hosts (take first)
    let first_host = authority.split(',').next().unwrap_or(authority).trim();

    if let Some(bracket_end) = first_host.find(']') {
        let host = first_host[1..bracket_end].to_string();
        let port = first_host[bracket_end + 1..]
            .strip_prefix(':')
            .and_then(|p| p.parse::<u16>().ok())
            .unwrap_or(default_port);
        return Ok((host, port));
    }

    if let Some((host, port_str)) = first_host.rsplit_once(':') {
        let port = port_str
            .parse::<u16>()
            .map_err(|_| format!("Invalid port: {}", port_str))?;
        Ok((host.to_string(), port))
    } else {
        Ok((first_host.to_string(), default_port))
    }
}

fn default_port_for_kind(kind: &str) -> u16 {
    match kind {
        "postgres" => 5432,
        "mysql" => 3306,
        "mongodb" => 27017,
        "redis" => 6379,
        _ => 5432,
    }
}

fn test_sqlite_file(path_str: &str, kind: &str) -> DbTestResult {
    let started = Instant::now();
    let path = Path::new(path_str);
    if !path.exists() {
        return DbTestResult {
            ok: false,
            kind: kind.to_string(),
            verification_level: "sqlite-direct".to_string(),
            latency_ms: started.elapsed().as_millis() as u64,
            message: format!("SQLite file not found: {}", path_str),
            tables: Vec::new(),
            detail: None,
        };
    }

    let conn = match Connection::open(path) {
        Ok(c) => c,
        Err(e) => {
            return DbTestResult {
                ok: false,
                kind: kind.to_string(),
                verification_level: "sqlite-direct".to_string(),
                latency_ms: started.elapsed().as_millis() as u64,
                message: format!("Failed to open SQLite file: {}", e),
                tables: Vec::new(),
                detail: None,
            };
        }
    };

    let mut stmt = match conn.prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    ) {
        Ok(s) => s,
        Err(e) => {
            return DbTestResult {
                ok: false,
                kind: kind.to_string(),
                verification_level: "sqlite-direct".to_string(),
                latency_ms: started.elapsed().as_millis() as u64,
                message: format!("Failed to query sqlite_master: {}", e),
                tables: Vec::new(),
                detail: None,
            };
        }
    };

    let table_names: Vec<String> = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .ok()
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .collect();

    let mut tables = Vec::new();
    for name in table_names {
        let escaped = name.replace('"', "\"\"");
        let count: i64 = conn
            .query_row(&format!("SELECT COUNT(*) FROM \"{}\"", escaped), [], |r| {
                r.get(0)
            })
            .unwrap_or(0);
        tables.push(DbTableInfo {
            name,
            row_count: count,
        });
    }

    let latency_ms = started.elapsed().as_millis() as u64;
    DbTestResult {
        ok: true,
        kind: kind.to_string(),
        verification_level: "sqlite-direct".to_string(),
        latency_ms,
        message: format!(
            "SQLite connected · {} table(s) discovered in {}ms",
            tables.len(),
            latency_ms
        ),
        tables,
        detail: Some(json!({ "path": path_str })),
    }
}

async fn test_rest_endpoint(url: &str, bearer: Option<&str>) -> DbTestResult {
    let started = Instant::now();
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return DbTestResult {
            ok: false,
            kind: "rest".to_string(),
            verification_level: "http-get".to_string(),
            latency_ms: 0,
            message: "REST URL must start with http:// or https://".to_string(),
            tables: Vec::new(),
            detail: None,
        };
    }

    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return DbTestResult {
                ok: false,
                kind: "rest".to_string(),
                verification_level: "http-get".to_string(),
                latency_ms: started.elapsed().as_millis() as u64,
                message: e.to_string(),
                tables: Vec::new(),
                detail: None,
            };
        }
    };

    let mut req = client.get(url);
    if let Some(tok) = bearer {
        if !tok.trim().is_empty() {
            req = req.bearer_auth(tok.trim());
        }
    }

    match req.send().await {
        Ok(resp) => {
            let status = resp.status().as_u16();
            let body = resp.text().await.unwrap_or_default();
            let preview: String = body.chars().take(280).collect();
            let ok = (200..300).contains(&status);
            let latency_ms = started.elapsed().as_millis() as u64;
            DbTestResult {
                ok,
                kind: "rest".to_string(),
                verification_level: "http-get".to_string(),
                latency_ms,
                message: format!("HTTP {} · {}ms", status, latency_ms),
                tables: Vec::new(),
                detail: Some(json!({ "status": status, "preview": preview })),
            }
        }
        Err(e) => {
            let latency_ms = started.elapsed().as_millis() as u64;
            DbTestResult {
                ok: false,
                kind: "rest".to_string(),
                verification_level: "http-get".to_string(),
                latency_ms,
                message: format!("Request failed: {}", e),
                tables: Vec::new(),
                detail: None,
            }
        }
    }
}

async fn test_tcp_database(kind: &str, uri: &str) -> DbTestResult {
    let started = Instant::now();
    let default_port = default_port_for_kind(kind);
    let (host, port) = match parse_host_port(uri, default_port) {
        Ok(pair) => pair,
        Err(e) => {
            return DbTestResult {
                ok: false,
                kind: kind.to_string(),
                verification_level: "tcp-probe".to_string(),
                latency_ms: started.elapsed().as_millis() as u64,
                message: e,
                tables: Vec::new(),
                detail: None,
            };
        }
    };

    let addr = format!("{}:{}", host, port);
    match tokio::time::timeout(Duration::from_secs(4), TcpStream::connect(&addr)).await {
        Ok(Ok(_stream)) => {
            let latency_ms = started.elapsed().as_millis() as u64;
            DbTestResult {
                ok: true,
                kind: kind.to_string(),
                verification_level: "tcp-probe".to_string(),
                latency_ms,
                message: format!(
                    "TCP reachable at {} ({}ms). Note: native SQL wire execution is not bundled in desktop mode — use REST/PostgREST or server proxy for live queries.",
                    addr, latency_ms
                ),
                tables: Vec::new(),
                detail: Some(json!({ "host": host, "port": port })),
            }
        }
        Ok(Err(e)) => {
            let latency_ms = started.elapsed().as_millis() as u64;
            DbTestResult {
                ok: false,
                kind: kind.to_string(),
                verification_level: "tcp-probe".to_string(),
                latency_ms,
                message: format!("TCP connection refused/failed at {}: {}", addr, e),
                tables: Vec::new(),
                detail: Some(json!({ "host": host, "port": port })),
            }
        }
        Err(_) => {
            let latency_ms = started.elapsed().as_millis() as u64;
            DbTestResult {
                ok: false,
                kind: kind.to_string(),
                verification_level: "tcp-probe".to_string(),
                latency_ms,
                message: format!("Timed out after 4s connecting to {}", addr),
                tables: Vec::new(),
                detail: Some(json!({ "host": host, "port": port })),
            }
        }
    }
}

pub async fn test_connection_by_id(
    app_dir: &Path,
    bundled_db_path: &Path,
    id: &str,
) -> DbTestResult {
    if id == "bundled-sqlite" {
        return test_sqlite_file(&bundled_db_path.to_string_lossy(), "sqlite-bundled");
    }

    let mut stored = load_stored(app_dir);
    let idx = match stored.iter().position(|s| s.profile.id == id) {
        Some(i) => i,
        None => {
            return DbTestResult {
                ok: false,
                kind: "unknown".to_string(),
                verification_level: "none".to_string(),
                latency_ms: 0,
                message: format!("Connection profile not found: {}", id),
                tables: Vec::new(),
                detail: None,
            };
        }
    };

    let kind = stored[idx].profile.kind.clone();
    let target = stored[idx].profile.target.clone();
    let secret = stored[idx].secret.clone();

    let result = match kind.as_str() {
        "sqlite-file" | "sqlite-bundled" => test_sqlite_file(&target, &kind),
        "rest" => test_rest_endpoint(&target, secret.as_deref()).await,
        "postgres" | "mysql" | "mongodb" | "redis" => test_tcp_database(&kind, &target).await,
        _ => DbTestResult {
            ok: false,
            kind,
            verification_level: "none".to_string(),
            latency_ms: 0,
            message: "Unsupported database kind".to_string(),
            tables: Vec::new(),
            detail: None,
        },
    };

    stored[idx].profile.last_status = Some(if result.ok {
        "connected".to_string()
    } else {
        "error".to_string()
    });
    stored[idx].profile.last_latency_ms = Some(result.latency_ms);
    stored[idx].profile.updated_at = chrono::Utc::now().to_rfc3339();
    let _ = save_stored(app_dir, &stored);

    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_credentials_in_connection_uris() {
        let raw = "postgres://admin:supersecret@db.acme.io:5432/prod";
        assert_eq!(
            mask_connection_target(raw),
            "postgres://admin:****@db.acme.io:5432/prod"
        );
    }

    #[test]
    fn parses_host_and_port_with_default() {
        assert_eq!(
            parse_host_port("postgres://u:p@db.example.com:6543/app", 5432).unwrap(),
            ("db.example.com".to_string(), 6543)
        );
        assert_eq!(
            parse_host_port("mysql://root@127.0.0.1/ops", 3306).unwrap(),
            ("127.0.0.1".to_string(), 3306)
        );
    }

    #[test]
    fn tests_real_temp_sqlite_file_and_discovers_tables() {
        let dir = tempfile::tempdir().unwrap();
        let db_path = dir.path().join("sample.sqlite");
        let conn = Connection::open(&db_path).unwrap();
        conn.execute(
            "CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT)",
            [],
        )
        .unwrap();
        conn.execute("INSERT INTO customers (name) VALUES ('Acme Corp')", [])
            .unwrap();
        drop(conn);

        let res = test_sqlite_file(&db_path.to_string_lossy(), "sqlite-file");
        assert!(res.ok);
        assert_eq!(res.tables.len(), 1);
        assert_eq!(res.tables[0].name, "customers");
        assert_eq!(res.tables[0].row_count, 1);
    }
}
