import { ROOMS, RULES } from "./constants";
import { validateRequest } from "./rules";
import { MINUTE, addDays, atLocal, dateKey } from "./time";
import type { Customer, RuleCode, RuleContext } from "./types";

export type SlotReason = "booked" | "buffer" | "closing" | "too_soon" | "too_far";

export interface Slot {
  startAt: number;
  endAt: number;
  available: boolean;
  reason?: SlotReason;
}

const REASON_BY_CODE: Partial<Record<RuleCode, SlotReason>> = {
  OVERLAP: "booked",
  BUFFER_CLASH: "buffer",
  OUTSIDE_HOURS: "closing",
  LEAD_TIME: "too_soon",
  TOO_FAR: "too_far",
};

export const SLOT_REASON_TEXT: Record<SlotReason, string> = {
  booked: "มีการจองแล้ว",
  buffer: "เว้นเวลาทำความสะอาด",
  closing: "เกินเวลาปิดร้าน",
  too_soon: "ต้องจองล่วงหน้า 1 ชม.",
  too_far: "เกิน 30 วัน",
};

/** Short enough to print inside a slot, so touch users see the reason without a tooltip. */
export const SLOT_REASON_SHORT: Record<SlotReason, string> = {
  booked: "ติดจอง",
  buffer: "พักห้อง",
  closing: "ใกล้ปิด",
  too_soon: "ไม่ทัน",
  too_far: "ไกลไป",
};

/** Every start time of the day (08:00, 08:30 … 19:30). */
export function slotStarts(day: string): number[] {
  const first = atLocal(day, 0) + RULES.openMinutes * MINUTE;
  const last = atLocal(day, 0) + (RULES.closeMinutes - RULES.slotMinutes) * MINUTE;
  const out: number[] = [];
  for (let t = first; t <= last; t += RULES.slotMinutes * MINUTE) out.push(t);
  return out;
}

/** Start times for one room on one day, each marked available or not (with the reason). */
export function slotsForRoom(
  roomId: number,
  day: string,
  durationMinutes: number,
  customer: Customer,
  ctx: RuleContext,
): Slot[] {
  return slotStarts(day).map((startAt) => {
    const endAt = startAt + durationMinutes * MINUTE;
    const violations = validateRequest({ roomId, startAt, endAt }, customer, ctx);
    if (violations.length === 0) return { startAt, endAt, available: true };
    const reason = violations.map((v) => REASON_BY_CODE[v.code]).find(Boolean) ?? "booked";
    return { startAt, endAt, available: false, reason };
  });
}

export function countAvailable(slots: Slot[]): number {
  return slots.filter((s) => s.available).length;
}

/** The first day, from today on, with a start time this customer can book in any room. Today if there is none. */
export function firstBookableDay(durationMinutes: number, customer: Customer, ctx: RuleContext): string {
  const today = dateKey(ctx.now);
  for (let i = 0; i <= RULES.maxAdvanceDays; i++) {
    const day = addDays(today, i);
    if (ROOMS.some((room) => slotsForRoom(room.id, day, durationMinutes, customer, ctx).some((s) => s.available))) return day;
  }
  return today;
}
