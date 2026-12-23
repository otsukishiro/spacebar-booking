import { RULES } from "./constants";
import { quote } from "./pricing";
import { MINUTE, DAY, addDays, atLocal, dateKey, weekdayOf } from "./time";
import type { Booking, BookingStatus, Customer, DepositStatus } from "./types";

export const DEMO_CUSTOMERS: Customer[] = [
  { id: "c-pim", name: "พิม", type: "regular" },
  { id: "c-ploy", name: "พลอย", type: "member" },
  { id: "c-arm", name: "คุณอาร์ม", type: "corporate", companyName: "ACME Co., Ltd." },
  { id: "c-bank", name: "แบงค์", type: "regular" },
  { id: "c-ton", name: "ต้น", type: "regular" },
];

/** First open day (Mon–Sat) on or after `key`. */
function openDayOnOrAfter(key: string): string {
  return weekdayOf(key) === RULES.closedWeekday ? addDays(key, 1) : key;
}

interface SeedInput {
  id: string;
  roomId: number;
  customerId: string;
  day: string;
  from: [number, number];
  minutes: number;
  status: BookingStatus;
  deposit?: DepositStatus;
  slipSubmittedAt?: number;
  depositDueAt?: number;
  ownerApproval?: boolean;
  staffReview?: boolean;
  createdAt: number;
}

function build(input: SeedInput): Booking {
  const customer = DEMO_CUSTOMERS.find((c) => c.id === input.customerId)!;
  const startAt = atLocal(input.day, input.from[0], input.from[1]);
  const price = quote(input.minutes, customer);
  return {
    id: input.id,
    roomId: input.roomId,
    customerId: input.customerId,
    startAt,
    endAt: startAt + input.minutes * MINUTE,
    status: input.status,
    totalAmount: price.total,
    depositAmount: price.deposit,
    depositStatus: input.deposit ?? (price.depositRequired ? "paid" : "not_required"),
    depositDueAt: input.depositDueAt,
    slipSubmittedAt: input.slipSubmittedAt,
    slipRejectedCount: 0,
    requiresOwnerApproval: input.ownerApproval ?? false,
    requiresStaffReview: input.staffReview ?? false,
    createdAt: input.createdAt,
    rescheduleCount: 0,
    history: [{ at: input.createdAt, to: input.status, by: "customer" }],
    messages: [],
  };
}

/** Demo data relative to `now`, so every status the UI can show has an example. */
export function buildSeed(now: number): { customers: Customer[]; bookings: Booking[] } {
  const today = openDayOnOrAfter(dateKey(now));
  const next = openDayOnOrAfter(addDays(today, 1));
  const later = openDayOnOrAfter(addDays(next, 1));
  const ago = (days: number) => dateKey(now - days * DAY);

  const bookings: Booking[] = [
    // history: gives "แบงค์" two no-shows inside 90 days (flagged customer)
    build({ id: "BK-1001", roomId: 1, customerId: "c-pim", day: ago(7), from: [10, 0], minutes: 120, status: "completed", createdAt: now - 9 * DAY }),
    build({ id: "BK-1002", roomId: 3, customerId: "c-bank", day: ago(20), from: [16, 0], minutes: 60, status: "no_show", deposit: "forfeited", createdAt: now - 22 * DAY }),
    build({ id: "BK-1003", roomId: 3, customerId: "c-bank", day: ago(9), from: [11, 0], minutes: 60, status: "no_show", deposit: "forfeited", createdAt: now - 10 * DAY }),
    // today: ready for check-in / no-show demonstrations
    build({ id: "BK-1004", roomId: 1, customerId: "c-ton", day: today, from: [10, 0], minutes: 120, status: "confirmed", createdAt: now - 2 * DAY }),
    build({ id: "BK-1005", roomId: 2, customerId: "c-ploy", day: today, from: [13, 0], minutes: 90, status: "confirmed", createdAt: now - 3 * DAY }),
    build({ id: "BK-1006", roomId: 4, customerId: "c-pim", day: today, from: [15, 0], minutes: 60, status: "confirmed", createdAt: now - 1 * DAY }),
    build({ id: "BK-1007", roomId: 2, customerId: "c-ton", day: today, from: [9, 0], minutes: 60, status: "completed", createdAt: now - 4 * DAY }),
    // waiting for staff to verify a slip / customer still has time to pay
    build({ id: "BK-1008", roomId: 3, customerId: "c-ton", day: next, from: [10, 0], minutes: 60, status: "pending_deposit", deposit: "pending", slipSubmittedAt: now - 5 * MINUTE, depositDueAt: now + 25 * MINUTE, createdAt: now - 5 * MINUTE }),
    build({ id: "BK-1009", roomId: 2, customerId: "c-pim", day: next, from: [14, 0], minutes: 120, status: "pending_deposit", deposit: "pending", depositDueAt: now + 18 * MINUTE, createdAt: now - 12 * MINUTE }),
    // waiting for approval
    build({ id: "BK-1010", roomId: 1, customerId: "c-arm", day: later, from: [9, 0], minutes: 360, status: "pending_approval", deposit: "pending", ownerApproval: true, createdAt: now - 1 * 60 * MINUTE }),
    build({ id: "BK-1011", roomId: 3, customerId: "c-bank", day: later, from: [13, 0], minutes: 120, status: "pending_approval", deposit: "pending", staffReview: true, createdAt: now - 30 * MINUTE }),
    // a normal upcoming booking
    build({ id: "BK-1012", roomId: 4, customerId: "c-ploy", day: next, from: [11, 0], minutes: 120, status: "confirmed", createdAt: now - 1 * DAY }),
  ];

  return { customers: DEMO_CUSTOMERS, bookings };
}
