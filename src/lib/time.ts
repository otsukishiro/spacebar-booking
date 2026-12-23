/**
 * All shop times are Asia/Bangkok (UTC+7, no daylight saving).
 * Instants are epoch milliseconds; "local" parts are computed with a fixed offset,
 * so results are identical in every browser time zone and in tests.
 */
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
const BKK_OFFSET = 7 * HOUR;

export interface LocalParts {
  year: number;
  month: number; // 1–12
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0 = Sunday
}

export function localParts(ms: number): LocalParts {
  const d = new Date(ms + BKK_OFFSET);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    weekday: d.getUTCDay(),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" of the Bangkok calendar day containing `ms`. */
export function dateKey(ms: number): string {
  const p = localParts(ms);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Epoch ms of `HH:mm` on Bangkok day `key`. */
export function atLocal(key: string, hour: number, minute = 0): number {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d, hour, minute) - BKK_OFFSET;
}

export function addDays(key: string, days: number): string {
  return dateKey(atLocal(key, 12) + days * DAY);
}

export function weekdayOf(key: string): number {
  return localParts(atLocal(key, 12)).weekday;
}

export function minutesOfDay(ms: number): number {
  const p = localParts(ms);
  return p.hour * 60 + p.minute;
}

export function parseTimeInput(value: string): { hour: number; minute: number } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

const WEEKDAYS_SHORT = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const WEEKDAYS_LONG = ["วันอาทิตย์", "วันจันทร์", "วันอังคาร", "วันพุธ", "วันพฤหัสบดี", "วันศุกร์", "วันเสาร์"];
const MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

export function weekdayShort(key: string): string {
  return WEEKDAYS_SHORT[weekdayOf(key)];
}

export function weekdayLong(key: string): string {
  return WEEKDAYS_LONG[weekdayOf(key)];
}

/** "อ. 5 ม.ค." */
export function formatDayShort(key: string): string {
  const p = localParts(atLocal(key, 12));
  return `${WEEKDAYS_SHORT[p.weekday]} ${p.day} ${MONTHS_SHORT[p.month - 1]}`;
}

/** "วันอังคาร 5 ม.ค. 2570" (Buddhist era). */
export function formatDayLong(key: string): string {
  const p = localParts(atLocal(key, 12));
  return `${WEEKDAYS_LONG[p.weekday]} ${p.day} ${MONTHS_SHORT[p.month - 1]} ${p.year + 543}`;
}

export function formatClock(ms: number): string {
  const p = localParts(ms);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

export function formatRange(startAt: number, endAt: number): string {
  return `${formatClock(startAt)}–${formatClock(endAt)}`;
}

/** "อ. 5 ม.ค. · 10:00–12:00" */
export function formatBookingWhen(startAt: number, endAt: number): string {
  return `${formatDayShort(dateKey(startAt))} · ${formatRange(startAt, endAt)}`;
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (m === 0) return `${h} ชม.`;
  return h === 0 ? `${m} นาที` : `${h} ชม. ${m} นาที`;
}

/** "mm:ss" countdown, never negative. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}
