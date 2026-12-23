import { RULES } from "./constants";
import { quote } from "./pricing";
import { isFlagged, needsOwnerApproval, validateRequest } from "./rules";
import { MINUTE, formatBookingWhen, formatClock, formatRange } from "./time";
import type {
  Actor,
  Booking,
  BookingRequest,
  BookingStatus,
  Customer,
  DepositStatus,
  RuleViolation,
} from "./types";

export type BookingEvent =
  | { type: "submit_slip" }
  | { type: "verify_slip"; valid: boolean }
  | { type: "approve"; approve: boolean }
  | { type: "customer_confirm" }
  | { type: "check_in" }
  | { type: "complete" }
  | { type: "no_show" }
  | { type: "cancel" }
  | { type: "waive" }
  | { type: "expire" }
  | { type: "reschedule"; roomId: number; startAt: number; endAt: number };

export interface EventContext {
  now: number;
  actor: Actor;
  bookings: Booking[];
  customer: Customer;
}

export type EventResult = { ok: true; booking: Booking } | { ok: false; error: string };

export type CreateResult =
  | { ok: true; booking: Booking }
  | { ok: false; violations: RuleViolation[] };

const ACTIVE_BEFORE_VISIT: BookingStatus[] = [
  "pending_approval",
  "pending_deposit",
  "confirmed",
  "customer_confirmed",
];

export function nextBookingId(bookings: Booking[]): string {
  const max = bookings.reduce((acc, b) => Math.max(acc, Number(b.id.replace("BK-", "")) || 0), 1000);
  return `BK-${max + 1}`;
}

export function createBooking(
  request: BookingRequest,
  customer: Customer,
  bookings: Booking[],
  now: number,
): CreateResult {
  const violations = validateRequest(request, customer, { bookings, now });
  if (violations.length > 0) return { ok: false, violations };

  const duration = (request.endAt - request.startAt) / MINUTE;
  const price = quote(duration, customer);
  const requiresOwnerApproval = needsOwnerApproval(customer, duration);
  const requiresStaffReview = isFlagged(customer, bookings, now);

  let status: BookingStatus = "pending_deposit";
  let depositStatus: DepositStatus = "pending";
  let depositDueAt: number | undefined = now + RULES.slipHoldMinutes * MINUTE;
  if (requiresOwnerApproval || requiresStaffReview) {
    status = "pending_approval";
    depositDueAt = undefined;
  } else if (!price.depositRequired) {
    status = "confirmed";
    depositStatus = "not_required";
    depositDueAt = undefined;
  }

  const booking: Booking = {
    id: nextBookingId(bookings),
    ...request,
    customerId: customer.id,
    status,
    totalAmount: price.total,
    depositAmount: price.deposit,
    depositStatus,
    depositDueAt,
    slipRejectedCount: 0,
    requiresOwnerApproval,
    requiresStaffReview,
    createdAt: now,
    rescheduleCount: 0,
    history: [{ at: now, to: status, by: "customer" }],
    messages: [],
  };
  return { ok: true, booking: withMessage(booking, now, statusMessage(booking)) };
}

/** What happens to the deposit if the booking is cancelled right now. */
export function cancelOutcome(booking: Booking, now: number) {
  const free = now <= booking.startAt - RULES.freeCancelMinutes * MINUTE;
  let deposit: DepositStatus = booking.depositStatus;
  if (booking.depositStatus === "paid") deposit = free ? "refunded" : "forfeited";
  else if (booking.depositStatus === "pending") deposit = "void";
  return { free, deposit };
}

export function canReschedule(booking: Booking, now: number): boolean {
  return (
    ACTIVE_BEFORE_VISIT.includes(booking.status) &&
    now <= booking.startAt - RULES.freeCancelMinutes * MINUTE
  );
}

export function canCancel(booking: Booking): boolean {
  return ACTIVE_BEFORE_VISIT.includes(booking.status);
}

export function noShowAllowedAt(booking: Booking): number {
  return booking.startAt + RULES.noShowGraceMinutes * MINUTE;
}

export function canMarkNoShow(booking: Booking, now: number): boolean {
  return (
    (booking.status === "confirmed" || booking.status === "customer_confirmed") &&
    now >= noShowAllowedAt(booking)
  );
}

