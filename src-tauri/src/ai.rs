use chrono::{DateTime, Datelike, Local};
use reqwest::StatusCode;
use serde::Serialize;
use serde_json::{json, Value};

use crate::db::AI_PROVIDERS;
use crate::error::{AppError, AppResult};
use crate::timefmt::{format_time_12h, month_name, weekday_name};

pub const TOOL_NAME: &str = "create_note_with_schedule";

pub const TOOL_DESCRIPTION: &str = "Creates a local note with a required due date and an optional time. Never invent or guess a time if the user did not specify one.";

/// Result of one AI turn. `arguments` is the raw JSON object returned by the model and
/// is validated in the frontend with Zod before it ever reaches SQLite.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum AiOutcome {
    ToolCall { name: String, arguments: Value },
    Message { text: String },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AiConfig {
    pub provider: String,
    pub endpoint: String,
    pub model: String,
}

pub fn default_endpoint(provider: &str) -> &'static str {
    match provider {
        "ollama" => "http://localhost:11434/v1/chat/completions",
        "openai" => "https://api.openai.com/v1/chat/completions",
        "gemini" => "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        "anthropic" => "https://api.anthropic.com/v1/messages",
        "openrouter" => "https://openrouter.ai/api/v1/chat/completions",
        _ => "",
    }
}

pub fn default_model(provider: &str) -> &'static str {
    match provider {
        "ollama" => "llama3.2",
        "openai" => "gpt-4o-mini",
        "gemini" => "gemini-2.5-flash",
        "anthropic" => "claude-sonnet-4-5",
        "openrouter" => "openai/gpt-4o-mini",
        _ => "",
    }
}

/// Providers that cannot work without a saved API key. Ollama is local and custom
/// endpoints may be self-hosted without authentication.
pub fn requires_api_key(provider: &str) -> bool {
    matches!(provider, "openai" | "gemini" | "anthropic" | "openrouter")
}

/// Fills in provider defaults for empty endpoint/model values and validates the result.
pub fn resolve_config(provider: &str, endpoint: &str, model: &str) -> AppResult<AiConfig> {
    if !AI_PROVIDERS.contains(&provider) {
        return Err(AppError::Validation(format!(
            "Unsupported AI provider: {provider}"
        )));
    }

    let endpoint = if endpoint.trim().is_empty() {
        default_endpoint(provider).to_string()
    } else {
        endpoint.trim().to_string()
    };
    if !(endpoint.starts_with("http://") || endpoint.starts_with("https://")) {
        return Err(AppError::Validation(
            "AI endpoint must start with http:// or https://. Add your endpoint in Dashboard → Settings."
                .into(),
        ));
    }

    let model = if model.trim().is_empty() {
        default_model(provider).to_string()
    } else {
        model.trim().to_string()
    };
    if model.is_empty() {
        return Err(AppError::Validation(
            "Model name cannot be empty. Set one in Dashboard → Settings.".into(),
        ));
    }

    Ok(AiConfig {
        provider: provider.to_string(),
        endpoint,
        model,
    })
}

/// JSON schema for the single allowed tool (matches `MOCHIBAR_PRODUCTION_BLUEPRINT.md` §5A).
pub fn tool_parameters() -> Value {
    json!({
        "type": "object",
        "properties": {
            "title": {
                "type": "string",
                "description": "Concise 3-6 word summary in English."
            },
            "content": {
                "type": "string",
                "description": "Full note content in English."
            },
            "due_date": {
                "type": "string",
                "description": "Resolved ISO date YYYY-MM-DD relative to today."
            },
            "due_time": {
                "type": ["string", "null"],
                "description": "24-hour HH:mm string (e.g., '21:00' for 9 PM, '03:00' for 3 AM). MUST be null if omitted."
            }
        },
        "required": ["title", "content", "due_date", "due_time"]
    })
}

fn tool_definition_openai() -> Value {
    json!({
        "type": "function",
        "function": {
            "name": TOOL_NAME,
            "description": TOOL_DESCRIPTION,
            "parameters": tool_parameters()
        }
    })
}

