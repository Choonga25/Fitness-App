/**
 * iCalendar (.ics) files (RFC 5545) for calendar export (§21, §22).
 *
 * Events are written with a TZID so repeating times keep the same local
 * time across daylight saving, and with an optional alarm.
 */
import type { IsoDate } from "./dates";

export interface IcsEvent {
  uid: string;
  summary: string;
  description?: string;
  /** Local start date and "HH:MM" time in `timezone`; no time means an all-day event. */
  date: IsoDate;
  time: string | null;
  durationMinutes?: number;
  /** RRULE body, e.g. "FREQ=DAILY;INTERVAL=3". */
  rrule?: string;
  /** Minutes before the start to alert, or null for no alarm. */
  alarmMinutesBefore?: number | null;
}

/** Escape text for an iCalendar value. */
export function icsEscape(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Fold lines longer than 75 octets, as the format requires. */
export function icsFold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      len = 0;
    }
    cur += ch;
    len += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const compactDate = (d: IsoDate) => d.replace(/-/g, "");
const compactTime = (t: string) => `${t.replace(":", "")}00`;

/** A whole calendar file. `stamp` is the creation time (ISO instant). */
export function buildIcs(events: readonly IcsEvent[], timezone: string, stamp: string, prodId: string): string {
  const dtstamp = stamp.replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${icsEscape(prodId)}//EN`, "CALSCALE:GREGORIAN"];
  for (const e of events) {
    lines.push("BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${dtstamp}`, `SUMMARY:${icsEscape(e.summary)}`);
    if (e.description) lines.push(`DESCRIPTION:${icsEscape(e.description)}`);
    if (e.time) {
      lines.push(`DTSTART;TZID=${timezone}:${compactDate(e.date)}T${compactTime(e.time)}`);
      lines.push(`DURATION:PT${e.durationMinutes ?? 15}M`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${compactDate(e.date)}`);
    }
    if (e.rrule) lines.push(`RRULE:${e.rrule}`);
    if (e.alarmMinutesBefore !== undefined && e.alarmMinutesBefore !== null) {
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${icsEscape(e.summary)}`,
        `TRIGGER:-PT${e.alarmMinutesBefore}M`,
        "END:VALARM",
      );
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(icsFold).join("\r\n") + "\r\n";
}
