mod ai;
mod db;
mod error;
mod keyring_store;
mod scheduler;
mod timefmt;

use std::collections::HashMap;
use std::path::PathBuf;
use std::time::Duration;

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, Position, Size, State, WebviewWindow,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as _};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

use crate::error::{AppError, AppResult};

const PILL_LABEL: &str = "pill";
const DASHBOARD_LABEL: &str = "dashboard";

/// Window-level events consumed by the pill overlay.
const PILL_TOGGLE_EVENT: &str = "mochibar://pill-toggle";
const PILL_SHOWN_EVENT: &str = "mochibar://pill-shown";

/// Pill dimensions in logical pixels (96 DPI). Mirrors `src/lib/constants.ts`.
const PILL_IDLE_WIDTH: f64 = 190.0;
const PILL_IDLE_HEIGHT: f64 = 22.0;
const PILL_MAX_WIDTH: f64 = 600.0;
const PILL_MAX_HEIGHT: f64 = 240.0;
const PILL_TOP_MARGIN: f64 = 6.0;

/// Shared state: all commands open short-lived pooled access to the same WAL database.
pub struct AppState {
    pub db_path: PathBuf,
}

impl AppState {
    fn conn(&self) -> AppResult<rusqlite::Connection> {
        db::open(&self.db_path)
    }
}

fn to_msg<E: ToString>(error: E) -> String {
    error.to_string()
}

// ---------------------------------------------------------------------------
// Notes commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn list_notes(state: State<'_, AppState>) -> Result<Vec<db::Note>, String> {
    let conn = state.conn().map_err(to_msg)?;
    db::list_notes(&conn).map_err(to_msg)
}

#[tauri::command]
fn create_note(
    app: AppHandle,
    state: State<'_, AppState>,
    input: db::NewNote,
) -> Result<db::Note, String> {
    let conn = state.conn().map_err(to_msg)?;
    let note = db::create_note(&conn, input, chrono::Utc::now()).map_err(to_msg)?;
    let _ = app.emit(db::NOTES_CHANGED_EVENT, ());
    Ok(note)
}

#[tauri::command]
fn update_note(
    app: AppHandle,
    state: State<'_, AppState>,
    input: db::NoteUpdate,
) -> Result<db::Note, String> {
    let conn = state.conn().map_err(to_msg)?;
    let note = db::update_note(&conn, input, chrono::Utc::now()).map_err(to_msg)?;
    let _ = app.emit(db::NOTES_CHANGED_EVENT, ());
    Ok(note)
}

#[tauri::command]
fn set_note_status(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    status: String,
) -> Result<db::Note, String> {
    let conn = state.conn().map_err(to_msg)?;
    let note = db::set_note_status(&conn, &id, &status, chrono::Utc::now()).map_err(to_msg)?;
    let _ = app.emit(db::NOTES_CHANGED_EVENT, ());
    Ok(note)
}

#[tauri::command]
fn delete_note(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    let conn = state.conn().map_err(to_msg)?;
    db::delete_note(&conn, &id).map_err(to_msg)?;
    let _ = app.emit(db::NOTES_CHANGED_EVENT, ());
    Ok(())
}

// ---------------------------------------------------------------------------
// Settings commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<HashMap<String, String>, String> {
    let conn = state.conn().map_err(to_msg)?;
    db::get_settings(&conn).map_err(to_msg)
}

#[tauri::command]
fn set_setting(
    app: AppHandle,
    state: State<'_, AppState>,
    key: String,
    value: String,
) -> Result<String, String> {
    // Validate before applying any OS side effects.
    let normalized = db::validate_setting(&key, &value).map_err(to_msg)?;

    if key == "autostart" {
        let result = if normalized == "true" {
            app.autolaunch().enable()
        } else {
            app.autolaunch().disable()
        };
        result.map_err(|e| format!("Could not update launch-at-login: {e}"))?;
    }

    let conn = state.conn().map_err(to_msg)?;
    let saved = db::set_setting(&conn, &key, &normalized).map_err(to_msg)?;
    let _ = app.emit(db::SETTINGS_CHANGED_EVENT, ());
    Ok(saved)
}

// ---------------------------------------------------------------------------
// Keyring commands (API keys never touch SQLite)
// ---------------------------------------------------------------------------

