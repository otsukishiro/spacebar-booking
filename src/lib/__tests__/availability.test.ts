import { describe, expect, it } from "vitest";
import { firstBookableDay } from "../availability";
import { ROOMS } from "../constants";
import type { Booking } from "../types";
import { REGULAR, at, make, req } from "./helpers";

const first = (now: number, bookings: Booking[] = []) => firstBookableDay(120, REGULAR, { bookings, now });

describe("firstBookableDay", () => {
  it("stays on today while the last 2-hour slot (18:00) can still be booked", () => {
    expect(first(at("2027-01-06", 17, 0))).toBe("2027-01-06");
  });
  it("moves to the next day once that slot is less than an hour away", () => {
    expect(first(at("2027-01-06", 17, 1))).toBe("2027-01-07");
  });
  it("skips Sunday", () => {
    expect(first(at("2027-01-09", 19, 0))).toBe("2027-01-11");
  });
  it("skips a day whose remaining slots are taken in every room", () => {
    const booked = ROOMS.map((room) => make(REGULAR, req("2027-01-06", 18, 20, room.id)));
    expect(first(at("2027-01-06", 16, 45), booked)).toBe("2027-01-07");
  });
});
