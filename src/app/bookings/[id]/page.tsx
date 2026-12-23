"use client";

import Link from "next/link";
import { use, useState } from "react";
import { PaymentPanel } from "@/components/booking/payment-panel";
import { RescheduleDialog } from "@/components/booking/reschedule-dialog";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { DepositBadge, STATUS_META, StatusBadge } from "@/components/status/status-badge";
import { ROOMS } from "@/lib/constants";
import { formatBaht } from "@/lib/pricing";
import { MINUTE, formatBookingWhen, formatClock, formatDayShort, dateKey, formatDuration } from "@/lib/time";
import { canCancel, canCustomerConfirm, canReschedule, cancelOutcome } from "@/lib/workflow";
import { useStore } from "@/store/booking-store";

export default function BookingDetailPage({ params }: PageProps<"/bookings/[id]">) {
  const { id } = use(params);
  const { ready, now, bookings, customers, currentCustomer, act } = useStore();
  const notify = useToast();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);

  const booking = bookings.find((b) => b.id === id);
  const customer = customers.find((c) => c.id === booking?.customerId);

  if (!ready) return <div role="status" aria-label="กำลังโหลด" className="h-64 animate-pulse rounded-2xl bg-neutral-soft" />;
  if (!booking || !customer) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center">
        <h1 className="text-xl font-bold">ไม่พบการจอง {id}</h1>
        <Link href="/bookings" className="mt-3 inline-block font-semibold text-brand-strong underline">กลับไปการจองของฉัน</Link>
      </div>
    );
  }

  if (booking.customerId !== currentCustomer.id) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center">
        <h1 className="text-xl font-bold">การจองนี้เป็นของผู้ใช้อื่น</h1>
        <p className="mt-1 text-muted">ตอนนี้คุณใช้งานเป็น {currentCustomer.name} เปลี่ยนผู้ใช้ได้ที่แผงเดโมด้านบน</p>
        <Link href="/bookings" className="mt-3 inline-block font-semibold text-brand-strong underline">กลับไปการจองของฉัน</Link>
      </div>
    );
  }

  const room = ROOMS.find((r) => r.id === booking.roomId)?.name;
  const meta = STATUS_META[booking.status];
  const outcome = cancelOutcome(booking, now);
  const minutes = (booking.endAt - booking.startAt) / MINUTE;

  function run(event: Parameters<typeof act>[1], success: string) {
    const r = act(booking!.id, event, "customer");
    notify(r.ok ? "success" : "error", r.ok ? success : r.error);
    return r.ok;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/bookings" className="inline-block text-sm font-semibold text-brand-strong underline">← การจองของฉัน</Link>

      <header className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-extrabold">การจอง {booking.id}</h1>
          <StatusBadge status={booking.status} />
        </div>
        <p className="mt-1 text-muted">{meta.hint}</p>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-muted">ผู้จอง</dt><dd className="font-semibold">{customer.name}{customer.companyName && ` · ${customer.companyName}`}</dd>
          <dt className="text-muted">ห้อง</dt><dd className="font-semibold">{room}</dd>
          <dt className="text-muted">เวลา</dt><dd className="font-semibold">{formatBookingWhen(booking.startAt, booking.endAt)} น. ({formatDuration(minutes)})</dd>
          <dt className="text-muted">ราคารวม</dt><dd className="font-semibold">{formatBaht(booking.totalAmount)}</dd>
          <dt className="text-muted">มัดจำ</dt>
          <dd className="flex flex-wrap items-center gap-2 font-semibold">{booking.depositAmount > 0 ? formatBaht(booking.depositAmount) : "—"} <DepositBadge status={booking.depositStatus} /></dd>
        </dl>
      </header>

      {booking.status === "pending_approval" && (
        <p role="status" className="rounded-2xl border-2 border-warn bg-warn-soft p-4 font-medium text-warn">
          {booking.requiresOwnerApproval ? "การจององค์กรเกิน 4 ชั่วโมงรอเจ้าของร้านอนุมัติ" : "ทางร้านกำลังตรวจสอบคำขอของคุณ"} — ห้องถูกกันไว้ให้แล้ว
        </p>
      )}

      {booking.status === "pending_deposit" && (
        <PaymentPanel booking={booking} now={now} onSubmitSlip={() => run({ type: "submit_slip" }, "ส่งสลิปแล้ว รอพนักงานตรวจสอบ")} />
      )}

      {canCustomerConfirm(booking, now) && (
        <section className="rounded-2xl border-2 border-brand bg-brand-soft p-5">
          <h2 className="text-lg font-bold">อีกไม่ถึง 1 ชั่วโมงถึงเวลานัด</h2>
          <p className="mt-1">กดยืนยันว่าจะมาตามนัด (ห้องจะถูกปล่อยหากไม่มาภายใน 30 นาทีหลังเวลาเริ่ม)</p>
          <Button variant="primary" className="mt-3" onClick={() => run({ type: "customer_confirm" }, "ยืนยันการมาแล้ว")}>ยืนยันว่าจะมา</Button>
        </section>
      )}

      {(canCancel(booking) || canReschedule(booking, now)) && (
        <section aria-labelledby="manage-title" className="rounded-2xl border border-line bg-surface p-5">
          <h2 id="manage-title" className="text-lg font-bold">จัดการการจอง</h2>
          <p className="mt-1 text-sm text-muted">
            {outcome.free ? "ตอนนี้ยกเลิก/เลื่อนได้ฟรี" : "เหลือเวลาไม่ถึง 4 ชั่วโมงก่อนเริ่ม ไม่สามารถเลื่อนได้ และหากยกเลิกมัดจำจะไม่ถูกคืน"}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {canReschedule(booking, now) && <Button onClick={() => setMoveOpen(true)}>เลื่อนวันเวลา</Button>}
            {canCancel(booking) && <Button variant="danger" onClick={() => setCancelOpen(true)}>ยกเลิกการจอง</Button>}
          </div>
        </section>
      )}

      <section aria-labelledby="timeline-title" className="rounded-2xl border border-line bg-surface p-5">
        <h2 id="timeline-title" className="text-lg font-bold">ความคืบหน้า</h2>
        <ol className="mt-3 space-y-3 border-l-2 border-line pl-4">
          {[...booking.history].reverse().map((h, i) => (
            <li key={`${h.at}-${h.to}-${i}`} className="relative">
              <span aria-hidden className={`absolute -left-[1.4rem] top-1.5 h-3 w-3 rounded-full ${i === 0 ? "bg-brand" : "bg-line"}`} />
              <p className="font-semibold">{STATUS_META[h.to].label}</p>
              <p className="text-sm text-muted">{formatDayShort(dateKey(h.at))} {formatClock(h.at)} น.</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="line-title" className="rounded-2xl border border-line bg-surface p-5">
        <h2 id="line-title" className="text-lg font-bold">ข้อความจาก LINE OA</h2>
        {booking.messages.length === 0 ? (
          <p className="mt-2 text-muted">ยังไม่มีข้อความ</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {[...booking.messages].reverse().map((m, i) => (
              <li key={`${m.at}-${i}`} className="max-w-md rounded-2xl rounded-tl-sm bg-free-soft px-4 py-2 text-sm text-ink">
                {m.text}
                <span className="mt-1 block text-xs text-muted">{formatClock(m.at)} น.</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal open={cancelOpen} title="ยืนยันการยกเลิก" onClose={() => setCancelOpen(false)}>
        <p>
          {booking.depositStatus === "paid"
            ? outcome.free
              ? `ยกเลิกก่อนเริ่มเกิน 4 ชั่วโมง จะคืนมัดจำ ${formatBaht(booking.depositAmount)} เต็มจำนวน`
              : `ยกเลิกน้อยกว่า 4 ชั่วโมงก่อนเริ่ม มัดจำ ${formatBaht(booking.depositAmount)} จะไม่ถูกคืน`
            : "การจองนี้ยังไม่มีการชำระมัดจำ ยกเลิกได้โดยไม่มีค่าใช้จ่าย"}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={() => setCancelOpen(false)}>ไม่ยกเลิก</Button>
          <Button variant="danger" onClick={() => { run({ type: "cancel" }, "ยกเลิกการจองแล้ว"); setCancelOpen(false); }}>ยืนยันยกเลิก</Button>
        </div>
      </Modal>

      {moveOpen && (
        <RescheduleDialog
          open
          booking={booking}
          customer={customer}
          bookings={bookings}
          now={now}
          onClose={() => setMoveOpen(false)}
          onConfirm={(roomId, startAt, endAt) => {
            if (run({ type: "reschedule", roomId, startAt, endAt }, "เลื่อนการจองแล้ว")) setMoveOpen(false);
          }}
        />
      )}
    </div>
  );
}
