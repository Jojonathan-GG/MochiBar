use std::collections::HashMap;
use std::path::Path;
use std::time::Duration;

use chrono::{DateTime, NaiveDate, NaiveTime, Utc};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, AppResult};

pub const NOTES_CHANGED_EVENT: &str = "mochibar://notes-changed";
pub const SETTINGS_CHANGED_EVENT: &str = "mochibar://settings-changed";
pub const KEYS_CHANGED_EVENT: &str = "mochibar://keys-changed";

pub const AI_PROVIDERS: &[&str] = &[
    "ollama",
    "openai",
    "gemini",
    "anthropic",
    "openrouter",
    "custom",
];

/// Default values for every supported key in the `settings` table.
/// API keys are intentionally absent: they live ONLY in the OS keyring.
pub const SETTING_DEFAULTS: &[(&str, &str)] = &[
    ("ai_provider", "ollama"),
    (
        "api_endpoint",
        "http://localhost:11434/v1/chat/completions",
    ),
    ("model_name", "llama3.2"),
    ("boot_reminder_days", "1"),
    ("pre_deadline_hours", "5"),
    ("show_pill_on_boot", "true"),
    ("mascot_position", "left"),
    ("voice_engine", "web_speech"),
    ("autostart", "false"),
    ("whisper_model_path", ""),
];

const NOTE_COLUMNS: &str = "id, title, content, due_date, due_time, status, boot_notified_date, pre_deadline_notified, created_at, updated_at";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Note {
    pub id: String,
    pub title: String,
    pub content: String,
    /// ISO date `YYYY-MM-DD`.
    pub due_date: String,
    /// 24-hour `HH:mm`, or `None` when the user did not specify a time.
    pub due_time: Option<String>,
    pub status: String,
    pub boot_notified_date: Option<String>,
    pub pre_deadline_notified: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewNote {
    pub title: String,
    pub content: String,
    pub due_date: String,
    pub due_time: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NoteUpdate {
    pub id: String,
    pub title: String,
    pub content: String,
    pub due_date: String,
    pub due_time: Option<String>,
}

/// Opens (or creates) the SQLite database in WAL mode with foreign keys enabled.
pub fn open(path: &Path) -> AppResult<Connection> {
    let conn = Connection::open(path)?;
    conn.busy_timeout(Duration::from_secs(5))?;
    // WAL gives us concurrent readers (UI + background scheduler) without blocking.
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    Ok(conn)
}

pub fn migrate(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS notes (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            due_date TEXT NOT NULL,
            due_time TEXT,
            status TEXT DEFAULT 'active',
            boot_notified_date TEXT,
            pre_deadline_notified INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_notes_due_date ON notes(due_date);
        CREATE INDEX IF NOT EXISTS idx_notes_status ON notes(status);

        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );",
    )?;
    Ok(())
}

fn now_iso(now_utc: DateTime<Utc>) -> String {
    now_utc.format("%Y-%m-%dT%H:%M:%SZ").to_string()
}

fn row_to_note(row: &Row<'_>) -> rusqlite::Result<Note> {
    Ok(Note {
        id: row.get(0)?,
        title: row.get(1)?,
        content: row.get(2)?,
        due_date: row.get(3)?,
        due_time: row.get(4)?,
        status: row.get(5)?,
        boot_notified_date: row.get(6)?,
        pre_deadline_notified: row.get::<_, i64>(7)? != 0,
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
    })
}

// ---------------------------------------------------------------------------
// Validation (defense in depth: the frontend validates with Zod too)
// ---------------------------------------------------------------------------

pub fn validate_title(title: &str) -> AppResult<String> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("Title cannot be empty.".into()));
    }
    if trimmed.chars().count() > 160 {
        return Err(AppError::Validation(
            "Title must be 160 characters or fewer.".into(),
        ));
    }
    Ok(trimmed.to_string())
}

pub fn validate_content(content: &str) -> AppResult<String> {
    let trimmed = content.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("Note content cannot be empty.".into()));
    }
    if trimmed.chars().count() > 10_000 {
        return Err(AppError::Validation(
            "Note content must be 10,000 characters or fewer.".into(),
        ));
    }
    Ok(trimmed.to_string())
}

pub fn validate_due_date(value: &str) -> AppResult<String> {
    let trimmed = value.trim();
    let valid = trimmed.len() == 10 && NaiveDate::parse_from_str(trimmed, "%Y-%m-%d").is_ok();
    if !valid {
        return Err(AppError::Validation(
            "Due date must be a real calendar date in YYYY-MM-DD format.".into(),
        ));
    }
    Ok(trimmed.to_string())
}

