"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useState,
  type ReactNode,
} from "react";
import { STORAGE_KEY } from "@/lib/constants";
import { buildSeed } from "@/lib/seed";
import { MINUTE } from "@/lib/time";
import type { Actor, Booking, BookingRequest, Customer, RuleViolation, StaffRole } from "@/lib/types";
import {
  applyEvent,
  createBooking,
  sendReminders,
  sweepExpired,
  type BookingEvent,
} from "@/lib/workflow";

interface Session {
  customerId: string;
  role: StaffRole;
}

interface State {
  customers: Customer[];
  bookings: Booking[];
  /** Added to the real clock so the demo can jump forward (e.g. to test no-show). */
  clockOffset: number;
  session: Session;
  ready: boolean;
}

type Action =
  | { type: "hydrate"; state: Omit<State, "ready"> }
  | { type: "replace_booking"; booking: Booking }
  | { type: "add_booking"; booking: Booking }
  | { type: "set_offset"; offset: number }
  | { type: "set_session"; session: Partial<Session> }
  | { type: "sweep"; now: number }
  | { type: "reset"; state: Omit<State, "ready"> };

const DEFAULT_SESSION: Session = { customerId: "c-pim", role: "staff" };
const EMPTY: State = { customers: [], bookings: [], clockOffset: 0, session: DEFAULT_SESSION, ready: false };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "hydrate":
    case "reset":
      return { ...action.state, ready: true };
    case "add_booking":
      return { ...state, bookings: [...state.bookings, action.booking] };
    case "replace_booking":
      return {
        ...state,
        bookings: state.bookings.map((b) => (b.id === action.booking.id ? action.booking : b)),
      };
    case "set_offset":
      return { ...state, clockOffset: action.offset };
    case "set_session":
      return { ...state, session: { ...state.session, ...action.session } };
    case "sweep": {
      const bookings = sendReminders(sweepExpired(state.bookings, state.customers, action.now), action.now);
      return bookings === state.bookings ? state : { ...state, bookings };
    }
  }
}

export type ActionResult = { ok: true; booking: Booking } | { ok: false; error: string };
export type SubmitResult = { ok: true; booking: Booking } | { ok: false; violations: RuleViolation[] };

interface StoreValue {
  ready: boolean;
  now: number;
  customers: Customer[];
  bookings: Booking[];
  currentCustomer: Customer;
  role: StaffRole;
  clockOffset: number;
  setCustomerId: (id: string) => void;
  setRole: (role: StaffRole) => void;
  submitBooking: (request: BookingRequest) => SubmitResult;
  act: (bookingId: string, event: BookingEvent, actor: Actor) => ActionResult;
  advanceClock: (minutes: number) => void;
  resetClock: () => void;
  resetDemo: () => void;
}

const StoreContext = createContext<StoreValue | null>(null);

interface Persisted {
  version: 1;
  customers: Customer[];
  bookings: Booking[];
  clockOffset: number;
  session: Session;
}

function load(): Persisted | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Persisted;
    return parsed.version === 1 && Array.isArray(parsed.bookings) ? parsed : null;
  } catch {
    return null;
  }
}

export function BookingProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, EMPTY);
  const [realNow, setRealNow] = useState(() => Date.now());

  // Load saved demo data on the client only (avoids a server/client mismatch).
  useEffect(() => {
    const saved = load();
    const now = Date.now();
    if (saved) {
      dispatch({ type: "hydrate", state: { customers: saved.customers, bookings: saved.bookings, clockOffset: saved.clockOffset, session: saved.session } });
    } else {
      const seed = buildSeed(now);
      dispatch({ type: "hydrate", state: { ...seed, clockOffset: 0, session: DEFAULT_SESSION } });
    }
  }, []);

  useEffect(() => {
    if (!state.ready) return;
    const data: Persisted = {
      version: 1,
      customers: state.customers,
      bookings: state.bookings,
      clockOffset: state.clockOffset,
      session: state.session,
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Storage can be full or blocked (private mode); the demo still works in memory.
    }
  }, [state]);

  // Another tab (e.g. the staff page) saved: take its data instead of overwriting it later.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      const saved = load();
      if (!saved) return;
      const { customers, bookings, clockOffset, session } = saved;
      dispatch({ type: "hydrate", state: { customers, bookings, clockOffset, session } });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setRealNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const now = realNow + state.clockOffset;

  // Release unpaid holds as soon as their 30-minute window passes.
  useEffect(() => {
    if (state.ready) dispatch({ type: "sweep", now });
  }, [now, state.ready]);

  const { session } = state;
  const currentCustomer = useMemo<Customer>(
    () =>
      state.customers.find((c) => c.id === session.customerId) ??
      state.customers[0] ?? { id: "c-pim", name: "พิม", type: "regular" },
    [state.customers, session.customerId],
  );

  const submitBooking = useCallback(
    (request: BookingRequest): SubmitResult => {
      const result = createBooking(request, currentCustomer, state.bookings, now);
      if (result.ok) dispatch({ type: "add_booking", booking: result.booking });
      return result;
    },
    [currentCustomer, state.bookings, now],
  );

  const act = useCallback(
    (bookingId: string, event: BookingEvent, actor: Actor): ActionResult => {
      const booking = state.bookings.find((b) => b.id === bookingId);
      if (!booking) return { ok: false, error: "ไม่พบการจองนี้" };
      const customer = state.customers.find((c) => c.id === booking.customerId);
      if (!customer) return { ok: false, error: "ไม่พบข้อมูลลูกค้า" };
      const result = applyEvent(booking, event, { now, actor, bookings: state.bookings, customer });
      if (result.ok) dispatch({ type: "replace_booking", booking: result.booking });
      return result;
    },
    [state.bookings, state.customers, now],
  );

  const value = useMemo<StoreValue>(
    () => ({
      ready: state.ready,
      now,
      customers: state.customers,
      bookings: state.bookings,
      currentCustomer,
      role: session.role,
      clockOffset: state.clockOffset,
      setCustomerId: (customerId) => dispatch({ type: "set_session", session: { customerId } }),
      setRole: (role) => dispatch({ type: "set_session", session: { role } }),
      submitBooking,
      act,
      advanceClock: (minutes) => dispatch({ type: "set_offset", offset: state.clockOffset + minutes * MINUTE }),
      resetClock: () => dispatch({ type: "set_offset", offset: 0 }),
      resetDemo: () => {
        const seed = buildSeed(Date.now());
        dispatch({ type: "reset", state: { ...seed, clockOffset: 0, session: state.session } });
      },
    }),
    [state, now, currentCustomer, session.role, submitBooking, act],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside <BookingProvider>");
  return ctx;
}