export function checkInOpensAt(booking: Booking): number {
  return booking.startAt - RULES.checkInOpensMinutes * MINUTE;
}

export function canCheckIn(booking: Booking, now: number): boolean {
  return (
    (booking.status === "confirmed" || booking.status === "customer_confirmed") &&
    now >= checkInOpensAt(booking) &&
    now <= noShowAllowedAt(booking)
  );
}

export function canCustomerConfirm(booking: Booking, now: number): boolean {
  return booking.status === "confirmed" && now >= booking.startAt - RULES.reminderMinutes * MINUTE && now <= noShowAllowedAt(booking);
}

function withMessage(b: Booking, at: number, text: string): Booking {
  return { ...b, messages: [...b.messages, { at, text }] };
}

function move(
  b: Booking,
  to: BookingStatus,
  by: Actor,
  now: number,
  patch: Partial<Booking> = {},
  note?: string,
): Booking {
  return { ...b, ...patch, status: to, history: [...b.history, { at: now, to, by, note }] };
}

function statusMessage(b: Booking): string {
  const when = formatBookingWhen(b.startAt, b.endAt);
  switch (b.status) {
    case "pending_approval":
      return `รับคำขอจอง ${b.id} (${when}) แล้ว กำลังรอ${b.requiresOwnerApproval ? "เจ้าของ" : "พนักงาน"}ตรวจสอบ`;
    case "pending_deposit":
      return `ส่งมัดจำ ฿${b.depositAmount} ผ่าน PromptPay ภายใน ${RULES.slipHoldMinutes} นาที (ก่อน ${formatClock(b.depositDueAt ?? 0)} น.) เพื่อยืนยันการจอง ${b.id}`;
    case "confirmed":
      return `ยืนยันการจอง ${b.id} แล้ว: ${when} เจอกันที่ SPACEBAR`;
    default:
      return `อัปเดตการจอง ${b.id}`;
  }
}

function fail(error: string): EventResult {
  return { ok: false, error };
}

