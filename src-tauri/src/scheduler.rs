use std::path::{Path, PathBuf};
use std::time::Duration;

use chrono::{Local, NaiveDate, NaiveDateTime, NaiveTime};
use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;

use crate::db::{self, Note};
use crate::error::AppResult;
use crate::timefmt::format_due_label;

pub const DIGEST_EVENT: &str = "mochibar://digest";
pub const REMINDER_RING_EVENT: &str = "mochibar://reminder-ring";

/// Layer 1 fires 15 seconds after login/boot.
pub const BOOT_DIGEST_DELAY_SECS: u64 = 15;
/// Layer 2 checks once every minute.
pub const PRE_DEADLINE_INTERVAL_SECS: u64 = 60;
/// How long after the actual deadline we are still willing to alert (prevents stale
/// reminders for notes that were missed while the computer was switched off for days).
pub const STALE_AFTER_HOURS: i64 = 24;
/// Maximum number of notes listed in one grouped digest toast.
const MAX_DIGEST_LINES: usize = 6;

#[derive(Debug, Clone, Serialize)]
pub struct DigestPayload {
    pub count: usize,
    pub title: String,
    pub body: String,
    pub today: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ReminderPayload {
    pub id: String,
    pub title: String,
    pub due_date: String,
    pub due_time: String,
    pub label: String,
    pub body: String,
    pub kind: &'static str,
}

/// Pure Layer 2 trigger rule:
/// `now >= (due_date + due_time) - pre_deadline_hours`, with a grace window so notes
/// missed while the app was closed do not fire days later.
pub fn should_notify_pre_deadline(now: NaiveDateTime, due: NaiveDateTime, pre_hours: i64) -> bool {
    let pre_hours = pre_hours.max(0);
    let trigger_at = due - chrono::Duration::hours(pre_hours);
    let stale_after = due + chrono::Duration::hours(STALE_AFTER_HOURS);
    now >= trigger_at && now <= stale_after
}

/// Grouped digest text (title + body). Uses strict 12-hour AM/PM English labels.
pub fn build_digest(notes: &[Note], today_iso: &str) -> (String, String) {
    let title = "MochiBar Daily Digest".to_string();
    let count = notes.len();
    let noun = if count == 1 { "note" } else { "notes" };
    let mut lines = vec![format!("You have {count} {noun} coming up:")];

    for note in notes.iter().take(MAX_DIGEST_LINES) {
        let label = format_due_label(&note.due_date, note.due_time.as_deref(), today_iso);
        lines.push(format!("• {} — {}", note.title, label));
    }
    if count > MAX_DIGEST_LINES {
        lines.push(format!("…and {} more.", count - MAX_DIGEST_LINES));
    }

    (title, lines.join("\n"))
}

/// Background daemon entry point. Runs forever on the Tauri async runtime.
pub async fn run(app: AppHandle, db_path: PathBuf) {
    // Layer 1: one grouped boot digest, 15 seconds after startup.
    let digest_app = app.clone();
    let digest_db = db_path.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(BOOT_DIGEST_DELAY_SECS)).await;
        if let Err(error) = run_boot_digest(&digest_app, &digest_db) {
            eprintln!("[MochiBar] Boot digest failed: {error}");
        }
    });

    // Layer 2: pre-deadline alert every 60 seconds.
    let mut ticker = tokio::time::interval(Duration::from_secs(PRE_DEADLINE_INTERVAL_SECS));
    ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    ticker.tick().await; // consume the immediate first tick; first check happens after 60 s
    loop {
        ticker.tick().await;
        if let Err(error) = run_pre_deadline_tick(&app, &db_path) {
            eprintln!("[MochiBar] Pre-deadline check failed: {error}");
        }
    }
}

/// Layer 1 — Boot / Startup Digest. Returns the notes included, if any.
pub fn run_boot_digest(app: &AppHandle, db_path: &Path) -> AppResult<Option<Vec<Note>>> {
    let now = Local::now().naive_local();
    let today_iso = now.date().format("%Y-%m-%d").to_string();

    let conn = db::open(db_path)?;
    let settings = db::get_settings(&conn)?;
    let window_days: u32 = settings
        .get("boot_reminder_days")
        .and_then(|value| value.parse::<u32>().ok())
        .unwrap_or(1)
        .clamp(1, 7);

    let notes = db::notes_due_for_boot_digest(&conn, &today_iso, window_days)?;
    if notes.is_empty() {
        return Ok(None);
    }

    let (title, body) = build_digest(&notes, &today_iso);

    // One grouped native toast for every note in the window.
    let _ = app
        .notification()
        .builder()
        .title(&title)
        .body(&body)
        .show();

    // Mark before emitting so a failure in the UI layer never causes duplicate toasts.
    let ids: Vec<String> = notes.iter().map(|note| note.id.clone()).collect();
    db::mark_boot_digest_notified(&conn, &ids, &today_iso)?;

    let _ = app.emit(
        DIGEST_EVENT,
        DigestPayload {
            count: notes.len(),
            title,
            body,
            today: today_iso,
        },
    );

    Ok(Some(notes))
}

