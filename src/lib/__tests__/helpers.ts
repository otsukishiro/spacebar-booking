import { DEMO_CUSTOMERS } from "../seed";
import { MINUTE, atLocal } from "../time";
import type { Booking, Customer } from "../types";
import { createBooking } from "../workflow";

/** Wednesday 6 Jan 2027, 09:00 Bangkok. Sunday is 10 Jan, so tests are deterministic. */
export const NOW = atLocal("2027-01-06", 9, 0);

export const customer = (id: string): Customer => DEMO_CUSTOMERS.find((c) => c.id === id)!;
export const REGULAR = customer("c-pim");
export const MEMBER = customer("c-ploy");
export const CORPORATE = customer("c-arm");

export function at(day: string, hour: number, minute = 0): number {
  return atLocal(day, hour, minute);
}

export function req(day: string, from: number, to: number, roomId = 1) {
  return { roomId, startAt: atLocal(day, from), endAt: atLocal(day, to) };
}

/** Creates a booking through the real workflow and fails the test if it is rejected. */
export function make(c: Customer, request: ReturnType<typeof req>, bookings: Booking[] = [], now = NOW): Booking {
  const result = createBooking(request, c, bookings, now);
  if (!result.ok) throw new Error(result.violations.map((v) => v.message).join("; "));
  return result.booking;
}

export { MINUTE };
