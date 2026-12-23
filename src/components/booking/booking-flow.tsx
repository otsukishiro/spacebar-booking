"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { RULES, ROOMS } from "@/lib/constants";
import type { Slot } from "@/lib/availability";
import { formatBaht } from "@/lib/pricing";
import { dayStatus, validateRequest } from "@/lib/rules";
import { MINUTE, addDays, dateKey, formatBookingWhen, formatRange, localParts, weekdayOf } from "@/lib/time";
import type { Booking, Room, RuleViolation } from "@/lib/types";
import { useStore } from "@/store/booking-store";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { StatusBadge, STATUS_META } from "@/components/status/status-badge";
import { AvailabilityGrid } from "./availability-grid";
import { BookingSummary, type Selection } from "./booking-summary";
import { DatePicker } from "./date-picker";
import { DurationPicker, durationOptions } from "./duration-picker";
import { ManualBooking, toRequest, type ManualInput } from "./manual-booking";

type Mode = "grid" | "manual";

function defaultDay(now: number): string {
  const today = dateKey(now);
  const p = localParts(now);
  let day = p.hour >= 18 ? addDays(today, 1) : today;
  if (weekdayOf(day) === RULES.closedWeekday) day = addDays(day, 1);
  return day;
}

const FLOW_STEPS = ["เลือกห้องและเวลา", "ส่งคำขอ", "ผลการจอง"] as const;

