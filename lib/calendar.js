// Standalone helpers for "Add to Calendar" — building a plain ICS file and a
// Google Calendar "quick add" URL from an extracted event. No external
// library, matching every other lib/*.js file in this extension. Shared
// between background.js (service worker) and windows/add-calendar-event.js
// (loaded via a plain <script> tag in each), same convention as
// lib/docx-writer.js's docxFormatJobDate etc.

// Escapes text for use inside an ICS SUMMARY/LOCATION/DESCRIPTION value, per
// RFC 5545 §3.3.11: backslash, semicolon, and comma are escaped, and literal
// newlines become the two-character sequence "\n". Order matters — backslash
// must be escaped first, or the escaping of the other characters would
// itself get re-escaped.
function icsEscape(text) {
  return String(text || "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

function icsPad2(n) {
  return String(n).padStart(2, "0");
}

// "YYYY-MM-DD" -> "YYYYMMDD"
function icsDateDigits(dateStr) {
  return (dateStr || "").replace(/-/g, "");
}

// One calendar day after "YYYY-MM-DD", as "YYYYMMDD" — ICS all-day events use
// an exclusive end date, so DTEND must be the day *after* the event actually
// ends. Uses a UTC-anchored Date purely as a calendar (not a timezone-aware
// instant) so month/year rollover (e.g. the last day of a month) is handled
// correctly by the platform instead of by hand.
function icsNextDayDigits(dateStr) {
  const [y, m, d] = (dateStr || "").split("-").map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + 1);
  return `${dt.getUTCFullYear()}${icsPad2(dt.getUTCMonth() + 1)}${icsPad2(dt.getUTCDate())}`;
}

// Adds `minutesToAdd` to a floating "HH:MM" time via plain integer
// arithmetic — deliberately NOT via a Date object, which would silently
// attach a timezone to what is meant to stay a floating (timezone-less)
// local time. Returns { time, daysAdded } rather than just wrapping the
// clock back to the same day: a start time like 23:30 + a default 1-hour
// duration must land on the *next* calendar day (00:30), not silently wrap
// to 00:30 on the *same* day — the latter would put DTEND before DTSTART,
// an invalid interval most calendar apps reject or mangle.
function icsAddMinutes(timeStr, minutesToAdd) {
  const [h, m] = (timeStr || "0:0").split(":").map((n) => parseInt(n, 10));
  const totalRaw = (h || 0) * 60 + (m || 0) + minutesToAdd;
  const daysAdded = Math.floor(totalRaw / (24 * 60));
  const total = ((totalRaw % (24 * 60)) + 24 * 60) % (24 * 60);
  return { time: `${icsPad2(Math.floor(total / 60))}:${icsPad2(total % 60)}`, daysAdded };
}

// "HH:MM" -> "HHMMSS" (floating local time, seconds always :00).
function icsTimeCompact(timeStr) {
  const [h, m] = (timeStr || "0:0").split(":").map((n) => parseInt(n, 10));
  return `${icsPad2(h || 0)}${icsPad2(m || 0)}00`;
}

function icsNowUtcStamp() {
  const d = new Date();
  return (
    `${d.getUTCFullYear()}${icsPad2(d.getUTCMonth() + 1)}${icsPad2(d.getUTCDate())}` +
    `T${icsPad2(d.getUTCHours())}${icsPad2(d.getUTCMinutes())}${icsPad2(d.getUTCSeconds())}Z`
  );
}

function icsUid() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

// Computes the end date+time digits for a timed event, given a possibly-
// missing endTime (defaults to start + 1 hour). Shared by buildIcsFile and
// buildGoogleCalendarUrl so both agree on the same day-rollover behavior —
// a start time close to midnight with a defaulted end must land on the
// *next* calendar day, not wrap back to an earlier clock time on the same
// day (which would make the end precede the start).
function icsComputeEnd(date, startTime, endTime) {
  const dateDigits = icsDateDigits(date);
  if (endTime) return { dateDigits, timeCompact: icsTimeCompact(endTime) };
  const { time, daysAdded } = icsAddMinutes(startTime, 60);
  return { dateDigits: daysAdded > 0 ? icsNextDayDigits(date) : dateDigits, timeCompact: icsTimeCompact(time) };
}

// event: {title, date, startTime, endTime, location, notes} — date is
// "YYYY-MM-DD"; startTime/endTime are "HH:MM" (24-hour) or "" for an all-day
// event. Returns a plain ICS text string (CRLF line endings, per spec).
function buildIcsFile(event) {
  const title = (event && event.title) || "Event";
  const date = (event && event.date) || "";
  const startTime = (event && event.startTime) || "";
  const endTime = (event && event.endTime) || "";
  const location = (event && event.location) || "";
  const notes = (event && event.notes) || "";

  let dtStartLine;
  let dtEndLine;
  if (!startTime) {
    dtStartLine = `DTSTART;VALUE=DATE:${icsDateDigits(date)}`;
    dtEndLine = `DTEND;VALUE=DATE:${icsNextDayDigits(date)}`;
  } else {
    const dateDigits = icsDateDigits(date);
    const end = icsComputeEnd(date, startTime, endTime);
    dtStartLine = `DTSTART:${dateDigits}T${icsTimeCompact(startTime)}`;
    dtEndLine = `DTEND:${end.dateDigits}T${end.timeCompact}`;
  }

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CV AutoFill//Add to Calendar//EN",
    "BEGIN:VEVENT",
    `UID:${icsUid()}@cv-autofill`,
    `DTSTAMP:${icsNowUtcStamp()}`,
    dtStartLine,
    dtEndLine,
    `SUMMARY:${icsEscape(title)}`,
    `LOCATION:${icsEscape(location)}`,
    `DESCRIPTION:${icsEscape(notes)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n") + "\r\n";
}

// Same event shape as buildIcsFile — returns a Google Calendar "quick add"
// URL using the same floating-local-time / default-1-hour-duration /
// all-day-plus-one-day rules as the ICS file above, so both destinations
// agree on what the event actually is.
function buildGoogleCalendarUrl(event) {
  const title = (event && event.title) || "Event";
  const date = (event && event.date) || "";
  const startTime = (event && event.startTime) || "";
  const endTime = (event && event.endTime) || "";
  const location = (event && event.location) || "";
  const notes = (event && event.notes) || "";

  let dates;
  if (!startTime) {
    dates = `${icsDateDigits(date)}/${icsNextDayDigits(date)}`;
  } else {
    const dateDigits = icsDateDigits(date);
    const end = icsComputeEnd(date, startTime, endTime);
    dates = `${dateDigits}T${icsTimeCompact(startTime)}/${end.dateDigits}T${end.timeCompact}`;
  }

  const qs =
    `action=TEMPLATE` +
    `&text=${encodeURIComponent(title)}` +
    `&dates=${dates}` +
    `&details=${encodeURIComponent(notes)}` +
    `&location=${encodeURIComponent(location)}`;
  return `https://calendar.google.com/calendar/render?${qs}`;
}

if (typeof self !== "undefined") {
  self.buildIcsFile = buildIcsFile;
  self.buildGoogleCalendarUrl = buildGoogleCalendarUrl;
}
