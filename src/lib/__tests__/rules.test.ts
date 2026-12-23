import { describe, expect, it } from "vitest";
import { slotsForRoom } from "../availability";
import { dayStatus, validateRequest } from "../rules";
import { CORPORATE, MEMBER, NOW, REGULAR, make, req } from "./helpers";
import type { Booking, RuleCode } from "../types";

const codes = (violations: { code: RuleCode }[]) => violations.map((v) => v.code);
const check = (request: ReturnType<typeof req>, bookings: Booking[] = [], c = REGULAR) =>
  codes(validateRequest(request, c, { bookings, now: NOW }));

describe("validateRequest — hours and days", () => {
  it("accepts a normal 2-hour booking on an open day", () => {
    expect(check(req("2027-01-08", 10, 12))).toEqual([]);
  });
  it("rejects Sunday (closed)", () => {
    expect(check(req("2027-01-10", 10, 12))).toContain("CLOSED_DAY");
  });
  it("rejects starting before 08:00 and ending after 20:00", () => {
    expect(check(req("2027-01-08", 7, 9))).toContain("OUTSIDE_HOURS");
    expect(check(req("2027-01-08", 19, 21))).toContain("OUTSIDE_HOURS");
  });
  it("accepts a booking that ends exactly at closing time", () => {
    expect(check(req("2027-01-08", 18, 20))).toEqual([]);
  });
  it("rejects a booking that runs past midnight", () => {
    expect(codes(validateRequest({ roomId: 1, startAt: req("2027-01-08", 19, 20).startAt, endAt: req("2027-01-09", 1, 2).endAt }, REGULAR, { bookings: [], now: NOW }))).toContain("CROSS_DAY");
  });
  it("rejects an end time before the start time", () => {
    expect(check(req("2027-01-08", 12, 10))).toEqual(["END_BEFORE_START"]);
  });
});

describe("validateRequest — duration and slots", () => {
  it("requires at least 1 hour", () => {
    expect(check({ roomId: 1, startAt: req("2027-01-08", 10, 11).startAt, endAt: req("2027-01-08", 10, 11).startAt + 30 * 60_000 })).toContain("TOO_SHORT");
  });
  it("rejects times off the 30-minute grid", () => {
    const r = req("2027-01-08", 10, 12);
    expect(check({ ...r, startAt: r.startAt + 10 * 60_000 })).toContain("BAD_SLOT");
  });
  it("limits regular customers to 4 hours", () => {
    expect(check(req("2027-01-08", 9, 14))).toContain("TOO_LONG");
    expect(check(req("2027-01-08", 9, 13))).toEqual([]);
  });
  it("lets corporate customers book longer than 4 hours", () => {
    expect(check(req("2027-01-08", 9, 15), [], CORPORATE)).toEqual([]);
  });
});

describe("validateRequest — lead time and advance window", () => {
  it("requires 1 hour notice", () => {
    expect(check(req("2027-01-06", 9, 11))).toContain("LEAD_TIME");
    expect(check(req("2027-01-06", 10, 12))).toEqual([]);
  });
  it("counts in whole minutes, so seconds never change the answer", () => {
    const codesAt = (request: ReturnType<typeof req>, seconds: number) =>
      codes(validateRequest(request, REGULAR, { bookings: [], now: NOW + seconds * 1000 }));
    for (const seconds of [0, 20, 59]) {
      expect(codesAt(req("2027-01-06", 10, 12), seconds)).toEqual([]);
      expect(codesAt(req("2027-02-05", 9, 11), seconds)).toEqual([]);
    }
    expect(codesAt(req("2027-01-06", 10, 12), 60)).toContain("LEAD_TIME");
    expect(codesAt(req("2027-02-05", 9, 11), -1)).toContain("TOO_FAR");
  });
  it("allows at most 30 days ahead", () => {
    // "now" is 6 Jan 09:00, so the limit is 5 Feb 09:00 (same rule as the database)
    expect(check(req("2027-02-04", 10, 12))).toEqual([]);
    expect(check(req("2027-02-05", 8, 10))).toEqual([]);
    expect(check(req("2027-02-05", 10, 12))).toContain("TOO_FAR");
  });
});

describe("validateRequest — clashes and cleaning buffer", () => {
  const existing = [make(REGULAR, req("2027-01-08", 10, 12))];
  it("rejects an overlapping booking in the same room", () => {
    expect(check(req("2027-01-08", 11, 13), existing)).toContain("OVERLAP");
  });
  it("rejects starting inside the 30-minute cleaning buffer after a booking", () => {
    expect(check(req("2027-01-08", 12, 13), existing)).toEqual(["BUFFER_CLASH"]);
  });
  it("accepts starting exactly after the buffer", () => {
    const r = req("2027-01-08", 12, 13);
    expect(check({ ...r, startAt: r.startAt + 30 * 60_000, endAt: r.endAt + 30 * 60_000 }, existing)).toEqual([]);
  });
  it("rejects ending inside the buffer before an existing booking", () => {
    expect(check(req("2027-01-08", 8, 10), existing)).toEqual(["BUFFER_CLASH"]);
  });
  it("allows the same time in another room", () => {
    expect(check(req("2027-01-08", 10, 12, 2), existing)).toEqual([]);
  });
  it("ignores cancelled, expired and no-show bookings", () => {
    for (const status of ["cancelled", "expired", "no_show", "rejected"] as const) {
      expect(check(req("2027-01-08", 10, 12), [{ ...existing[0], status }])).toEqual([]);
    }
  });
  it("ignores the booking being rescheduled", () => {
    const own = validateRequest(req("2027-01-08", 10, 12), REGULAR, { bookings: existing, now: NOW, ignoreBookingId: existing[0].id });
    expect(own).toEqual([]);
  });
});

describe("dayStatus", () => {
  it("classifies days", () => {
    expect(dayStatus("2027-01-08", NOW)).toBe("open");
    expect(dayStatus("2027-01-10", NOW)).toBe("closed_day");
    expect(dayStatus("2027-01-05", NOW)).toBe("past");
    expect(dayStatus("2027-02-06", NOW)).toBe("too_far");
  });
});

describe("slotsForRoom", () => {
  it("marks booked, buffer and closing slots with a reason", () => {
    const existing = [make(REGULAR, req("2027-01-08", 10, 12))];
    const slots = slotsForRoom(1, "2027-01-08", 60, MEMBER, { bookings: existing, now: NOW });
    const byHour = (h: number, m = 0) => slots.find((s) => s.startAt === req("2027-01-08", h, h + 1).startAt + m * 60_000)!;
    expect(byHour(10).reason).toBe("booked");
    expect(byHour(12).reason).toBe("buffer");
    expect(byHour(12, 30).available).toBe(true);
    expect(byHour(19, 30).reason).toBe("closing");
    expect(byHour(8).available).toBe(true);
  });
});
