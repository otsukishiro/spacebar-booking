import { describe, expect, it } from "vitest";
import { isFlagged } from "../rules";
import { quote } from "../pricing";
import { buildSeed } from "../seed";
import { MINUTE } from "../time";
import { applyEvent, cancelOutcome, createBooking, sendReminders, sweepExpired, type BookingEvent } from "../workflow";
import type { Actor, Booking, Customer } from "../types";
import { CORPORATE, MEMBER, NOW, REGULAR, customer, make, req } from "./helpers";

function run(b: Booking, event: BookingEvent, now: number, actor: Actor = "staff", c: Customer = REGULAR, bookings: Booking[] = [b]) {
  return applyEvent(b, event, { now, actor, bookings, customer: c });
}
function ok(b: Booking, event: BookingEvent, now: number, actor: Actor = "staff", c: Customer = REGULAR): Booking {
  const r = run(b, event, now, actor, c);
  if (!r.ok) throw new Error(r.error);
  return r.booking;
}

describe("pricing", () => {
  it("charges 30% deposit to regular customers and none to members", () => {
    expect(quote(120, REGULAR)).toMatchObject({ total: 600, deposit: 180, balance: 420, depositRequired: true });
    expect(quote(120, MEMBER)).toMatchObject({ total: 600, deposit: 0, depositRequired: false });
  });
});

describe("createBooking", () => {
  it("holds the room for 30 minutes pending a deposit slip", () => {
    const b = make(REGULAR, req("2027-01-08", 10, 12));
    expect(b.status).toBe("pending_deposit");
    expect(b.depositDueAt).toBe(NOW + 30 * MINUTE);
    expect(b.depositAmount).toBe(180);
  });
  it("confirms members immediately without a deposit", () => {
    const b = make(MEMBER, req("2027-01-08", 10, 12));
    expect(b.status).toBe("confirmed");
    expect(b.depositStatus).toBe("not_required");
  });
  it("sends corporate bookings over 4 hours to the owner", () => {
    const b = make(CORPORATE, req("2027-01-08", 9, 15));
    expect(b.status).toBe("pending_approval");
    expect(b.requiresOwnerApproval).toBe(true);
  });
  it("sends customers with 2 no-shows in 90 days to staff review", () => {
    const seed = buildSeed(NOW);
    const bank = customer("c-bank");
    expect(isFlagged(bank, seed.bookings, NOW)).toBe(true);
    const b = make(bank, req("2027-01-09", 10, 12, 2), seed.bookings);
    expect(b.status).toBe("pending_approval");
    expect(b.requiresStaffReview).toBe(true);
  });
  it("flags members too: the rule covers every customer", () => {
    const seed = buildSeed(NOW);
    const asMember = { ...customer("c-bank"), type: "member" as const };
    expect(isFlagged(asMember, seed.bookings, NOW)).toBe(true);
  });
  it("returns every violation when the request is invalid", () => {
    const r = createBooking(req("2027-01-10", 7, 12), REGULAR, [], NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.violations.map((v) => v.code)).toEqual(expect.arrayContaining(["CLOSED_DAY", "OUTSIDE_HOURS", "TOO_LONG"]));
  });
});