/** Applies one event to a booking, enforcing the Hackathon #1 rules. Pure: returns a new booking. */
export function applyEvent(booking: Booking, event: BookingEvent, ctx: EventContext): EventResult {
  const { now, actor } = ctx;
  const isStaff = actor === "staff" || actor === "owner";

  switch (event.type) {
    case "submit_slip": {
      if (booking.status !== "pending_deposit") return fail("การจองนี้ไม่ได้รอสลิปมัดจำ");
      if (booking.depositDueAt !== undefined && now > booking.depositDueAt) return fail("เกินเวลาส่งสลิปแล้ว");
      if (booking.slipSubmittedAt) return fail("ส่งสลิปแล้ว กำลังรอพนักงานตรวจสอบ");
      return {
        ok: true,
        booking: withMessage({ ...booking, slipSubmittedAt: now }, now, `ได้รับสลิปของ ${booking.id} แล้ว พนักงานกำลังตรวจสอบ`),
      };
    }

    case "verify_slip": {
      if (!isStaff) return fail("เฉพาะพนักงานเท่านั้น");
      if (booking.status !== "pending_deposit" || !booking.slipSubmittedAt) return fail("ไม่มีสลิปที่รอตรวจสอบ");
      if (event.valid) {
        const next = move(booking, "confirmed", actor, now, { depositStatus: "paid", depositDueAt: undefined });
        return { ok: true, booking: withMessage(next, now, statusMessage(next)) };
      }
      const next: Booking = {
        ...booking,
        slipSubmittedAt: undefined,
        slipRejectedCount: booking.slipRejectedCount + 1,
      };
      return {
        ok: true,
        booking: withMessage(next, now, `สลิปของ ${booking.id} ไม่ถูกต้อง กรุณาส่งสลิปใหม่ก่อน ${formatClock(booking.depositDueAt ?? now)} น.`),
      };
    }

    case "approve": {
      if (!isStaff) return fail("เฉพาะพนักงานเท่านั้น");
      if (booking.status !== "pending_approval") return fail("การจองนี้ไม่ได้รออนุมัติ");
      if (booking.requiresOwnerApproval && actor !== "owner") return fail("การจององค์กรเกิน 4 ชั่วโมงต้องให้เจ้าของอนุมัติ");
      if (!event.approve) {
        const next = move(booking, "rejected", actor, now, { depositStatus: "void" });
        return { ok: true, booking: withMessage(next, now, `ขออภัย คำขอจอง ${booking.id} ไม่ได้รับการอนุมัติ`) };
      }
      if (now >= booking.startAt) return fail("เลยเวลาเริ่มของการจองนี้แล้ว อนุมัติไม่ได้");
      const needsDeposit = booking.depositAmount > 0;
      const next = needsDeposit
        ? move(booking, "pending_deposit", actor, now, { depositDueAt: Math.min(now + RULES.slipHoldMinutes * MINUTE, booking.startAt) })
        : move(booking, "confirmed", actor, now, { depositStatus: "not_required" });
      return { ok: true, booking: withMessage(next, now, statusMessage(next)) };
    }

    case "customer_confirm": {
      if (!canCustomerConfirm(booking, now)) return fail("ยืนยันการมาได้ภายใน 1 ชั่วโมงก่อนเวลาเริ่ม");
      return { ok: true, booking: move(booking, "customer_confirmed", "customer", now, { customerConfirmedAt: now }) };
    }

    case "check_in": {
      if (!isStaff) return fail("เฉพาะพนักงานเท่านั้น");
      if (!canCheckIn(booking, now)) {
        const awaitingVisit = booking.status === "confirmed" || booking.status === "customer_confirmed";
        if (awaitingVisit && now < checkInOpensAt(booking)) {
          return fail(`เช็กอินได้ตั้งแต่ ${RULES.checkInOpensMinutes} นาทีก่อนเวลาเริ่ม`);
        }
        return fail(
          awaitingVisit
            ? `เลย ${RULES.noShowGraceMinutes} นาทีหลังเวลาเริ่มแล้ว ต้องบันทึกเป็น no-show`
            : "เช็กอินได้เฉพาะการจองที่ยืนยันแล้ว",
        );
      }
      return { ok: true, booking: move(booking, "checked_in", actor, now, { checkedInAt: now }) };
    }

    case "complete": {
      if (!isStaff) return fail("เฉพาะพนักงานเท่านั้น");
      if (booking.status !== "checked_in") return fail("จบงานได้เฉพาะการจองที่เช็กอินแล้ว");
      return { ok: true, booking: move(booking, "completed", actor, now) };
    }

    case "no_show": {
      if (!isStaff) return fail("เฉพาะพนักงานเท่านั้น");
      if (!canMarkNoShow(booking, now)) {
        return fail(`บันทึก no-show ได้หลังเวลาเริ่ม ${RULES.noShowGraceMinutes} นาที (หลัง ${formatClock(noShowAllowedAt(booking))} น.)`);
      }
      const depositStatus: DepositStatus = booking.depositStatus === "paid" ? "forfeited" : booking.depositStatus;
      const next = move(booking, "no_show", actor, now, { depositStatus });
      return {
        ok: true,
        booking: withMessage(
          next,
          now,
          depositStatus === "forfeited"
            ? `${booking.id} ถูกบันทึกเป็น no-show ห้องถูกปล่อยแล้ว และมัดจำ ฿${booking.depositAmount} จะไม่ถูกคืน`
            : `${booking.id} ถูกบันทึกเป็น no-show ห้องถูกปล่อยแล้ว`,
        ),
      };
    }

    case "cancel": {
      if (!canCancel(booking)) return fail("ยกเลิกไม่ได้ในสถานะนี้");
      const { deposit } = cancelOutcome(booking, now);
      const next = move(booking, "cancelled", actor, now, { depositStatus: deposit, depositDueAt: undefined });
      const text =
        deposit === "refunded"
          ? `ยกเลิก ${booking.id} แล้ว คืนมัดจำ ฿${booking.depositAmount} เต็มจำนวน`
          : deposit === "forfeited"
            ? `ยกเลิก ${booking.id} แล้ว เนื่องจากแจ้งน้อยกว่า 4 ชั่วโมง มัดจำ ฿${booking.depositAmount} จะไม่ถูกคืน`
            : `ยกเลิก ${booking.id} แล้ว`;
      return { ok: true, booking: withMessage(next, now, text) };
    }

    case "waive": {
      if (actor !== "owner") return fail("เฉพาะเจ้าของเท่านั้นที่ยกเว้นการริบมัดจำได้");
      if (booking.depositStatus !== "forfeited") return fail("การจองนี้ไม่มีมัดจำที่ถูกริบ");
      const next: Booking = { ...booking, depositStatus: "waived" };
      return { ok: true, booking: withMessage(next, now, `เจ้าของยกเว้นการริบมัดจำของ ${booking.id} จะคืนมัดจำ ฿${booking.depositAmount}`) };
    }

    case "expire": {
      if (booking.status !== "pending_deposit") return fail("ไม่ใช่การจองที่รอมัดจำ");
      if (booking.slipSubmittedAt) return fail("มีสลิปรอตรวจสอบอยู่");
      if (booking.depositDueAt === undefined || now <= booking.depositDueAt) return fail("ยังไม่เกินเวลา");
      const next = move(booking, "expired", "system", now, { depositStatus: "void" });
      return { ok: true, booking: withMessage(next, now, `${booking.id} หมดอายุ เพราะไม่ได้รับสลิปภายใน ${RULES.slipHoldMinutes} นาที ห้องถูกปล่อยแล้ว`) };
    }

    case "reschedule": {
      if (!canReschedule(booking, now)) {
        return fail(`เลื่อนได้ก่อนเวลาเริ่มอย่างน้อย ${RULES.freeCancelMinutes / 60} ชั่วโมงเท่านั้น`);
      }
      if (event.roomId === booking.roomId && event.startAt === booking.startAt) return fail("เป็นห้องและเวลาเดิม กรุณาเลือกเวลาใหม่");
      const duration = booking.endAt - booking.startAt;
      if (event.endAt - event.startAt !== duration) return fail("การเลื่อนต้องใช้ระยะเวลาเท่าเดิม");
      const violations = validateRequest(
        { roomId: event.roomId, startAt: event.startAt, endAt: event.endAt },
        ctx.customer,
        { bookings: ctx.bookings, now, ignoreBookingId: booking.id },
      );
      if (violations.length > 0) return fail(violations.map((v) => v.message).join(" · "));
      const moved: Booking = {
        ...booking,
        roomId: event.roomId,
        startAt: event.startAt,
        endAt: event.endAt,
        rescheduleCount: booking.rescheduleCount + 1,
      };
      return {
        ok: true,
        booking: withMessage(moved, now, `เลื่อน ${booking.id} เป็น ${formatBookingWhen(event.startAt, event.endAt)} (${formatRange(event.startAt, event.endAt)})`),
      };
    }
  }
}