/// System prompt with the live local date/time so relative dates resolve correctly.
pub fn system_prompt(now: DateTime<Local>) -> String {
    let today = now.date_naive();
    let time24 = now.format("%H:%M").to_string();
    let time12 = format_time_12h(&time24);

    format!(
        "You are Mochi, the warm, concise assistant inside MochiBar — a cozy desktop notes overlay.\n\
         Current local date and time: {weekday}, {month} {day}, {year} at {time12} ({time24}).\n\
         Today's ISO date is {today_iso}.\n\n\
         Rules:\n\
         - Always reply in English, warmly and briefly (at most two short sentences).\n\
         - When the user asks to remember, note, remind, schedule, or plan anything that has a date, you MUST call the tool `{tool}`.\n\
         - Resolve relative dates (\"today\", \"tomorrow\", \"next Friday\") against the current local date above.\n\
         - due_date is required and must be a real calendar date in YYYY-MM-DD format.\n\
         - due_time is a 24-hour HH:mm string, or null when the user did not state a time. NEVER guess, assume, or invent a time. If the user only gives a date, due_time MUST be null.\n\
         - If the user gives only a time without a date, use today's date (or tomorrow if that time has already passed today).\n\
         - Convert 12-hour times: 12 AM = 00:00, 12 PM = 12:00, 9 PM = 21:00.\n\
         - title: a concise 3-6 word English summary. content: the full note text in English.\n\
         - If the message is a question or casual chat with no note to save, do not call the tool; answer briefly.\n\
         - Never claim a note was saved unless you called the tool.",
        weekday = weekday_name(today),
        month = month_name(today),
        day = now.day(),
        year = now.year(),
        time12 = time12,
        time24 = time24,
        today_iso = today.format("%Y-%m-%d"),
        tool = TOOL_NAME
    )
}

fn network_error_message(provider: &str, endpoint: &str, error: &reqwest::Error) -> String {
    if error.is_timeout() {
        return format!("The request to {provider} timed out. Check your connection and try again.");
    }
    if provider == "ollama" {
        return format!(
            "Couldn't reach Ollama at {endpoint}. Make sure it is running (`ollama serve`) and that the endpoint is correct."
        );
    }
    format!(
        "Couldn't reach {provider}. Check your internet connection and the API endpoint in Dashboard → Settings."
    )
}

fn http_error_message(provider: &str, status: StatusCode, body: &str) -> String {
    let detail = serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|value| {
            value
                .pointer("/error/message")
                .or_else(|| value.get("message"))
                .or_else(|| value.get("error"))
                .and_then(Value::as_str)
                .map(str::to_string)
        })
        .unwrap_or_else(|| {
            let trimmed = body.trim();
            if trimmed.is_empty() {
                String::new()
            } else {
                trimmed.chars().take(200).collect()
            }
        });
    let details = if detail.is_empty() {
        String::new()
    } else {
        format!(" Details: {detail}")
    };

    match status.as_u16() {
        401 | 403 => format!(
            "{provider} rejected the API key. Update it in Dashboard → Settings.{details}"
        ),
        404 => format!(
            "{provider} couldn't find that endpoint or model. Check the endpoint and model name in Dashboard → Settings.{details}"
        ),
        429 => format!("{provider} rate limit reached. Wait a moment and try again."),
        400 | 422 => format!("{provider} didn't accept the request.{details}"),
        500..=599 => format!(
            "{provider} is having trouble right now (HTTP {}). Try again shortly.",
            status.as_u16()
        ),
        code => format!(
            "{provider} returned HTTP {code}.{}",
            if details.is_empty() {
                " Try again shortly.".to_string()
            } else {
                details
            }
        ),
    }
}