describe("deposit slip flow", () => {
  it("slip → staff verifies → confirmed and paid", () => {
    let b = make(REGULAR, req("2027-01-08", 10, 12));
    b = ok(b, { type: "submit_slip" }, NOW + 5 * MINUTE, "customer");
    b = ok(b, { type: "verify_slip", valid: true }, NOW + 8 * MINUTE);
    expect(b.status).toBe("confirmed");
    expect(b.depositStatus).toBe("paid");
  });
  it("an invalid slip asks the customer to resend and keeps the hold", () => {
    let b = make(REGULAR, req("2027-01-08", 10, 12));
    b = ok(b, { type: "submit_slip" }, NOW + 5 * MINUTE, "customer");
    b = ok(b, { type: "verify_slip", valid: false }, NOW + 6 * MINUTE);
    expect(b.status).toBe("pending_deposit");
    expect(b.slipSubmittedAt).toBeUndefined();
    expect(b.slipRejectedCount).toBe(1);
  });
  it("refuses a slip after the 30-minute deadline", () => {
    const b = make(REGULAR, req("2027-01-08", 10, 12));
    expect(run(b, { type: "submit_slip" }, NOW + 31 * MINUTE, "customer").ok).toBe(false);
  });
  it("only staff can verify slips", () => {
    let b = make(REGULAR, req("2027-01-08", 10, 12));
    b = ok(b, { type: "submit_slip" }, NOW + MINUTE, "customer");
    expect(run(b, { type: "verify_slip", valid: true }, NOW + 2 * MINUTE, "customer").ok).toBe(false);
  });
  it("expires unpaid holds, but not ones with a slip waiting", () => {
    const unpaid = make(REGULAR, req("2027-01-08", 10, 12));
    const waiting = ok({ ...make(REGULAR, req("2027-01-08", 14, 16)), id: "BK-2" }, { type: "submit_slip" }, NOW + MINUTE, "customer");
    const swept = sweepExpired([unpaid, waiting], [REGULAR], NOW + 31 * MINUTE);
    expect(swept[0].status).toBe("expired");
    expect(swept[0].depositStatus).toBe("void");
    expect(swept[1].status).toBe("pending_deposit");
  });
});

describe("one-hour reminder", () => {
  const start = req("2027-01-08", 10, 12).startAt;
  const booked = (): Booking => ({ ...make(REGULAR, req("2027-01-08", 10, 12)), status: "confirmed", depositStatus: "paid" });
  const reminders = (b: Booking) => b.messages.filter((m) => m.text.startsWith("เตือนการจอง")).length;

  it("is sent once, from one hour before the start", () => {
    const list = [booked()];
    expect(sendReminders(list, start - 61 * MINUTE)).toBe(list);
    const sent = sendReminders(list, start - 60 * MINUTE);
    expect(reminders(sent[0])).toBe(1);
    expect(sendReminders(sent, start - 59 * MINUTE)).toBe(sent);
  });
  it("is not sent after the start, or when it is not awaiting confirmation", () => {
    const late = [booked()];
    expect(sendReminders(late, start)).toBe(late);
    for (const status of ["cancelled", "customer_confirmed", "pending_deposit"] as const) {
      const list = [{ ...booked(), status }];
      expect(sendReminders(list, start - 30 * MINUTE)).toBe(list);
    }
  });
  it("is sent again for the new time after a reschedule", () => {
    const moved = [{ ...booked(), remindedFor: start - 24 * 60 * MINUTE }];
    expect(reminders(sendReminders(moved, start - 30 * MINUTE)[0])).toBe(1);
  });
});

describe("approvals", () => {
  it("staff cannot approve a corporate long booking; the owner can", () => {
    const b = make(CORPORATE, req("2027-01-08", 9, 15));
    expect(run(b, { type: "approve", approve: true }, NOW, "staff", CORPORATE).ok).toBe(false);
    const approved = ok(b, { type: "approve", approve: true }, NOW, "owner", CORPORATE);
    expect(approved.status).toBe("pending_deposit");
    expect(approved.depositDueAt).toBe(NOW + 30 * MINUTE);
  });
  it("cannot approve a booking whose start time has passed", () => {
    const b = make(CORPORATE, req("2027-01-08", 9, 15));
    expect(run(b, { type: "approve", approve: true }, b.startAt, "owner", CORPORATE).ok).toBe(false);
  });
  it("staff can approve a flagged customer and can reject", () => {
    const seed = buildSeed(NOW);
    const b = make(customer("c-bank"), req("2027-01-09", 10, 12, 2), seed.bookings);
    expect(ok(b, { type: "approve", approve: true }, NOW, "staff").status).toBe("pending_deposit");
    const rejected = ok(b, { type: "approve", approve: false }, NOW, "staff");
    expect(rejected.status).toBe("rejected");
    expect(rejected.depositStatus).toBe("void");
  });
});

