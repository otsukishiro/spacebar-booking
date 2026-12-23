export type CustomerType = "regular" | "member" | "corporate";
export type StaffRole = "staff" | "owner";
export type Actor = "customer" | "staff" | "owner" | "system";

export type BookingStatus =
  | "pending_approval"
  | "pending_deposit"
  | "confirmed"
  | "customer_confirmed"
  | "checked_in"
  | "completed"
  | "cancelled"
  | "rejected"
  | "expired"
  | "no_show";

export type DepositStatus =
  | "not_required"
  | "pending"
  | "paid"
  | "refunded"
  | "forfeited"
  | "waived"
  | "void";

export interface Room {
  id: number;
  name: string;
}

export interface Customer {
  id: string;
  name: string;
  type: CustomerType;
  companyName?: string;
}

export interface StatusEvent {
  at: number;
  to: BookingStatus;
  by: Actor;
  note?: string;
}

/** Message the customer receives in LINE (shown on the booking page as a preview). */
export interface LineMessage {
  at: number;
  text: string;
}

export interface Booking {
  id: string;
  roomId: number;
  customerId: string;
  startAt: number;
  endAt: number;
  status: BookingStatus;
  totalAmount: number;
  depositAmount: number;
  depositStatus: DepositStatus;
  depositDueAt?: number;
  slipSubmittedAt?: number;
  slipRejectedCount: number;
  requiresOwnerApproval: boolean;
  requiresStaffReview: boolean;
  createdAt: number;
  customerConfirmedAt?: number;
  checkedInAt?: number;
  rescheduleCount: number;
  /** Start time the reminder was sent for; a rescheduled booking no longer matches, so it is reminded again. */
  remindedFor?: number;
  history: StatusEvent[];
  messages: LineMessage[];
}

export interface BookingRequest {
  roomId: number;
  startAt: number;
  endAt: number;
}

export interface RuleViolation {
  code: RuleCode;
  message: string;
}

export type RuleCode =
  | "END_BEFORE_START"
  | "CLOSED_DAY"
  | "CROSS_DAY"
  | "OUTSIDE_HOURS"
  | "BAD_SLOT"
  | "TOO_SHORT"
  | "TOO_LONG"
  | "LEAD_TIME"
  | "TOO_FAR"
  | "OVERLAP"
  | "BUFFER_CLASH";

export interface RuleContext {
  bookings: Booking[];
  now: number;
  /** Booking being rescheduled: ignored when checking for clashes. */
  ignoreBookingId?: string;
}