function Stepper({ current }: { current: 0 | 1 | 2 }) {
  return (
    <ol className="flex gap-x-3 text-sm sm:gap-x-6" aria-label="ขั้นตอนการจอง">
      {FLOW_STEPS.map((label, i) => (
        <li key={label} aria-current={i === current ? "step" : undefined} className={`flex items-center gap-2 ${i === current ? "font-bold text-white" : "text-on-deep"}`}>
          <span aria-hidden className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${i === current ? "bg-white text-brand-strong" : i < current ? "bg-brand text-white" : "border border-on-deep/60"}`}>
            {i < current ? "✓" : i + 1}
          </span>
          {label}
        </li>
      ))}
    </ol>
  );
}

/** Remounts per customer, so nothing picked by one profile leaks into another. */
export function BookingFlow() {
  const { currentCustomer } = useStore();
  return <BookingFlowForCustomer key={currentCustomer.id} />;
}

function BookingFlowForCustomer() {
  const { ready, now: preciseNow, currentCustomer, bookings, submitBooking } = useStore();
  const notify = useToast();

  // Rules work in minutes: rounding avoids recomputing 96 slots every second.
  const now = Math.floor(preciseNow / MINUTE) * MINUTE;

  const [day, setDay] = useState<string | null>(null);
  const [duration, setDuration] = useState(120);
  const [mode, setMode] = useState<Mode>("grid");
  const [picked, setPicked] = useState<{ room: Room; slot: Slot } | null>(null);
  const [manual, setManual] = useState<ManualInput>({ roomId: 1, start: "10:00", end: "12:00" });
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<RuleViolation[]>([]);
  const [result, setResult] = useState<Booking | null>(null);
  const [loadedKey, setLoadedKey] = useState("");

  // Choose the first sensible day once the clock is known.
  const effectiveDay = day ?? (ready ? defaultDay(now) : null);

  const options = durationOptions(currentCustomer);
  const effectiveDuration = options.includes(duration) ? duration : options[options.length > 1 ? 2 : 0];

  // Simulated lookup delay, so the loading state is visible and testable.
  const loadKey = `${effectiveDay}|${effectiveDuration}|${currentCustomer.id}`;
  useEffect(() => {
    if (!ready) return;
    const id = window.setTimeout(() => setLoadedKey(loadKey), 350);
    return () => window.clearTimeout(id);
  }, [loadKey, ready]);
  const loading = !ready || loadedKey !== loadKey;

  const status = effectiveDay ? dayStatus(effectiveDay, now) : "open";

  const selection: Selection | null = useMemo(() => {
    if (mode === "grid") {
      if (!picked) return null;
      return { room: picked.room, startAt: picked.slot.startAt, endAt: picked.slot.endAt };
    }
    if (!effectiveDay) return null;
    const req = toRequest(effectiveDay, manual);
    if (!req) return null;
    return { room: ROOMS.find((r) => r.id === req.roomId)!, startAt: req.startAt, endAt: req.endAt };
  }, [mode, picked, manual, effectiveDay]);

  const invalid =
    mode === "manual" &&
    selection !== null &&
    validateRequest({ roomId: selection.room.id, startAt: selection.startAt, endAt: selection.endAt }, currentCustomer, { bookings, now }).length > 0;

  function changeDay(next: string) {
    setDay(next);
    setPicked(null);
    setErrors([]);
  }

  function changeDuration(minutes: number) {
    setDuration(minutes);
    setPicked(null);
    setErrors([]);
  }

  function submit() {
    if (!selection) return;
    setSubmitting(true);
    setErrors([]);
    window.setTimeout(() => {
      const outcome = submitBooking({ roomId: selection.room.id, startAt: selection.startAt, endAt: selection.endAt });
      setSubmitting(false);
      if (outcome.ok) {
        setResult(outcome.booking);
        setPicked(null);
        notify("success", `ส่งคำขอจอง ${outcome.booking.id} แล้ว`);
      } else {
        setErrors(outcome.violations);
        notify("error", "จองไม่ได้ กรุณาดูเหตุผลเหนือสรุปการจอง");
      }
    }, 600);
  }

  if (result) {
    return <ResultCard booking={result} onAgain={() => setResult(null)} />;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-5">
        <div>
          <h1 className="text-3xl font-bold text-white sm:text-4xl">จองห้องประชุม</h1>
          <p className="mt-1.5 text-on-deep">
            เปิดจันทร์–เสาร์ 08:00–20:00 น. · จองล่วงหน้า 1 ชม. ถึง {RULES.maxAdvanceDays} วัน · {ROOMS.length} ห้อง
          </p>
        </div>
        <Stepper current={submitting ? 1 : 0} />

        <section aria-label="ตัวกรองการค้นหา" className="grid gap-5 card p-4 sm:grid-cols-2 sm:p-5">
          {effectiveDay && <DatePicker value={effectiveDay} now={now} onChange={changeDay} />}
          {mode === "grid" && <DurationPicker value={effectiveDuration} customer={currentCustomer} onChange={changeDuration} />}
        </section>

        <div role="group" aria-label="วิธีเลือกเวลา" className="inline-flex gap-1 rounded-xl bg-neutral-soft p-1">
          {(["grid", "manual"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => { setMode(m); setErrors([]); }}
              className={`min-h-11 rounded-lg px-4 text-sm font-semibold transition-colors ${mode === m ? "bg-surface text-brand-strong shadow-sm" : "text-muted hover:text-ink"}`}
            >
              {m === "grid" ? "ดูห้องว่าง" : "ระบุเวลาเอง"}
            </button>
          ))}
        </div>

        {effectiveDay && mode === "manual" && (
          <ManualBooking day={effectiveDay} value={manual} customer={currentCustomer} bookings={bookings} now={now} onChange={(v) => { setManual(v); setErrors([]); }} />
        )}

        {mode === "grid" && (
          <section aria-label="ห้องว่าง" aria-busy={loading}>
            {loading ? (
              <GridSkeleton />
            ) : status !== "open" ? (
              <EmptyDay status={status} day={effectiveDay!} onJump={changeDay} />
            ) : (
              effectiveDay && (
                <AvailabilityGrid
                  day={effectiveDay}
                  durationMinutes={effectiveDuration}
                  customer={currentCustomer}
                  bookings={bookings}
                  now={now}
                  selected={picked ? { roomId: picked.room.id, startAt: picked.slot.startAt } : null}
                  onSelect={(room, slot) => { setPicked({ room, slot }); setErrors([]); }}
                />
              )
            )}
          </section>
        )}
      </div>

      <aside id="summary" className="lg:sticky lg:top-4 lg:self-start" aria-label="สรุปและส่งคำขอ">
        {errors.length > 0 && (
          <div role="alert" className="mb-3 rounded-xl border-2 border-busy bg-busy-soft p-4 text-busy">
            <p className="font-bold">จองไม่ได้ เพราะ:</p>
            <ul className="mt-1 list-disc pl-5">
              {errors.map((e) => (
                <li key={e.code}>{e.message}</li>
              ))}
            </ul>
          </div>
        )}
        <BookingSummary
          selection={selection}
          customer={currentCustomer}
          bookings={bookings}
          now={now}
          submitting={submitting}
          invalid={invalid}
          onSubmit={submit}
          onClear={() => { setPicked(null); }}
        />
      </aside>

      {selection && !invalid && !submitting && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface px-4 py-3 shadow-[0_-4px_12px_rgb(0_0_0/0.08)] lg:hidden">
          <a href="#summary" className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-brand px-4 font-semibold text-white">
            <span className="truncate text-sm">{selection.room.name} · {formatRange(selection.startAt, selection.endAt)}</span>
            <span className="shrink-0 text-sm">ดูสรุป →</span>
          </a>
        </div>
      )}
    </div>
  );
}

function GridSkeleton() {
  return (
    <div role="status" aria-label="กำลังโหลดห้องว่าง" className="grid animate-pulse gap-4 lg:grid-cols-2">
      {ROOMS.map((r, i) => (
        <div key={r.id} className={`${i > 0 ? "max-lg:hidden " : ""}card p-3`}>
          <div className="h-5 w-20 rounded bg-neutral-soft" />
          <div className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-6">
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className="h-10 rounded-md bg-neutral-soft" />
            ))}
          </div>
        </div>
      ))}
      <span className="sr-only">กำลังโหลด…</span>
    </div>
  );
}

function EmptyDay({ status, day, onJump }: { status: "closed_day" | "past" | "too_far"; day: string; onJump: (d: string) => void }) {
  const next = (() => {
    let d = addDays(day, 1);
    if (weekdayOf(d) === RULES.closedWeekday) d = addDays(d, 1);
    return d;
  })();
  const text =
    status === "closed_day"
      ? "ร้านปิดทำการวันอาทิตย์ ไม่มีห้องให้จอง"
      : status === "past"
        ? "วันที่เลือกผ่านไปแล้ว"
        : `เกินช่วงจองล่วงหน้า ${RULES.maxAdvanceDays} วัน`;
  return (
    <div className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center">
      <p className="text-lg font-bold">{text}</p>
      <p className="mt-1 text-muted">เลือกวันอื่นจากตัวเลือกด้านบน</p>
      {status === "closed_day" && (
        <Button className="mt-4" variant="primary" onClick={() => onJump(next)}>ไปวันจันทร์ถัดไป</Button>
      )}
    </div>
  );
}

function ResultCard({ booking, onAgain }: { booking: Booking; onAgain: () => void }) {
  const { currentCustomer } = useStore();
  const meta = STATUS_META[booking.status];
  const titleRef = useRef<HTMLHeadingElement>(null);

  // Bring the outcome into view and announce it (the button that was pressed is gone).
  useEffect(() => {
    window.scrollTo(0, 0);
    titleRef.current?.focus({ preventScroll: true });
  }, []);

  const nextStep =
    booking.status === "pending_deposit"
      ? `โอนมัดจำ ${formatBaht(booking.depositAmount)} ผ่าน PromptPay แล้วแนบสลิปภายใน ${RULES.slipHoldMinutes} นาที`
      : booking.status === "pending_approval"
        ? booking.requiresOwnerApproval
          ? "รอเจ้าของร้านอนุมัติ เมื่ออนุมัติแล้วเราจะแจ้งให้โอนมัดจำผ่าน LINE"
          : "รอพนักงานตรวจสอบ เมื่อผ่านแล้วเราจะแจ้งให้โอนมัดจำผ่าน LINE"
        : "ไม่ต้องทำอะไรเพิ่ม เจอกันที่ร้านตามเวลานัด";

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <Stepper current={2} />
      <section aria-labelledby="result-title" className="card p-6">
        <p className="flex items-center gap-2 font-semibold text-free">
          <span aria-hidden className="grid h-7 w-7 place-items-center rounded-full bg-free text-sm text-white">✓</span>
          ส่งคำขอสำเร็จ
        </p>
        <h1 id="result-title" ref={titleRef} tabIndex={-1} className="mt-2 text-3xl outline-none font-bold">การจอง {booking.id}</h1>
        <p className="mt-3 flex flex-wrap items-center gap-2">
          <StatusBadge status={booking.status} />
          <span className="text-muted">{meta.hint}</span>
        </p>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-muted">ผู้จอง</dt><dd className="font-semibold">{currentCustomer.name}</dd>
          <dt className="text-muted">ห้อง</dt><dd className="font-semibold">{ROOMS.find((r) => r.id === booking.roomId)?.name}</dd>
          <dt className="text-muted">เวลา</dt><dd className="font-semibold">{formatBookingWhen(booking.startAt, booking.endAt)} น. ({(booking.endAt - booking.startAt) / MINUTE / 60} ชม.)</dd>
          <dt className="text-muted">ราคา</dt><dd className="font-semibold">{formatBaht(booking.totalAmount)}{booking.depositAmount > 0 && ` (มัดจำ ${formatBaht(booking.depositAmount)})`}</dd>
        </dl>
        <p className="mt-4 rounded-lg bg-info-soft px-3 py-2 font-medium text-info">ขั้นตอนถัดไป: {nextStep}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href={`/bookings/${booking.id}`} className="inline-flex min-h-11 items-center keycap rounded-lg border border-deep bg-brand px-5 font-semibold text-white hover:bg-brand-strong">
            ดูสถานะการจอง
          </Link>
          <Button onClick={onAgain}>จองเพิ่ม</Button>
        </div>
      </section>
    </div>
  );
}