async fn send_request(
    client: &reqwest::Client,
    cfg: &AiConfig,
    api_key: Option<&str>,
    system: &str,
    user_text: &str,
    include_tools: bool,
    now: DateTime<Local>,
) -> AppResult<Value> {
    let provider = cfg.provider.as_str();
    let is_anthropic = provider == "anthropic";

    let request = if is_anthropic {
        let mut body = json!({
            "model": cfg.model,
            "max_tokens": 512,
            "system": system,
            "messages": [{ "role": "user", "content": user_text }],
            "temperature": 0.2
        });
        if include_tools {
            body["tools"] = json!([{
                "name": TOOL_NAME,
                "description": TOOL_DESCRIPTION,
                "input_schema": tool_parameters()
            }]);
        }
        client
            .post(&cfg.endpoint)
            .header("x-api-key", api_key.unwrap_or(""))
            .header("anthropic-version", "2023-06-01")
            .json(&body)
    } else {
        let mut body = json!({
            "model": cfg.model,
            "messages": [
                { "role": "system", "content": system },
                { "role": "user", "content": user_text }
            ],
            "temperature": 0.2,
            "stream": false
        });
        if include_tools {
            body["tools"] = json!([tool_definition_openai()]);
            body["tool_choice"] = json!("auto");
        }
        let mut builder = client.post(&cfg.endpoint).json(&body);
        if provider != "ollama" {
            if let Some(key) = api_key.filter(|k| !k.is_empty()) {
                builder = builder.bearer_auth(key);
            }
        }
        if provider == "openrouter" {
            builder = builder
                .header("HTTP-Referer", "https://github.com/Jojonathan-GG/MochiBar")
                .header("X-Title", "MochiBar");
        }
        builder
    };

    let response = request
        .header("accept", "application/json")
        .send()
        .await
        .map_err(|e| AppError::Ai(network_error_message(provider, &cfg.endpoint, &e)))?;

    let status = response.status();
    let text = response
        .text()
        .await
        .map_err(|e| AppError::Ai(format!("Could not read the {provider} response: {e}")))?;

    if !status.is_success() {
        return Err(AppError::Ai(http_error_message(provider, status, &text)));
    }

    let value: Value = serde_json::from_str(&text).map_err(|_| {
        AppError::Ai(format!(
            "{provider} returned a response MochiBar could not understand."
        ))
    })?;

    // Some gateways return HTTP 200 with an error payload and no result.
    if value.get("choices").is_none() && value.get("content").is_none() {
        if let Some(message) = value.pointer("/error/message").and_then(Value::as_str) {
            return Err(AppError::Ai(format!("{provider} reported an error: {message}")));
        }
    }

    let _ = now; // reserved for future prompt-aware request features
    Ok(value)
}

fn content_to_text(content: Option<&Value>) -> String {
    match content {
        Some(Value::String(text)) => text.clone(),
        Some(Value::Array(parts)) => parts
            .iter()
            .filter_map(|part| match part {
                Value::String(text) => Some(text.as_str()),
                _ => part.get("text").and_then(Value::as_str),
            })
            .collect::<Vec<_>>()
            .join(""),
        _ => String::new(),
    }
}

fn tool_call_outcome(name: String, raw_arguments: Value) -> AppResult<AiOutcome> {
    if name != TOOL_NAME {
        return Err(AppError::Ai(format!(
            "The assistant tried to use an unsupported action ({name}). Nothing was saved."
        )));
    }

    let arguments = match raw_arguments {
        Value::String(serialized) => {
            let trimmed = serialized.trim();
            if trimmed.is_empty() {
                return Err(AppError::Ai(
                    "The assistant returned empty note details. Nothing was saved.".into(),
                ));
            }
            serde_json::from_str::<Value>(trimmed).map_err(|_| {
                AppError::Ai("The assistant returned malformed note details. Nothing was saved.".into())
            })?
        }
        other => other,
    };

    if !arguments.is_object() {
        return Err(AppError::Ai(
            "The assistant returned malformed note details. Nothing was saved.".into(),
        ));
    }

    Ok(AiOutcome::ToolCall { name, arguments })
}

fn message_outcome(text: &str) -> AppResult<AiOutcome> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err(AppError::Ai(
            "The assistant returned an empty response. Try rephrasing your command.".into(),
        ));
    }
    Ok(AiOutcome::Message {
        text: trimmed.to_string(),
    })
}