describe("cancel and reschedule", () => {
  const confirmed = () => ok(ok(make(REGULAR, req("2027-01-08", 10, 12)), { type: "submit_slip" }, NOW, "customer"), { type: "verify_slip", valid: true }, NOW);
  const start = req("2027-01-08", 10, 12).startAt;

  it("refunds the deposit when cancelling 4+ hours before start", () => {
    expect(cancelOutcome(confirmed(), start - 4 * 60 * MINUTE)).toEqual({ free: true, deposit: "refunded" });
    expect(ok(confirmed(), { type: "cancel" }, start - 5 * 60 * MINUTE, "customer").depositStatus).toBe("refunded");
  });
  it("forfeits the deposit when cancelling less than 4 hours before start", () => {
    expect(ok(confirmed(), { type: "cancel" }, start - 3 * 60 * MINUTE, "customer").depositStatus).toBe("forfeited");
  });
  it("voids the deposit when cancelling before paying", () => {
    expect(ok(make(REGULAR, req("2027-01-08", 10, 12)), { type: "cancel" }, NOW, "customer").depositStatus).toBe("void");
  });
  it("reschedules up to 4 hours before start, keeping the duration", () => {
    const b = confirmed();
    const moved = ok(b, { type: "reschedule", ...req("2027-01-09", 14, 16, 2) }, NOW, "customer");
    expect(moved.roomId).toBe(2);
    expect(moved.rescheduleCount).toBe(1);
    expect(run(b, { type: "reschedule", ...req("2027-01-09", 14, 17, 2) }, NOW, "customer").ok).toBe(false);
    expect(run(b, { type: "reschedule", ...req("2027-01-09", 14, 16, 2) }, start - 3 * 60 * MINUTE, "customer").ok).toBe(false);
  });
  it("refuses a reschedule to the same room and time", () => {
    const b = confirmed();
    expect(run(b, { type: "reschedule", ...req("2027-01-08", 10, 12) }, NOW, "customer").ok).toBe(false);
  });
  it("refuses a reschedule that clashes with another booking", () => {
    const other = { ...make(MEMBER, req("2027-01-09", 14, 16, 2)), id: "BK-9" };
    const b = confirmed();
    expect(run(b, { type: "reschedule", ...req("2027-01-09", 15, 17, 2) }, NOW, "customer", REGULAR, [b, other]).ok).toBe(false);
  });
});

describe("check-in, no-show and waiver", () => {
  const confirmed = () => ok(ok(make(REGULAR, req("2027-01-08", 10, 12)), { type: "submit_slip" }, NOW, "customer"), { type: "verify_slip", valid: true }, NOW);
  const start = req("2027-01-08", 10, 12).startAt;

  it("checks in within the 30-minute grace period and completes", () => {
    const b = ok(ok(confirmed(), { type: "check_in" }, start + 10 * MINUTE), { type: "complete" }, start + 2 * 60 * MINUTE);
    expect(b.status).toBe("completed");
  });
  it("opens check-in one hour before the start", () => {
    expect(run(confirmed(), { type: "check_in" }, start - 61 * MINUTE).ok).toBe(false);
    expect(run(confirmed(), { type: "check_in" }, start - 60 * MINUTE).ok).toBe(true);
  });
  it("refuses check-in after the grace period", () => {
    expect(run(confirmed(), { type: "check_in" }, start + 31 * MINUTE).ok).toBe(false);
  });
  it("refuses a no-show before the grace period ends", () => {
    expect(run(confirmed(), { type: "no_show" }, start + 29 * MINUTE).ok).toBe(false);
  });
  it("records a no-show after 30 minutes and forfeits the deposit", () => {
    const b = ok(confirmed(), { type: "no_show" }, start + 30 * MINUTE);
    expect(b.status).toBe("no_show");
    expect(b.depositStatus).toBe("forfeited");
  });
  it("lets only the owner waive a forfeiture", () => {
    const b = ok(confirmed(), { type: "no_show" }, start + 40 * MINUTE);
    expect(run(b, { type: "waive" }, start + 50 * MINUTE, "staff").ok).toBe(false);
    expect(ok(b, { type: "waive" }, start + 50 * MINUTE, "owner").depositStatus).toBe("waived");
  });
  it("lets the customer confirm only inside the hour before the start", () => {
    expect(run(confirmed(), { type: "customer_confirm" }, start - 2 * 60 * MINUTE, "customer").ok).toBe(false);
    expect(ok(confirmed(), { type: "customer_confirm" }, start - 30 * MINUTE, "customer").status).toBe("customer_confirmed");
  });
});