/// `None` (or an empty string) means "no time set"; anything else must be 24-hour `HH:mm`.
pub fn validate_due_time(value: Option<&str>) -> AppResult<Option<String>> {
    match value.map(str::trim) {
        None | Some("") => Ok(None),
        Some(trimmed) => {
            let valid = trimmed.len() == 5 && NaiveTime::parse_from_str(trimmed, "%H:%M").is_ok();
            if !valid {
                return Err(AppError::Validation(
                    "Due time must use 24-hour HH:mm format (or be left unset).".into(),
                ));
            }
            Ok(Some(trimmed.to_string()))
        }
    }
}

pub fn validate_status(status: &str) -> AppResult<String> {
    match status.trim() {
        "active" | "completed" | "archived" => Ok(status.trim().to_string()),
        _ => Err(AppError::Validation(
            "Status must be active, completed, or archived.".into(),
        )),
    }
}

// ---------------------------------------------------------------------------
// Notes CRUD
// ---------------------------------------------------------------------------

pub fn get_note(conn: &Connection, id: &str) -> AppResult<Option<Note>> {
    let sql = format!("SELECT {NOTE_COLUMNS} FROM notes WHERE id = ?1");
    let note = conn
        .query_row(&sql, params![id], row_to_note)
        .optional()?;
    Ok(note)
}

