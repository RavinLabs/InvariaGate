use crate::models::AppError;
use portable_pty::{native_pty_system, CommandBuilder, PtySize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

pub struct PtySession {
    pub writer: Box<dyn Write + Send>,
    pub master: Box<dyn portable_pty::MasterPty + Send>,
}

#[derive(Default)]
pub struct TerminalManager {
    pub sessions: Arc<Mutex<HashMap<String, PtySession>>>,
}

impl TerminalManager {
    pub fn spawn(&self, app: AppHandle, cols: u16, rows: u16) -> Result<String, AppError> {
        let pty_system = native_pty_system();
        let pair = pty_system
            .openpty(PtySize {
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| AppError::new("PTY_ERROR", e.to_string()))?;

        let shell = if cfg!(target_os = "windows") {
            "powershell.exe"
        } else {
            "bash"
        };
        let cmd = CommandBuilder::new(shell);
        let _child = pair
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
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| AppError::new("PTY_ERROR", e.to_string()))?;
        Ok(())
    }
}
