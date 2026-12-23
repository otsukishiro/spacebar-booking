import { RULES } from "./constants";
import { DAY, HOUR, MINUTE, atLocal, dateKey, formatDayShort, weekdayOf } from "./time";
import type {
  Booking,
  BookingRequest,
  BookingStatus,
  Customer,
  RuleContext,
  RuleViolation,
} from "./types";

/** Statuses that keep a room blocked (mirrors the database exclusion constraint). */
const HOLDING_STATUSES: readonly BookingStatus[] = [
  "pending_approval",
  "pending_deposit",
  "confirmed",
  "customer_confirmed",
  "checked_in",
  "completed",
];

export function holdsRoom(status: BookingStatus): boolean {
  return HOLDING_STATUSES.includes(status);
}

/** Number of no-shows inside the rolling window (default 90 days). */
export function noShowCount(customerId: string, bookings: Booking[], now: number): number {
  const since = now - RULES.noShowWindowDays * DAY;
  return bookings.filter(
    (b) => b.customerId === customerId && b.status === "no_show" && b.startAt > since && b.startAt <= now,
  ).length;
}

/** Any customer with 2 no-shows in 90 days needs staff review before a booking is accepted. */
export function isFlagged(customer: Customer, bookings: Booking[], now: number): boolean {
  return noShowCount(customer.id, bookings, now) >= RULES.noShowThreshold;
}

/** Last calendar day inside the 30-day booking window. */
export function lastBookableDate(now: number): string {
  return dateKey(now + RULES.maxAdvanceDays * DAY);
}

export type DayStatus = "open" | "closed_day" | "past" | "too_far";

/** Whether a whole calendar day can be booked at all. */
export function dayStatus(key: string, now: number): DayStatus {
  if (key < dateKey(now)) return "past";
  if (weekdayOf(key) === RULES.closedWeekday) return "closed_day";
  if (key > lastBookableDate(now)) return "too_far";
  return "open";
}

export function maxDurationFor(customer: Customer): number {
  return customer.type === "corporate" ? RULES.corporateMaxDurationMinutes : RULES.maxDurationMinutes;
}

/** Corporate bookings longer than 4 hours wait for the owner's approval. */
export function needsOwnerApproval(customer: Customer, durationMinutes: number): boolean {
  return customer.type === "corporate" && durationMinutes > RULES.maxDurationMinutes;
}

/**
 * Validates one booking request against every Hackathon #1 rule and returns all
 * violations (not just the first) so the UI can explain everything at once.
 */
export function validateRequest(
  request: BookingRequest,
  customer: Customer,
  ctx: RuleContext,
): RuleViolation[] {
  const { roomId, startAt, endAt } = request;
  const { bookings, ignoreBookingId } = ctx;
  // Lead time and the 30-day window count in whole minutes, like the clock on screen. Otherwise a slot
  // shown as free at 13:00:00 would be refused at 13:00:20.
  const now = Math.floor(ctx.now / MINUTE) * MINUTE;
  const out: RuleViolation[] = [];
  const add = (code: RuleViolation["code"], message: string) => out.push({ code, message });

  if (endAt <= startAt) {
    add("END_BEFORE_START", "เวลาสิ้นสุดต้องหลังเวลาเริ่ม");
    return out;
  }

  const startDay = dateKey(startAt);
  const dayStart = atLocal(startDay, 0);
  const startMin = (startAt - dayStart) / MINUTE;
  const endMin = (endAt - dayStart) / MINUTE;
  const duration = endMin - startMin;

  if (weekdayOf(startDay) === RULES.closedWeekday) {
    add("CLOSED_DAY", `ร้านปิดวันอาทิตย์ (เปิดจันทร์–เสาร์) จึงจอง ${formatDayShort(startDay)} ไม่ได้`);
  }

  if (endMin > 24 * 60) {
    add("CROSS_DAY", "การจองต้องเริ่มและจบในวันเดียวกัน");
  } else if (startMin < RULES.openMinutes || endMin > RULES.closeMinutes) {
    add("OUTSIDE_HOURS", "อยู่นอกเวลาทำการ (เปิด 08:00–20:00 น.)");
  }

  if (startMin % RULES.slotMinutes !== 0 || duration % RULES.slotMinutes !== 0) {
    add("BAD_SLOT", `เวลาต้องตรงรอบ ${RULES.slotMinutes} นาที (เช่น 10:00, 10:30)`);
  }
  if (duration < RULES.minDurationMinutes) {
    add("TOO_SHORT", `จองขั้นต่ำ ${RULES.minDurationMinutes / 60} ชั่วโมง`);
  }
  const maxDuration = maxDurationFor(customer);
  if (duration > maxDuration) {
    add(
      "TOO_LONG",
      customer.type === "corporate"
        ? `จองได้ไม่เกิน ${maxDuration / 60} ชั่วโมงต่อครั้ง`
        : `จองได้ไม่เกิน ${maxDuration / 60} ชั่วโมงต่อครั้ง (การจองที่ยาวกว่านี้สำหรับลูกค้าองค์กร)`,
    );
  }

  if (startAt < now + RULES.minLeadMinutes * MINUTE) {
    add("LEAD_TIME", `ต้องจองล่วงหน้าอย่างน้อย ${RULES.minLeadMinutes / 60} ชั่วโมง`);
  }
  if (startAt > now + RULES.maxAdvanceDays * DAY) {
    add(
      "TOO_FAR",
      `จองล่วงหน้าได้ไม่เกิน ${RULES.maxAdvanceDays} วัน (ถึง ${formatDayShort(lastBookableDate(now))})`,
    );
  }

  const bufferMs = RULES.bufferMinutes * MINUTE;
  for (const other of ctxBookingsInRoom(bookings, roomId, ignoreBookingId)) {
    if (startAt < other.endAt && other.startAt < endAt) {
      add("OVERLAP", "ช่วงเวลานี้มีการจองห้องนี้อยู่แล้ว");
      break;
    }
    if (startAt < other.endAt + bufferMs && other.startAt < endAt + bufferMs) {
      add("BUFFER_CLASH", `ต้องเว้น ${RULES.bufferMinutes} นาทีก่อน/หลังการจองอื่นเพื่อทำความสะอาดห้อง`);
      break;
    }
  }

  return out;
}

function ctxBookingsInRoom(bookings: Booking[], roomId: number, ignoreId?: string): Booking[] {
  return bookings.filter((b) => b.roomId === roomId && b.id !== ignoreId && holdsRoom(b.status));
}

export function hoursUntil(ms: number, now: number): number {
  return (ms - now) / HOUR;
}
