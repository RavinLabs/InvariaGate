use crate::models::AppError;
use portable_pty::{native_pty_system, Child, CommandBuilder, PtySize};
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize)]
pub struct ShellInfo {
    pub id: String,
    pub label: String,
    pub path: String,
    pub os: String,
    pub is_default: bool,
}

pub struct PtySession {
    pub writer: Box<dyn Write + Send>,
    pub master: Box<dyn portable_pty::MasterPty + Send>,
    pub child: Box<dyn Child + Send + Sync>,
    pub shell: String,
}

#[derive(Default)]
pub struct TerminalManager {
    pub sessions: Arc<Mutex<HashMap<String, PtySession>>>,
}

fn find_exe(cmd: &str) -> Option<String> {
    if Path::new(cmd).is_absolute() {
        return Path::new(cmd).exists().then(|| cmd.to_string());
    }
    #[cfg(target_os = "windows")]
    let out = std::process::Command::new("where.exe")
        .arg(cmd)
        .output()
        .ok()?;
    #[cfg(not(target_os = "windows"))]
    let out = std::process::Command::new("which")
        .arg(cmd)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    String::from_utf8_lossy(&out.stdout)
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .map(|s| s.to_string())
}

/// Detects all real system shells available on the current OS (Windows, macOS, Linux).
pub fn detect_shells() -> Vec<ShellInfo> {
    let os = std::env::consts::OS.to_string();
    let mut shells = Vec::new();

    #[cfg(target_os = "windows")]
    {
        let candidates = [
            ("powershell", "PowerShell", "powershell.exe", true),
            ("pwsh", "PowerShell 7", "pwsh.exe", false),
            ("cmd", "Command Prompt", "cmd.exe", false),
            (
                "git-bash",
                "Git Bash",
                r"C:\Program Files\Git\bin\bash.exe",
                false,
            ),
        ];
        for (id, label, exe, is_default) in candidates {
            if let Some(path) = find_exe(exe) {
                shells.push(ShellInfo {
                    id: id.to_string(),
                    label: label.to_string(),
                    path,
                    os: os.clone(),
                    is_default,
                });
            }
        }
        if shells.is_empty() {
            shells.push(ShellInfo {
                id: "cmd".to_string(),
                label: "Command Prompt".to_string(),
                path: "cmd.exe".to_string(),
                os,
                is_default: true,
            });
        }
    }

    #[cfg(target_os = "macos")]
    {
        let candidates = [
            ("zsh", "Zsh (macOS)", "/bin/zsh", true),
            ("bash", "Bash", "/bin/bash", false),
            ("sh", "POSIX sh", "/bin/sh", false),
            ("fish", "Fish", "fish", false),
        ];
        for (id, label, exe, is_default) in candidates {
            if let Some(path) = find_exe(exe) {
                shells.push(ShellInfo {
                    id: id.to_string(),
                    label: label.to_string(),
                    path,
                    os: os.clone(),
                    is_default,
                });
            }
        }
    }

    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        let candidates = [
            ("bash", "Bash", "/bin/bash", true),
            ("zsh", "Zsh", "/bin/zsh", false),
            ("fish", "Fish", "fish", false),
            ("sh", "POSIX sh", "/bin/sh", false),
        ];
        for (id, label, exe, is_default) in candidates {
            if let Some(path) = find_exe(exe) {
                shells.push(ShellInfo {
                    id: id.to_string(),
                    label: label.to_string(),
                    path,
                    os: os.clone(),
                    is_default,
                });
            }
        }
    }

    if !shells.is_empty() && !shells.iter().any(|s| s.is_default) {
        shells[0].is_default = true;
    }

    shells
}

fn resolve_shell_path(requested: Option<&str>) -> String {
    let available = detect_shells();
    if let Some(req) = requested.map(str::trim).filter(|s| !s.is_empty()) {
        if let Some(found) = available
            .iter()
            .find(|s| s.id.eq_ignore_ascii_case(req) || s.path.eq_ignore_ascii_case(req))
        {
            return found.path.clone();
        }
    }
    available
        .iter()
        .find(|s| s.is_default)
        .or_else(|| available.first())
        .map(|s| s.path.clone())
        .unwrap_or_else(|| {
            if cfg!(target_os = "windows") {
                "powershell.exe".to_string()
            } else {
                "/bin/sh".to_string()
            }
        })
}

impl TerminalManager {
    pub fn spawn(
        &self,
        app: AppHandle,
        cols: u16,
        rows: u16,
        shell: Option<String>,
    ) -> Result<String, AppError> {
        let pty_system = native_pty_system();
        let pair = pty_system
            .openpty(PtySize {
                rows: rows.max(4),
                cols: cols.max(20),
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| AppError::new("PTY_ERROR", e.to_string()))?;

        let shell_path = resolve_shell_path(shell.as_deref());
        let cmd = CommandBuilder::new(&shell_path);
        let child = pair
            .slave
            .spawn_command(cmd)
            .map_err(|e| AppError::new("PTY_ERROR", e.to_string()))?;

        let mut reader = pair
            .master
            .try_clone_reader()
            .map_err(|e| AppError::new("PTY_ERROR", e.to_string()))?;
        let writer = pair
            .master
            .take_writer()
            .map_err(|e| AppError::new("PTY_ERROR", e.to_string()))?;

        let session_id = format!("pty_{}", &Uuid::new_v4().to_string()[..8]);
        let sid_clone = session_id.clone();

        std::thread::spawn(move || {
            let mut buf = [0u8; 4096];
            loop {
                match reader.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        let data = String::from_utf8_lossy(&buf[..n]).to_string();
                        let _ = app.emit(
                            "pty://output",
                            serde_json::json!({ "session_id": sid_clone, "data": data }),
                        );
                    }
                    Err(_) => break,
                }
            }
        });

        self.sessions.lock().unwrap().insert(
            session_id.clone(),
            PtySession {
                writer,
                master: pair.master,
                child,
                shell: shell_path,
            },
        );

        Ok(session_id)
    }

    pub fn write(&self, session_id: &str, data: &str) -> Result<(), AppError> {
        let mut map = self.sessions.lock().unwrap();
        let sess = map
            .get_mut(session_id)
            .ok_or_else(|| AppError::new("NOT_FOUND", "PTY session not found"))?;
        sess.writer.write_all(data.as_bytes())?;
        sess.writer.flush()?;
        Ok(())
    }

    pub fn resize(&self, session_id: &str, cols: u16, rows: u16) -> Result<(), AppError> {
        let map = self.sessions.lock().unwrap();
        let sess = map
            .get(session_id)
            .ok_or_else(|| AppError::new("NOT_FOUND", "PTY session not found"))?;
        sess.master
            .resize(PtySize {
                rows: rows.max(4),
                cols: cols.max(20),
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| AppError::new("PTY_ERROR", e.to_string()))?;
        Ok(())
    }

    pub fn kill(&self, session_id: &str) -> Result<(), AppError> {
        let mut map = self.sessions.lock().unwrap();
        if let Some(mut sess) = map.remove(session_id) {
            let _ = sess.child.kill();
        }
        Ok(())
    }
}