/// Layer 2 — Pre-Deadline Alert tick. Returns the ids of notes that fired.
pub fn run_pre_deadline_tick(app: &AppHandle, db_path: &Path) -> AppResult<Vec<String>> {
    let now = Local::now().naive_local();
    let today_iso = now.date().format("%Y-%m-%d").to_string();

    let conn = db::open(db_path)?;
    let settings = db::get_settings(&conn)?;
    let pre_hours: i64 = settings
        .get("pre_deadline_hours")
        .and_then(|value| value.parse::<i64>().ok())
        .unwrap_or(5)
        .clamp(1, 48);

    let pending = db::notes_pending_pre_deadline(&conn)?;
    let mut fired = Vec::new();

    for note in pending {
        let Some(time_str) = note.due_time.as_deref() else {
            continue;
        };
        let (Ok(date), Ok(time)) = (
            NaiveDate::parse_from_str(&note.due_date, "%Y-%m-%d"),
            NaiveTime::parse_from_str(time_str, "%H:%M"),
        ) else {
            continue;
        };
        let due = NaiveDateTime::new(date, time);
        if !should_notify_pre_deadline(now, due, pre_hours) {
            continue;
        }

        let label = format_due_label(&note.due_date, Some(time_str), &today_iso);
        let body = format!("“{}” is coming up — {}.", note.title, label);

        let _ = app
            .notification()
            .builder()
            .title("MochiBar Reminder")
            .body(&body)
            .show();

        db::mark_pre_deadline_notified(&conn, &note.id)?;

        let _ = app.emit(
            REMINDER_RING_EVENT,
            ReminderPayload {
                id: note.id.clone(),
                title: note.title.clone(),
                due_date: note.due_date.clone(),
                due_time: time_str.to_string(),
                label,
                body,
                kind: "pre_deadline",
            },
        );

        fired.push(note.id);
    }

    Ok(fired)
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::NaiveDate;

    fn dt(year: i32, month: u32, day: u32, hour: u32, minute: u32) -> NaiveDateTime {
        NaiveDate::from_ymd_opt(year, month, day)
            .unwrap()
            .and_hms_opt(hour, minute, 0)
            .unwrap()
    }

    fn note(title: &str, due_date: &str, due_time: Option<&str>) -> Note {
        Note {
            id: title.to_lowercase().replace(' ', "-"),
            title: title.to_string(),
            content: "content".into(),
            due_date: due_date.to_string(),
            due_time: due_time.map(str::to_string),
            status: "active".into(),
            boot_notified_date: None,
            pre_deadline_notified: false,
            created_at: "2026-12-19T00:00:00Z".into(),
            updated_at: "2026-12-19T00:00:00Z".into(),
        }
    }

    #[test]
    fn pre_deadline_fires_exactly_five_hours_before_by_default() {
        let due = dt(2026, 12, 19, 21, 0); // 9:00 PM
        assert!(!should_notify_pre_deadline(
            dt(2026, 12, 19, 15, 59),
            due,
            5
        ));
        assert!(should_notify_pre_deadline(dt(2026, 12, 19, 16, 0), due, 5)); // 4:00 PM
        assert!(should_notify_pre_deadline(dt(2026, 12, 19, 20, 59), due, 5));
        assert!(should_notify_pre_deadline(dt(2026, 12, 19, 21, 0), due, 5));
    }

    #[test]
    fn pre_deadline_respects_other_hour_settings() {
        let due = dt(2026, 12, 19, 21, 0);
        assert!(!should_notify_pre_deadline(dt(2026, 12, 19, 17, 59), due, 3));
        assert!(should_notify_pre_deadline(dt(2026, 12, 19, 18, 0), due, 3));
        assert!(!should_notify_pre_deadline(dt(2026, 12, 19, 19, 59), due, 1));
        assert!(should_notify_pre_deadline(dt(2026, 12, 19, 20, 0), due, 1));
    }

    #[test]
    fn pre_deadline_handles_cross_midnight_triggers() {
        let due = dt(2026, 12, 20, 2, 0); // 2:00 AM tomorrow
        assert!(!should_notify_pre_deadline(
            dt(2026, 12, 19, 20, 59),
            due,
            5
        ));
        assert!(should_notify_pre_deadline(dt(2026, 12, 19, 21, 0), due, 5));
    }

    #[test]
    fn pre_deadline_skips_notes_older_than_the_grace_window() {
        let due = dt(2026, 12, 19, 21, 0);
        assert!(should_notify_pre_deadline(dt(2026, 12, 20, 21, 0), due, 5)); // exactly +24h
        assert!(!should_notify_pre_deadline(
            dt(2026, 12, 20, 21, 1),
            due,
            5
        ));
        assert!(!should_notify_pre_deadline(
            dt(2026, 12, 25, 9, 0),
            due,
            5
        ));
    }

    #[test]
    fn digest_lists_notes_with_twelve_hour_labels() {
        let notes = vec![
            note("Call Mom", "2026-12-19", Some("21:00")),
            note("Buy milk", "2026-12-19", None),
            note("Dentist", "2026-12-20", Some("10:30")),
        ];
        let (title, body) = build_digest(&notes, "2026-12-19");
        assert_eq!(title, "MochiBar Daily Digest");
        assert!(body.starts_with("You have 3 notes coming up:"));
        assert!(body.contains("• Call Mom — Today, 9:00 PM"));
        assert!(body.contains("• Buy milk — Today, Time not set"));
        assert!(body.contains("• Dentist — Tomorrow, 10:30 AM"));
        assert!(!body.contains("AM\nPM"));
    }

    #[test]
    fn digest_uses_singular_wording_and_caps_long_lists() {
        let (_, single) = build_digest(&[note("Only", "2026-12-19", None)], "2026-12-19");
        assert!(single.starts_with("You have 1 note coming up:"));

        let many: Vec<Note> = (1..=9)
            .map(|i| note(&format!("Note {i}"), "2026-12-19", None))
            .collect();
        let (_, body) = build_digest(&many, "2026-12-19");
        assert!(body.starts_with("You have 9 notes coming up:"));
        assert!(body.contains("• Note 6"));
        assert!(!body.contains("• Note 7"));
        assert!(body.contains("…and 3 more."));
    }
}