pub fn list_notes(conn: &Connection) -> AppResult<Vec<Note>> {
    // Timed notes sort before untimed notes on the same day; untimed notes sit at end of day.
    let sql = format!(
        "SELECT {NOTE_COLUMNS} FROM notes
         ORDER BY due_date ASC, due_time IS NULL ASC, due_time ASC, created_at ASC"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], row_to_note)?;
    let mut notes = Vec::new();
    for row in rows {
        notes.push(row?);
    }
    Ok(notes)
}

pub fn create_note(conn: &Connection, input: NewNote, now_utc: DateTime<Utc>) -> AppResult<Note> {
    let title = validate_title(&input.title)?;
    let content = validate_content(&input.content)?;
    let due_date = validate_due_date(&input.due_date)?;
    let due_time = validate_due_time(input.due_time.as_deref())?;
    let id = Uuid::new_v4().to_string();
    let timestamp = now_iso(now_utc);

    conn.execute(
        "INSERT INTO notes
            (id, title, content, due_date, due_time, status, boot_notified_date, pre_deadline_notified, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 'active', NULL, 0, ?6, ?6)",
        params![id, title, content, due_date, due_time, timestamp],
    )?;

    get_note(conn, &id)?.ok_or_else(|| AppError::NotFound("Note could not be loaded after saving.".into()))
}

pub fn update_note(conn: &Connection, input: NoteUpdate, now_utc: DateTime<Utc>) -> AppResult<Note> {
    let existing = get_note(conn, &input.id)?
        .ok_or_else(|| AppError::NotFound("That note no longer exists.".into()))?;

    let title = validate_title(&input.title)?;
    let content = validate_content(&input.content)?;
    let due_date = validate_due_date(&input.due_date)?;
    let due_time = validate_due_time(input.due_time.as_deref())?;
    let timestamp = now_iso(now_utc);

    let schedule_changed = existing.due_date != due_date || existing.due_time != due_time;

    if schedule_changed {
        // A rescheduled note deserves fresh reminders.
        conn.execute(
            "UPDATE notes
             SET title = ?1, content = ?2, due_date = ?3, due_time = ?4,
                 boot_notified_date = NULL, pre_deadline_notified = 0, updated_at = ?5
             WHERE id = ?6",
            params![title, content, due_date, due_time, timestamp, input.id],
        )?;
    } else {
        conn.execute(
            "UPDATE notes
             SET title = ?1, content = ?2, due_date = ?3, due_time = ?4, updated_at = ?5
             WHERE id = ?6",
            params![title, content, due_date, due_time, timestamp, input.id],
        )?;
    }

    get_note(conn, &input.id)?.ok_or_else(|| AppError::NotFound("That note no longer exists.".into()))
}

pub fn set_note_status(
    conn: &Connection,
    id: &str,
    status: &str,
    now_utc: DateTime<Utc>,
) -> AppResult<Note> {
    let status = validate_status(status)?;
    let existing = get_note(conn, id)?
        .ok_or_else(|| AppError::NotFound("That note no longer exists.".into()))?;
    let timestamp = now_iso(now_utc);

    if status == "active" && existing.status != "active" {
        // Reopening a note re-arms its reminders.
        conn.execute(
            "UPDATE notes
             SET status = ?1, boot_notified_date = NULL, pre_deadline_notified = 0, updated_at = ?2
             WHERE id = ?3",
            params![status, timestamp, id],
        )?;
    } else {
        conn.execute(
            "UPDATE notes SET status = ?1, updated_at = ?2 WHERE id = ?3",
            params![status, timestamp, id],
        )?;
    }

    get_note(conn, id)?.ok_or_else(|| AppError::NotFound("That note no longer exists.".into()))
}

pub fn delete_note(conn: &Connection, id: &str) -> AppResult<()> {
    let affected = conn.execute("DELETE FROM notes WHERE id = ?1", params![id])?;
    if affected == 0 {
        return Err(AppError::NotFound("That note no longer exists.".into()));
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

fn one_of(value: &str, allowed: &[&str], field: &str) -> AppResult<String> {
    if allowed.contains(&value) {
        Ok(value.to_string())
    } else {
        Err(AppError::Validation(format!(
            "Invalid value for {field}. Allowed: {}.",
            allowed.join(", ")
        )))
    }
}

/// Validates and normalizes a settings value. Unknown keys and `api_key` are rejected.
pub fn validate_setting(key: &str, value: &str) -> AppResult<String> {
    let v = value.trim();
    match key {
        "ai_provider" => one_of(v, AI_PROVIDERS, "ai_provider"),
        "api_endpoint" => {
            if v.is_empty()
                || v.len() > 500
                || !(v.starts_with("http://") || v.starts_with("https://"))
            {
                return Err(AppError::Validation(
                    "API endpoint must start with http:// or https://.".into(),
                ));
            }
            Ok(v.to_string())
        }
        "model_name" => {
            if v.is_empty() || v.chars().count() > 120 {
                return Err(AppError::Validation(
                    "Model name must be between 1 and 120 characters.".into(),
                ));
            }
            Ok(v.to_string())
        }
        "boot_reminder_days" => one_of(v, &["1", "5", "7"], "boot_reminder_days"),
        "pre_deadline_hours" => one_of(v, &["5", "3", "1"], "pre_deadline_hours"),
        "show_pill_on_boot" | "autostart" => one_of(v, &["true", "false"], key),
        "mascot_position" => one_of(v, &["left", "right"], "mascot_position"),
        "voice_engine" => one_of(v, &["web_speech", "whisper_local"], "voice_engine"),
        "whisper_model_path" => {
            if v.chars().count() > 500 {
                return Err(AppError::Validation(
                    "Whisper model path must be 500 characters or fewer.".into(),
                ));
            }
            Ok(v.to_string())
        }
        "api_key" => Err(AppError::Validation(
            "API keys are stored only in the OS keyring, never in settings.".into(),
        )),
        other => Err(AppError::Validation(format!(
            "Unknown setting: {other}"
        ))),
    }
}

/// Returns all known settings, falling back to defaults for missing rows.
pub fn get_settings(conn: &Connection) -> AppResult<HashMap<String, String>> {
    let mut map: HashMap<String, String> = SETTING_DEFAULTS
        .iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();

    let mut stmt = conn.prepare("SELECT key, value FROM settings")?;
    let rows = stmt.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    for row in rows {
        let (key, value) = row?;
        if SETTING_DEFAULTS.iter().any(|(known, _)| *known == key) {
            map.insert(key, value);
        }
    }
    Ok(map)
}

pub fn set_setting(conn: &Connection, key: &str, value: &str) -> AppResult<String> {
    let normalized = validate_setting(key, value)?;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, normalized],
    )?;
    Ok(normalized)
}

// ---------------------------------------------------------------------------
// Scheduler queries
// ---------------------------------------------------------------------------

/// Active notes due between today and `window_days` from today that have not been
/// included in today's boot digest yet.
pub fn notes_due_for_boot_digest(
    conn: &Connection,
    today_iso: &str,
    window_days: u32,
) -> AppResult<Vec<Note>> {
    let today = NaiveDate::parse_from_str(today_iso, "%Y-%m-%d")
        .map_err(|_| AppError::Validation("Invalid digest date.".into()))?;
    let end_iso = (today + chrono::Duration::days(window_days as i64))
        .format("%Y-%m-%d")
        .to_string();

    let sql = format!(
        "SELECT {NOTE_COLUMNS} FROM notes
         WHERE status = 'active'
           AND due_date >= ?1 AND due_date <= ?2
           AND (boot_notified_date IS NULL OR boot_notified_date <> ?1)
         ORDER BY due_date ASC, due_time IS NULL ASC, due_time ASC"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params![today_iso, end_iso], row_to_note)?;
    let mut notes = Vec::new();
    for row in rows {
        notes.push(row?);
    }
    Ok(notes)
}

pub fn mark_boot_digest_notified(conn: &Connection, ids: &[String], today_iso: &str) -> AppResult<()> {
    let mut stmt = conn.prepare("UPDATE notes SET boot_notified_date = ?1 WHERE id = ?2")?;
    for id in ids {
        stmt.execute(params![today_iso, id])?;
    }
    Ok(())
}

/// Active notes with a due time whose pre-deadline alert has not fired yet.
pub fn notes_pending_pre_deadline(conn: &Connection) -> AppResult<Vec<Note>> {
    let sql = format!(
        "SELECT {NOTE_COLUMNS} FROM notes
         WHERE status = 'active'
           AND due_time IS NOT NULL
           AND pre_deadline_notified = 0
         ORDER BY due_date ASC, due_time ASC"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], row_to_note)?;
    let mut notes = Vec::new();
    for row in rows {
        notes.push(row?);
    }
    Ok(notes)
}

pub fn mark_pre_deadline_notified(conn: &Connection, id: &str) -> AppResult<()> {
    conn.execute(
        "UPDATE notes SET pre_deadline_notified = 1 WHERE id = ?1",
        params![id],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn memory_db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.pragma_update(None, "foreign_keys", "ON").unwrap();
        migrate(&conn).unwrap();
        conn
    }

    fn fixed_now() -> DateTime<Utc> {
        Utc.with_ymd_and_hms(2026, 12, 19, 10, 0, 0).unwrap()
    }

    fn sample(title: &str, date: &str, time: Option<&str>) -> NewNote {
        NewNote {
            title: title.to_string(),
            content: format!("Content for {title}"),
            due_date: date.to_string(),
            due_time: time.map(|t| t.to_string()),
        }
    }

    #[test]
    fn wal_mode_is_enabled_on_file_databases() {
        let dir = std::env::temp_dir().join(format!("mochibar-test-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("wal-test.db");
        let conn = open(&path).unwrap();
        let mode: String = conn
            .query_row("PRAGMA journal_mode;", [], |row| row.get(0))
            .unwrap();
        assert_eq!(mode.to_lowercase(), "wal");
        let fk: i64 = conn
            .query_row("PRAGMA foreign_keys;", [], |row| row.get(0))
            .unwrap();
        assert_eq!(fk, 1);
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn schema_accepts_nullable_time_and_defaults() {
        let conn = memory_db();
        let note = create_note(&conn, sample("Water plants", "2026-12-20", None), fixed_now()).unwrap();
        assert_eq!(note.due_time, None);
        assert_eq!(note.status, "active");
        assert!(!note.pre_deadline_notified);
        assert!(note.boot_notified_date.is_none());
        assert!(Uuid::parse_str(&note.id).is_ok());
    }

    #[test]
    fn create_note_normalizes_and_validates_input() {
        let conn = memory_db();
        let note = create_note(
            &conn,
            NewNote {
                title: "  Call Mom  ".into(),
                content: "  Ask about Sunday dinner  ".into(),
                due_date: "2026-12-20".into(),
                due_time: Some("18:30".into()),
            },
            fixed_now(),
        )
        .unwrap();
        assert_eq!(note.title, "Call Mom");
        assert_eq!(note.content, "Ask about Sunday dinner");
        assert_eq!(note.due_time.as_deref(), Some("18:30"));

        assert!(create_note(&conn, sample("", "2026-12-20", None), fixed_now()).is_err());
        assert!(create_note(&conn, sample("Bad date", "2026-02-30", None), fixed_now()).is_err());
        assert!(create_note(&conn, sample("Bad date fmt", "20-12-2026", None), fixed_now()).is_err());
        assert!(create_note(&conn, sample("Bad time", "2026-12-20", Some("9:00 PM")), fixed_now()).is_err());
        assert!(create_note(&conn, sample("Bad time", "2026-12-20", Some("24:10")), fixed_now()).is_err());
    }

    #[test]
    fn list_notes_sorts_by_date_then_time_then_untimed() {
        let conn = memory_db();
        create_note(&conn, sample("Untimed 20th", "2026-12-20", None), fixed_now()).unwrap();
        create_note(&conn, sample("Evening 20th", "2026-12-20", Some("21:00")), fixed_now()).unwrap();
        create_note(&conn, sample("Morning 21st", "2026-12-21", Some("08:00")), fixed_now()).unwrap();
        create_note(&conn, sample("Morning 20th", "2026-12-20", Some("07:00")), fixed_now()).unwrap();

        let titles: Vec<String> = list_notes(&conn)
            .unwrap()
            .into_iter()
            .map(|n| n.title)
            .collect();
        assert_eq!(
            titles,
            vec!["Morning 20th", "Evening 20th", "Untimed 20th", "Morning 21st"]
        );
    }

    #[test]
    fn update_note_resets_reminders_only_when_schedule_changes() {
        let conn = memory_db();
        let note = create_note(&conn, sample("Dentist", "2026-12-20", Some("10:00")), fixed_now()).unwrap();
        conn.execute(
            "UPDATE notes SET boot_notified_date = '2026-12-19', pre_deadline_notified = 1 WHERE id = ?1",
            params![note.id],
        )
        .unwrap();

        // Title/content edit keeps notification flags.
        let edited = update_note(
            &conn,
            NoteUpdate {
                id: note.id.clone(),
                title: "Dentist checkup".into(),
                content: "Bring insurance card".into(),
                due_date: "2026-12-20".into(),
                due_time: Some("10:00".into()),
            },
            fixed_now(),
        )
        .unwrap();
        assert_eq!(edited.title, "Dentist checkup");
        assert_eq!(edited.boot_notified_date.as_deref(), Some("2026-12-19"));
        assert!(edited.pre_deadline_notified);

        // Changing only the time resets both flags.
        let rescheduled = update_note(
            &conn,
            NoteUpdate {
                id: note.id.clone(),
                title: "Dentist checkup".into(),
                content: "Bring insurance card".into(),
                due_date: "2026-12-20".into(),
                due_time: Some("14:00".into()),
            },
            fixed_now(),
        )
        .unwrap();
        assert_eq!(rescheduled.due_time.as_deref(), Some("14:00"));
        assert!(rescheduled.boot_notified_date.is_none());
        assert!(!rescheduled.pre_deadline_notified);

        // Clearing the time (null) also counts as a schedule change.
        conn.execute(
            "UPDATE notes SET boot_notified_date = '2026-12-19', pre_deadline_notified = 1 WHERE id = ?1",
            params![note.id],
        )
        .unwrap();
        let cleared = update_note(
            &conn,
            NoteUpdate {
                id: note.id.clone(),
                title: "Dentist checkup".into(),
                content: "Bring insurance card".into(),
                due_date: "2026-12-20".into(),
                due_time: None,
            },
            fixed_now(),
        )
        .unwrap();
        assert_eq!(cleared.due_time, None);
        assert!(cleared.boot_notified_date.is_none());
        assert!(!cleared.pre_deadline_notified);
    }

    #[test]
    fn status_transitions_and_reopen_rearm_reminders() {
        let conn = memory_db();
        let note = create_note(&conn, sample("Pay rent", "2026-12-20", Some("09:00")), fixed_now()).unwrap();
        conn.execute(
            "UPDATE notes SET boot_notified_date = '2026-12-19', pre_deadline_notified = 1 WHERE id = ?1",
            params![note.id],
        )
        .unwrap();

        let completed = set_note_status(&conn, &note.id, "completed", fixed_now()).unwrap();
        assert_eq!(completed.status, "completed");
        assert!(completed.pre_deadline_notified); // completing does not re-arm

        let reopened = set_note_status(&conn, &note.id, "active", fixed_now()).unwrap();
        assert_eq!(reopened.status, "active");
        assert!(reopened.boot_notified_date.is_none());
        assert!(!reopened.pre_deadline_notified);

        assert!(set_note_status(&conn, &note.id, "bogus", fixed_now()).is_err());
        assert!(set_note_status(&conn, "missing-id", "archived", fixed_now()).is_err());
    }

    #[test]
    fn delete_note_removes_row_or_reports_missing() {
        let conn = memory_db();
        let note = create_note(&conn, sample("Throw away", "2026-12-20", None), fixed_now()).unwrap();
        delete_note(&conn, &note.id).unwrap();
        assert!(get_note(&conn, &note.id).unwrap().is_none());
        assert!(delete_note(&conn, &note.id).is_err());
    }

    #[test]
    fn settings_defaults_round_trip_and_validate() {
        let conn = memory_db();
        let defaults = get_settings(&conn).unwrap();
        assert_eq!(defaults.get("ai_provider").unwrap(), "ollama");
        assert_eq!(defaults.get("pre_deadline_hours").unwrap(), "5");
        assert_eq!(defaults.get("boot_reminder_days").unwrap(), "1");
        assert_eq!(defaults.get("show_pill_on_boot").unwrap(), "true");
        assert_eq!(defaults.get("mascot_position").unwrap(), "left");
        assert_eq!(defaults.get("voice_engine").unwrap(), "web_speech");
        assert!(!defaults.contains_key("api_key"));

        set_setting(&conn, "pre_deadline_hours", "3").unwrap();
        set_setting(&conn, "mascot_position", "right").unwrap();
        let updated = get_settings(&conn).unwrap();
        assert_eq!(updated.get("pre_deadline_hours").unwrap(), "3");
        assert_eq!(updated.get("mascot_position").unwrap(), "right");

        assert!(set_setting(&conn, "api_key", "sk-secret").is_err());
        assert!(set_setting(&conn, "unknown_key", "x").is_err());
        assert!(set_setting(&conn, "pre_deadline_hours", "2").is_err());
        assert!(set_setting(&conn, "boot_reminder_days", "3").is_err());
        assert!(set_setting(&conn, "api_endpoint", "ftp://example.com").is_err());
        assert!(set_setting(&conn, "mascot_position", "top").is_err());
        assert!(set_setting(&conn, "voice_engine", "other").is_err());
    }

    #[test]
    fn boot_digest_selects_active_notes_in_window_once_per_day() {
        let conn = memory_db();
        let overdue = create_note(&conn, sample("Overdue", "2026-12-18", None), fixed_now()).unwrap();
        let _today = create_note(&conn, sample("Today", "2026-12-19", Some("21:00")), fixed_now()).unwrap();
        let _tomorrow = create_note(&conn, sample("Tomorrow", "2026-12-20", None), fixed_now()).unwrap();
        let later = create_note(&conn, sample("Later", "2026-12-25", None), fixed_now()).unwrap();
        let done = create_note(&conn, sample("Done", "2026-12-19", None), fixed_now()).unwrap();
        set_note_status(&conn, &done.id, "completed", fixed_now()).unwrap();

        let digest = notes_due_for_boot_digest(&conn, "2026-12-19", 1).unwrap();
        let titles: Vec<&str> = digest.iter().map(|n| n.title.as_str()).collect();
        assert_eq!(titles, vec!["Today", "Tomorrow"]);

        let ids: Vec<String> = digest.iter().map(|n| n.id.clone()).collect();
        mark_boot_digest_notified(&conn, &ids, "2026-12-19").unwrap();

        // Same day: nothing repeats.
        assert!(notes_due_for_boot_digest(&conn, "2026-12-19", 1).unwrap().is_empty());

        // Next day: 'Tomorrow' (now today) and 'Later' (within 7 days) appear; 'Today' is now in the past.
        let next_day = notes_due_for_boot_digest(&conn, "2026-12-20", 7).unwrap();
        let next_titles: Vec<&str> = next_day.iter().map(|n| n.title.as_str()).collect();
        assert_eq!(next_titles, vec!["Tomorrow", "Later"]);

        // Sanity: notes outside window or inactive never included.
        assert!(!digest.iter().any(|n| n.id == overdue.id || n.id == later.id || n.id == done.id));
    }

    #[test]
    fn pending_pre_deadline_only_returns_active_timed_unnotified_notes() {
        let conn = memory_db();
        let timed = create_note(&conn, sample("Timed", "2026-12-19", Some("21:00")), fixed_now()).unwrap();
        let _untimed = create_note(&conn, sample("Untimed", "2026-12-19", None), fixed_now()).unwrap();
        let done = create_note(&conn, sample("Done", "2026-12-19", Some("21:00")), fixed_now()).unwrap();
        set_note_status(&conn, &done.id, "completed", fixed_now()).unwrap();

        let pending = notes_pending_pre_deadline(&conn).unwrap();
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0].id, timed.id);

        mark_pre_deadline_notified(&conn, &timed.id).unwrap();
        assert!(notes_pending_pre_deadline(&conn).unwrap().is_empty());
    }
}