#[tauri::command]
fn get_api_key_status() -> HashMap<String, bool> {
    keyring_store::get_api_key_status()
}

#[tauri::command]
fn set_api_key(app: AppHandle, provider: String, api_key: String) -> Result<(), String> {
    keyring_store::set_api_key(&provider, &api_key).map_err(to_msg)?;
    let _ = app.emit(db::KEYS_CHANGED_EVENT, ());
    Ok(())
}

#[tauri::command]
fn delete_api_key(app: AppHandle, provider: String) -> Result<(), String> {
    keyring_store::delete_api_key(&provider).map_err(to_msg)?;
    let _ = app.emit(db::KEYS_CHANGED_EVENT, ());
    Ok(())
}

// ---------------------------------------------------------------------------
// AI commands (unified BYOK: OpenAI-compatible cloud + local Ollama)
// ---------------------------------------------------------------------------

fn build_http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .connect_timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| format!("Could not prepare the network client: {e}"))
}

fn resolve_ai(state: &AppState) -> AppResult<(ai::AiConfig, Option<String>)> {
    let conn = db::open(&state.db_path)?;
    let settings = db::get_settings(&conn)?;
    let provider = settings
        .get("ai_provider")
        .map(String::as_str)
        .unwrap_or("ollama");
    let endpoint = settings
        .get("api_endpoint")
        .map(String::as_str)
        .unwrap_or("");
    let model = settings.get("model_name").map(String::as_str).unwrap_or("");

    let cfg = ai::resolve_config(provider, endpoint, model)?;
    let key = keyring_store::get_api_key(&cfg.provider)?;

    if ai::requires_api_key(&cfg.provider)
        && key.as_deref().map(str::trim).unwrap_or("").is_empty()
    {
        return Err(AppError::Ai(format!(
            "No API key saved for {}. Open Dashboard → Settings to add one, or switch to local Ollama.",
            cfg.provider
        )));
    }

    Ok((cfg, key))
}

#[tauri::command]
async fn ai_process_command(
    state: State<'_, AppState>,
    text: String,
) -> Result<ai::AiOutcome, String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err("Type a note or command first.".into());
    }
    if trimmed.chars().count() > 4_000 {
        return Err("That command is too long. Keep it under 4,000 characters.".into());
    }

    let (cfg, key) = resolve_ai(state.inner()).map_err(to_msg)?;
    let client = build_http_client()?;
    ai::process_command(
        &client,
        &cfg,
        key.as_deref(),
        trimmed,
        chrono::Local::now(),
    )
    .await
    .map_err(to_msg)
}

#[tauri::command]
async fn ai_test_connection(state: State<'_, AppState>) -> Result<String, String> {
    let (cfg, key) = resolve_ai(state.inner()).map_err(to_msg)?;
    let client = build_http_client()?;
    ai::test_connection(&client, &cfg, key.as_deref(), chrono::Local::now())
        .await
        .map_err(to_msg)
}

// ---------------------------------------------------------------------------
// Voice commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn transcribe_audio(state: State<'_, AppState>, samples: Vec<f32>) -> Result<String, String> {
    if samples.is_empty() {
        return Err("No audio was recorded.".into());
    }
    if samples.len() > 16_000 * 60 {
        return Err("Recording is too long. Keep voice notes under 60 seconds.".into());
    }
    let conn = state.conn().map_err(to_msg)?;
    let settings = db::get_settings(&conn).map_err(to_msg)?;
    let model_path = settings
        .get("whisper_model_path")
        .map(String::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    transcribe_samples(&model_path, &samples).map_err(to_msg)
}

