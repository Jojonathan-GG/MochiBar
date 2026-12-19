use chrono::{Datelike, NaiveDate, NaiveTime, Timelike};

pub const WEEKDAYS: [&str; 7] = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
];

pub const MONTHS: [&str; 12] = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
];

/// Formats a stored 24-hour `HH:mm` value as a strict 12-hour English time (`9:00 PM`).
pub fn format_time_12h(hhmm: &str) -> String {
    match NaiveTime::parse_from_str(hhmm.trim(), "%H:%M") {
        Ok(time) => {
            let hour = time.hour();
            let minute = time.minute();
            let period = if hour >= 12 { "PM" } else { "AM" };
            let hour12 = match hour % 12 {
                0 => 12,
                other => other,
            };
            format!("{hour12}:{minute:02} {period}")
        }
        Err(_) => hhmm.to_string(),
    }
}

/// Monday-first weekday name, e.g. `Saturday`.
pub fn weekday_name(date: NaiveDate) -> &'static str {
    WEEKDAYS[date.weekday().num_days_from_monday() as usize]
}

/// English month name, e.g. `December`.
pub fn month_name(date: NaiveDate) -> &'static str {
    MONTHS[date.month0() as usize]
}

/// e.g. `Sat, Dec 19`.
pub fn format_date_short(date: NaiveDate) -> String {
    format!(
        "{}, {} {}",
        &weekday_name(date)[..3],
        &month_name(date)[..3],
        date.day()
    )
}

/// `Today`, `Tomorrow`, `Yesterday`, or a short date relative to `today`.
pub fn format_relative_date(date: NaiveDate, today: NaiveDate) -> String {
    match (date - today).num_days() {
        0 => "Today".to_string(),
        1 => "Tomorrow".to_string(),
        -1 => "Yesterday".to_string(),
        _ => format_date_short(date),
    }
}

/// Human schedule label used in native toasts and confirmation bubbles.
pub fn format_due_label(date_iso: &str, time_24: Option<&str>, today_iso: &str) -> String {
    let date = NaiveDate::parse_from_str(date_iso, "%Y-%m-%d").ok();
    let today = NaiveDate::parse_from_str(today_iso, "%Y-%m-%d").ok();

    let date_part = match (date, today) {
        (Some(date), Some(today)) => format_relative_date(date, today),
        (Some(date), None) => format_date_short(date),
        _ => date_iso.to_string(),
    };

    let time_part = match time_24 {
        Some(value) if !value.trim().is_empty() => format_time_12h(value),
        _ => "Time not set".to_string(),
    };

    format!("{date_part}, {time_part}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_midnight_and_noon_correctly() {
        assert_eq!(format_time_12h("00:00"), "12:00 AM");
        assert_eq!(format_time_12h("00:30"), "12:30 AM");
        assert_eq!(format_time_12h("12:00"), "12:00 PM");
        assert_eq!(format_time_12h("21:00"), "9:00 PM");
        assert_eq!(format_time_12h("03:05"), "3:05 AM");
        assert_eq!(format_time_12h("23:59"), "11:59 PM");
    }

    #[test]
    fn formats_dates_in_english() {
        let date = NaiveDate::from_ymd_opt(2026, 12, 19).unwrap();
        assert_eq!(format_date_short(date), "Sat, Dec 19");
        assert_eq!(weekday_name(date), "Saturday");
        assert_eq!(month_name(date), "December");
    }

    #[test]
    fn formats_relative_dates() {
        let today = NaiveDate::from_ymd_opt(2026, 12, 19).unwrap();
        assert_eq!(
            format_relative_date(NaiveDate::from_ymd_opt(2026, 12, 19).unwrap(), today),
            "Today"
        );
        assert_eq!(
            format_relative_date(NaiveDate::from_ymd_opt(2026, 12, 20).unwrap(), today),
            "Tomorrow"
        );
        assert_eq!(
            format_relative_date(NaiveDate::from_ymd_opt(2026, 12, 18).unwrap(), today),
            "Yesterday"
        );
        assert_eq!(
            format_relative_date(NaiveDate::from_ymd_opt(2026, 12, 22).unwrap(), today),
            "Tue, Dec 22"
        );
    }

    #[test]
    fn formats_due_labels_with_optional_time() {
        assert_eq!(
            format_due_label("2026-12-19", Some("21:00"), "2026-12-19"),
            "Today, 9:00 PM"
        );
        assert_eq!(
            format_due_label("2026-12-20", None, "2026-12-19"),
            "Tomorrow, Time not set"
        );
        assert_eq!(
            format_due_label("2026-12-25", Some("09:30"), "2026-12-19"),
            "Fri, Dec 25, 9:30 AM"
        );
    }
}