/// Converts a raw provider response into either a validated-shape tool call or a chat message.
pub fn parse_outcome(value: &Value, provider: &str) -> AppResult<AiOutcome> {
    if provider == "anthropic" {
        let blocks = value
            .get("content")
            .and_then(Value::as_array)
            .ok_or_else(|| AppError::Ai("Anthropic returned an unexpected response.".into()))?;

        for block in blocks {
            if block.get("type").and_then(Value::as_str) == Some("tool_use") {
                let name = block
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                let input = block.get("input").cloned().unwrap_or(Value::Null);
                return tool_call_outcome(name, input);
            }
        }

        let text = blocks
            .iter()
            .filter(|block| block.get("type").and_then(Value::as_str) == Some("text"))
            .filter_map(|block| block.get("text").and_then(Value::as_str))
            .collect::<Vec<_>>()
            .join("\n");
        return message_outcome(&text);
    }

    // OpenAI-compatible shape, also tolerating Ollama's native /api/chat envelope.
    let message = value
        .pointer("/choices/0/message")
        .or_else(|| value.get("message"))
        .ok_or_else(|| AppError::Ai(format!("{provider} returned an unexpected response.")))?;

    if let Some(tool_calls) = message.get("tool_calls").and_then(Value::as_array) {
        if let Some(first) = tool_calls.first() {
            let name = first
                .pointer("/function/name")
                .and_then(Value::as_str)
                .or_else(|| first.get("name").and_then(Value::as_str))
                .unwrap_or("")
                .to_string();
            let raw_args = first
                .pointer("/function/arguments")
                .or_else(|| first.get("arguments"))
                .cloned()
                .unwrap_or(Value::Null);
            return tool_call_outcome(name, raw_args);
        }
    }

    if let Some(function_call) = message.get("function_call") {
        let name = function_call
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let raw_args = function_call
            .get("arguments")
            .cloned()
            .unwrap_or(Value::Null);
        return tool_call_outcome(name, raw_args);
    }

    let text = content_to_text(message.get("content"));
    message_outcome(&text)
}

pub async fn process_command(
    client: &reqwest::Client,
    cfg: &AiConfig,
    api_key: Option<&str>,
    user_text: &str,
    now: DateTime<Local>,
) -> AppResult<AiOutcome> {
    let system = system_prompt(now);
    let value = send_request(client, cfg, api_key, &system, user_text, true, now).await?;
    parse_outcome(&value, &cfg.provider)
}