/// Offline transcription with whisper.cpp bindings. Requires the optional
/// `whisper-local` Cargo feature (`--features whisper-local`, needs CMake + a C++ toolchain).
#[cfg(feature = "whisper-local")]
fn transcribe_samples(model_path: &str, samples: &[f32]) -> AppResult<String> {
    use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

    if model_path.is_empty() {
        return Err(AppError::Validation(
            "Set the offline Whisper model path in Dashboard → Settings first.".into(),
        ));
    }
    if !std::path::Path::new(model_path).is_file() {
        return Err(AppError::Validation(format!(
            "Whisper model file was not found at {model_path}."
        )));
    }

    let ctx = WhisperContext::new_with_params(model_path, WhisperContextParameters::default())
        .map_err(|e| AppError::Ai(format!("Could not load the Whisper model: {e}")))?;
    let mut state = ctx
        .create_state()
        .map_err(|e| AppError::Ai(format!("Could not start Whisper: {e}")))?;

    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    params.set_language(Some("en"));
    params.set_print_special(false);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);

    state
        .full(params, samples)
        .map_err(|e| AppError::Ai(format!("Whisper could not transcribe the audio: {e}")))?;

    let segment_count = state
        .full_n_segments()
        .map_err(|e| AppError::Ai(e.to_string()))?;
    let mut text = String::new();
    for index in 0..segment_count {
        let segment = state
            .get_segment(index)
            .map_err(|e| AppError::Ai(e.to_string()))?;
        if let Ok(piece) = segment.to_str_lossy() {
            text.push_str(&piece);
        }
    }

    let trimmed = text.trim().to_string();
    if trimmed.is_empty() {
        return Err(AppError::Ai(
            "I couldn't make out any speech. Try again a little closer to the mic.".into(),
        ));
    }
    Ok(trimmed)
}

#[cfg(not(feature = "whisper-local"))]
fn transcribe_samples(_model_path: &str, _samples: &[f32]) -> AppResult<String> {
    Err(AppError::Validation(
        "Offline Whisper is not enabled in this build. Rebuild with `npm run tauri build -- --features whisper-local`, or switch Voice Engine to Web Speech in Settings."
            .into(),
    ))
}

// ---------------------------------------------------------------------------
// Window management (pill overlay + dashboard)
// ---------------------------------------------------------------------------

/// Resizes the pill window and keeps it anchored to the top-center of the primary monitor.
fn resize_pill_internal(window: &WebviewWindow, width: f64, height: f64) -> tauri::Result<()> {
    window.set_size(Size::Logical(LogicalSize::new(width, height)))?;

    let monitor = match window.primary_monitor()? {
        Some(monitor) => Some(monitor),
        None => window.current_monitor()?,
    };
    if let Some(monitor) = monitor {
        let scale = monitor.scale_factor();
        let physical_width = width * scale;
        let x = monitor.position().x as f64
            + ((monitor.size().width as f64 - physical_width) / 2.0).max(0.0);
        let y = monitor.position().y as f64 + PILL_TOP_MARGIN * scale;
        window.set_position(Position::Physical(PhysicalPosition::new(
            x.round() as i32,
            y.round() as i32,
        )))?;
    }
    Ok(())
}

#[tauri::command]
fn resize_pill(window: WebviewWindow, width: f64, height: f64) -> Result<(), String> {
    if window.label() != PILL_LABEL {
        return Err("Only the pill window can be resized by MochiBar.".into());
    }
    if !width.is_finite() || !height.is_finite() {
        return Err("Invalid pill dimensions.".into());
    }
    resize_pill_internal(
        &window,
        width.clamp(150.0, PILL_MAX_WIDTH),
        height.clamp(20.0, PILL_MAX_HEIGHT),
    )
    .map_err(to_msg)
}

fn show_pill(app: &AppHandle, focus: bool) {
    if let Some(window) = app.get_webview_window(PILL_LABEL) {
        let _ = resize_pill_internal(&window, PILL_IDLE_WIDTH, PILL_IDLE_HEIGHT);
        let _ = window.show();
        if focus {
            let _ = window.set_focus();
        }
        let _ = app.emit_to(PILL_LABEL, PILL_SHOWN_EVENT, ());
    }
}

fn toggle_pill_visibility(app: &AppHandle) {
    let Some(window) = app.get_webview_window(PILL_LABEL) else {
        return;
    };
    if window.is_visible().unwrap_or(false) {
        let _ = window.hide();
    } else {
        show_pill(app, true);
    }
}

/// `Alt + Space` toggles the pill between its idle and expanded states (or reveals it).
fn handle_shortcut_toggle(app: &AppHandle) {
    let Some(window) = app.get_webview_window(PILL_LABEL) else {
        return;
    };
    if window.is_visible().unwrap_or(false) {
        let _ = window.show();
        let _ = window.set_focus();
        let _ = app.emit_to(PILL_LABEL, PILL_TOGGLE_EVENT, ());
    } else {
        show_pill(app, true);
    }
}