/** Expires every unpaid hold whose deadline passed (and has no slip waiting). Returns the same array if nothing changed. */
export function sweepExpired(bookings: Booking[], customers: Customer[], now: number): Booking[] {
  let changed = false;
  const next = bookings.map((b) => {
    if (b.status !== "pending_deposit") return b;
    const customer = customers.find((c) => c.id === b.customerId);
    if (!customer) return b;
    const result = applyEvent(b, { type: "expire" }, { now, actor: "system", bookings, customer });
    if (!result.ok) return b;
    changed = true;
    return result.booking;
  });
  return changed ? next : bookings;
}

/** Sends the one-hour reminder once per start time. Returns the same array if nothing changed. */
export function sendReminders(bookings: Booking[], now: number): Booking[] {
  let changed = false;
  const next = bookings.map((b) => {
    const due = b.status === "confirmed" && now >= b.startAt - RULES.reminderMinutes * MINUTE && now < b.startAt;
    if (!due || b.remindedFor === b.startAt) return b;
    changed = true;
    return withMessage(
      { ...b, remindedFor: b.startAt },
      now,
      `เตือนการจอง ${b.id}: วันนี้ ${formatRange(b.startAt, b.endAt)} น. กรุณากดยืนยันว่าจะมาในหน้านี้`,
    );
  });
  return changed ? next : bookings;
}