pub async fn test_connection(
    client: &reqwest::Client,
    cfg: &AiConfig,
    api_key: Option<&str>,
    now: DateTime<Local>,
) -> AppResult<String> {
    let system = "You are a connectivity test for MochiBar. Reply with a short friendly greeting only.";
    let value = send_request(
        client,
        cfg,
        api_key,
        system,
        "Say hello to confirm the connection works.",
        false,
        now,
    )
    .await?;

    let text = if cfg.provider == "anthropic" {
        value
            .get("content")
            .and_then(Value::as_array)
            .map(|blocks| {
                blocks
                    .iter()
                    .filter_map(|block| block.get("text").and_then(Value::as_str))
                    .collect::<Vec<_>>()
                    .join(" ")
            })
            .unwrap_or_default()
    } else {
        content_to_text(
            value
                .pointer("/choices/0/message")
                .or_else(|| value.get("message"))
                .and_then(|message| message.get("content")),
        )
    };

    let trimmed = text.trim();
    if trimmed.is_empty() {
        Ok("Connected successfully.".to_string())
    } else {
        Ok(trimmed.chars().take(160).collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn fixed_now() -> DateTime<Local> {
        Local
            .with_ymd_and_hms(2026, 12, 19, 14, 5, 0)
            .single()
            .unwrap()
    }

    #[test]
    fn tool_schema_has_all_required_fields_including_nullable_time() {
        let schema = tool_parameters();
        let required = schema["required"].as_array().unwrap();
        for key in ["title", "content", "due_date", "due_time"] {
            assert!(required.iter().any(|v| v == key), "{key} must be required");
        }
        assert_eq!(schema["properties"]["due_time"]["type"], json!(["string", "null"]));
        assert!(schema["properties"]["title"]["description"]
            .as_str()
            .unwrap()
            .contains("3-6 word"));
    }

    #[test]
    fn system_prompt_contains_rules_and_current_date() {
        let prompt = system_prompt(fixed_now());
        assert!(prompt.contains("2026-12-19"));
        assert!(prompt.contains("Saturday, December 19, 2026"));
        assert!(prompt.contains("2:05 PM"));
        assert!(prompt.contains("create_note_with_schedule"));
        assert!(prompt.contains("NEVER guess, assume, or invent a time"));
        assert!(prompt.contains("MUST be null"));
    }

    #[test]
    fn parses_openai_tool_call_with_stringified_arguments() {
        let response = json!({
            "choices": [{
                "message": {
                    "role": "assistant",
                    "content": null,
                    "tool_calls": [{
                        "id": "call_1",
                        "type": "function",
                        "function": {
                            "name": "create_note_with_schedule",
                            "arguments": "{\"title\":\"Call Mom\",\"content\":\"Ask about dinner\",\"due_date\":\"2026-12-20\",\"due_time\":\"18:00\"}"
                        }
                    }]
                }
            }]
        });
        let outcome = parse_outcome(&response, "openai").unwrap();
        match outcome {
            AiOutcome::ToolCall { name, arguments } => {
                assert_eq!(name, "create_note_with_schedule");
                assert_eq!(arguments["due_time"], "18:00");
                assert_eq!(arguments["due_date"], "2026-12-20");
            }
            other => panic!("unexpected outcome: {other:?}"),
        }
    }

    #[test]
    fn parses_tool_call_with_object_arguments_and_null_time() {
        let response = json!({
            "choices": [{
                "message": {
                    "tool_calls": [{
                        "type": "function",
                        "function": {
                            "name": "create_note_with_schedule",
                            "arguments": {
                                "title": "Buy milk",
                                "content": "Pick up oat milk",
                                "due_date": "2026-12-20",
                                "due_time": null
                            }
                        }
                    }]
                }
            }]
        });
        let outcome = parse_outcome(&response, "ollama").unwrap();
        match outcome {
            AiOutcome::ToolCall { arguments, .. } => {
                assert!(arguments["due_time"].is_null());
                assert!(arguments.get("due_time").is_some());
            }
            other => panic!("unexpected outcome: {other:?}"),
        }
    }

    #[test]
    fn parses_plain_text_message_and_content_parts() {
        let response = json!({
            "choices": [{ "message": { "role": "assistant", "content": "  Hello there!  " } }]
        });
        assert_eq!(
            parse_outcome(&response, "openai").unwrap(),
            AiOutcome::Message { text: "Hello there!".into() }
        );

        let parts = json!({
            "choices": [{ "message": { "content": [{ "type": "text", "text": "Part A " }, { "type": "text", "text": "Part B" }] } }]
        });
        assert_eq!(
            parse_outcome(&parts, "gemini").unwrap(),
            AiOutcome::Message { text: "Part A Part B".into() }
        );
    }

    #[test]
    fn tolerant_of_ollama_native_chat_envelope() {
        let response = json!({
            "model": "llama3.2",
            "message": { "role": "assistant", "content": "Sure thing!" }
        });
        assert_eq!(
            parse_outcome(&response, "ollama").unwrap(),
            AiOutcome::Message { text: "Sure thing!".into() }
        );
    }

    #[test]
    fn rejects_unsupported_tool_malformed_arguments_and_empty_content() {
        let wrong_tool = json!({
            "choices": [{ "message": { "tool_calls": [{ "function": { "name": "delete_everything", "arguments": "{}" } }] } }]
        });
        assert!(parse_outcome(&wrong_tool, "openai").unwrap_err().to_string().contains("unsupported action"));

        let malformed = json!({
            "choices": [{ "message": { "tool_calls": [{ "function": { "name": "create_note_with_schedule", "arguments": "{not json" } }] } }]
        });
        assert!(parse_outcome(&malformed, "openai").unwrap_err().to_string().contains("malformed"));

        let non_object = json!({
            "choices": [{ "message": { "tool_calls": [{ "function": { "name": "create_note_with_schedule", "arguments": "[1,2,3]" } }] } }]
        });
        assert!(parse_outcome(&non_object, "openai").is_err());

        let empty = json!({ "choices": [{ "message": { "content": "   " } }] });
        assert!(parse_outcome(&empty, "openai").unwrap_err().to_string().contains("empty response"));

        let unexpected = json!({ "foo": "bar" });
        assert!(parse_outcome(&unexpected, "openai").unwrap_err().to_string().contains("unexpected response"));
    }

    #[test]
    fn parses_anthropic_tool_use_and_text_blocks() {
        let tool = json!({
            "id": "msg_1",
            "type": "message",
            "role": "assistant",
            "content": [
                { "type": "text", "text": "Saving that now." },
                { "type": "tool_use", "id": "toolu_1", "name": "create_note_with_schedule", "input": {
                    "title": "Dentist appointment",
                    "content": "Friday at 10 AM",
                    "due_date": "2026-12-25",
                    "due_time": "10:00"
                } }
            ],
            "stop_reason": "tool_use"
        });
        match parse_outcome(&tool, "anthropic").unwrap() {
            AiOutcome::ToolCall { name, arguments } => {
                assert_eq!(name, "create_note_with_schedule");
                assert_eq!(arguments["due_time"], "10:00");
            }
            other => panic!("unexpected outcome: {other:?}"),
        }

        let text = json!({
            "content": [{ "type": "text", "text": "Hello " }, { "type": "text", "text": "friend!" }]
        });
        assert_eq!(
            parse_outcome(&text, "anthropic").unwrap(),
            AiOutcome::Message { text: "Hello \nfriend!".into() }
        );

        let bad = json!({ "content": [{ "type": "text", "text": "  " }] });
        assert!(parse_outcome(&bad, "anthropic").is_err());
    }

    #[test]
    fn resolve_config_applies_defaults_and_rejects_invalid_values() {
        let cfg = resolve_config("ollama", "", "").unwrap();
        assert_eq!(cfg.endpoint, "http://localhost:11434/v1/chat/completions");
        assert_eq!(cfg.model, "llama3.2");

        let custom = resolve_config("custom", " http://192.168.1.5:8000/v1/chat/completions ", " my-model ").unwrap();
        assert_eq!(custom.endpoint, "http://192.168.1.5:8000/v1/chat/completions");
        assert_eq!(custom.model, "my-model");

        assert!(resolve_config("custom", "", "model").is_err());
        assert!(resolve_config("openai", "ftp://example.com", "gpt").is_err());
        assert!(resolve_config("unknown", "https://example.com", "m").is_err());
        assert!(resolve_config("anthropic", "", " ").is_ok()); // empty model falls back to default
        assert!(resolve_config("custom", "https://example.com", " ").is_err());
    }

    #[test]
    fn api_key_requirements_match_providers() {
        assert!(requires_api_key("openai"));
        assert!(requires_api_key("gemini"));
        assert!(requires_api_key("anthropic"));
        assert!(requires_api_key("openrouter"));
        assert!(!requires_api_key("ollama"));
        assert!(!requires_api_key("custom"));
    }

    #[test]
    fn http_errors_are_translated_into_friendly_messages() {
        let body = r#"{"error":{"message":"Incorrect API key provided"}}"#;
        let msg = http_error_message("openai", StatusCode::UNAUTHORIZED, body);
        assert!(msg.contains("rejected the API key"));
        assert!(msg.contains("Incorrect API key provided"));

        let msg = http_error_message("ollama", StatusCode::NOT_FOUND, r#"{"error":"model 'x' not found"}"#);
        assert!(msg.contains("couldn't find that endpoint or model"));
        assert!(msg.contains("model 'x' not found"));

        let msg = http_error_message("gemini", StatusCode::TOO_MANY_REQUESTS, "");
        assert!(msg.contains("rate limit"));

        let msg = http_error_message("openai", StatusCode::BAD_GATEWAY, "upstream down");
        assert!(msg.contains("HTTP 502"));
    }
}