fn show_dashboard(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(DASHBOARD_LABEL) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

// ---------------------------------------------------------------------------
// System tray
// ---------------------------------------------------------------------------

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let toggle_item = MenuItem::with_id(app, "toggle-pill", "Show / Hide Pill", true, None::<&str>)?;
    let dashboard_item = MenuItem::with_id(app, "open-dashboard", "Open Dashboard", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit MochiBar", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&toggle_item, &dashboard_item, &separator, &quit_item])?;

    let mut builder = TrayIconBuilder::with_id("mochibar-tray")
        .tooltip("MochiBar")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "toggle-pill" => toggle_pill_visibility(app),
            "open-dashboard" => show_dashboard(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_pill_visibility(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

/// The updater plugin is only initialised when a real signing public key and endpoint are
/// present in `tauri.conf.json` under `plugins.updater` (see README → Auto-updates).
fn updater_is_configured(app: &AppHandle) -> bool {
    let config = app.config();
    let Some(updater) = config.plugins.0.get("updater") else {
        return false;
    };
    let pubkey = updater.get("pubkey").and_then(|v| v.as_str()).unwrap_or("");
    let endpoints_ok = updater
        .get("endpoints")
        .and_then(|v| v.as_array())
        .map(|list| !list.is_empty())
        .unwrap_or(false);
    !pubkey.is_empty() && !pubkey.contains("REPLACE_WITH") && endpoints_ok
}

// ---------------------------------------------------------------------------
// Application entry point
// ---------------------------------------------------------------------------

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // `Alt + Space` opens/collapses the overlay from anywhere.
    let shortcut = Shortcut::new(Some(Modifiers::ALT), Code::Space);
    let shortcut_for_handler = shortcut.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, registered, event| {
                    if registered == &shortcut_for_handler
                        && event.state() == ShortcutState::Pressed
                    {
                        handle_shortcut_toggle(app);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            list_notes,
            create_note,
            update_note,
            set_note_status,
            delete_note,
            get_settings,
            set_setting,
            get_api_key_status,
            set_api_key,
            delete_api_key,
            ai_process_command,
            ai_test_connection,
            transcribe_audio,
            resize_pill,
        ])
        .setup(move |app| {
            // 1. Local SQLite database in WAL mode, under the OS app-data directory.
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            let db_path = data_dir.join("mochibar.db");
            let conn = db::open(&db_path)?;
            db::migrate(&conn)?;
            let settings = db::get_settings(&conn)?;
            app.manage(AppState {
                db_path: db_path.clone(),
            });

            // 2. Keep OS launch-at-login in sync with the saved preference.
            let launch_on_login = settings
                .get("autostart")
                .map(|value| value == "true")
                .unwrap_or(false);
            let autostart_result = if launch_on_login {
                app.autolaunch().enable()
            } else {
                app.autolaunch().disable()
            };
            if let Err(error) = autostart_result {
                eprintln!("[MochiBar] Could not sync launch-at-login: {error}");
            }

            // 3. System tray residence.
            setup_tray(app)?;

            // 4. Auto-updater (only when real signing keys are configured).
            if updater_is_configured(app.handle()) {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
            }

            // 5. Global shortcut (non-fatal if another app already owns Alt+Space).
            if let Err(error) = app.global_shortcut().register(shortcut) {
                eprintln!("[MochiBar] Could not register Alt+Space: {error}");
            }

            // 6. Anchor the pill at top-center; honour `show_pill_on_boot`.
            if let Some(window) = app.get_webview_window(PILL_LABEL) {
                let _ = resize_pill_internal(&window, PILL_IDLE_WIDTH, PILL_IDLE_HEIGHT);
                let show_on_boot = settings
                    .get("show_pill_on_boot")
                    .map(|value| value == "true")
                    .unwrap_or(true);
                if show_on_boot {
                    let _ = window.show();
                }
            }

            // 7. Dual-layer native notification daemon (boot digest + pre-deadline alerts).
            let scheduler_app = app.handle().clone();
            let scheduler_db = db_path.clone();
            tauri::async_runtime::spawn(async move {
                scheduler::run(scheduler_app, scheduler_db).await;
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the dashboard or pill only hides it; quit from the tray menu.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == DASHBOARD_LABEL || window.label() == PILL_LABEL {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running MochiBar");
}
