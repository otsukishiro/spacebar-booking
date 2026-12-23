"use client";

import { useState } from "react";
import { ROOMS } from "@/lib/constants";
import { formatBaht } from "@/lib/pricing";
import { noShowCount } from "@/lib/rules";
import { MINUTE, formatBookingWhen, formatClock, formatDayShort, formatDuration, dateKey } from "@/lib/time";
import type { Booking, Customer, StaffRole } from "@/lib/types";
import {
  canCancel,
  canCheckIn,
  canMarkNoShow,
  cancelOutcome,
  checkInOpensAt,
  noShowAllowedAt,
  type BookingEvent,
} from "@/lib/workflow";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { DepositBadge, StatusBadge } from "@/components/status/status-badge";

type Risky = "no_show" | "cancel" | "reject" | "bad_slip";

interface Props {
  startWith: Risky | null;
  booking: Booking | null;
  customer: Customer | undefined;
  bookings: Booking[];
  role: StaffRole;
  now: number;
  onClose: () => void;
  onAction: (id: string, event: BookingEvent, success: string) => void;
}

export function StaffBookingDialog({ startWith, booking, customer, bookings, role, now, onClose, onAction }: Props) {
  const [confirming, setConfirming] = useState<Risky | null>(startWith);
  if (!booking || !customer) return <Modal open={false} title="" onClose={onClose}>{null}</Modal>;

  const act = (event: BookingEvent, success: string) => onAction(booking.id, event, success);
  const misses = noShowCount(customer.id, bookings, now);
  const room = ROOMS.find((r) => r.id === booking.roomId)?.name;
  const checkInOk = canCheckIn(booking, now);
  const noShowOk = canMarkNoShow(booking, now);
  const awaitingVisit = booking.status === "confirmed" || booking.status === "customer_confirmed";
  const ownerOnly = booking.requiresOwnerApproval && role !== "owner";
  const deposit = formatBaht(booking.depositAmount);

  const cancelled = cancelOutcome(booking, now).deposit;
  const risky: Record<Risky, { text: string; label: string; event: BookingEvent; success: string }> = {
    no_show: {
      text: booking.depositStatus === "paid" ? `ห้องจะถูกปล่อย และริบมัดจำ ${deposit}` : "ห้องจะถูกปล่อย (การจองนี้ไม่มีมัดจำ)",
      label: "ไม่มาตามนัด",
      event: { type: "no_show" },
      success: "บันทึกไม่มาตามนัด ห้องถูกปล่อยแล้ว",
    },
    cancel: {
      text:
        cancelled === "refunded"
          ? `ห้องจะถูกปล่อย และคืนมัดจำ ${deposit} เต็มจำนวน`
          : cancelled === "forfeited"
            ? `เหลือไม่ถึง 4 ชั่วโมงก่อนเริ่ม ห้องจะถูกปล่อย และริบมัดจำ ${deposit}`
            : "ห้องจะถูกปล่อย (ยังไม่มีการชำระมัดจำ)",
      label: "ยกเลิกการจอง",
      event: { type: "cancel" },
      success: "ยกเลิกการจองแล้ว",
    },
    reject: { text: "ลูกค้าจะได้รับแจ้งว่าคำขอไม่ผ่าน และห้องจะถูกปล่อย", label: "ไม่อนุมัติ", event: { type: "approve", approve: false }, success: "ปฏิเสธคำขอแล้ว" },
    bad_slip: { text: "ลูกค้าจะได้รับแจ้งให้ส่งสลิปใหม่ก่อนหมดเวลา", label: "สลิปไม่ถูกต้อง", event: { type: "verify_slip", valid: false }, success: "ปฏิเสธสลิป แจ้งลูกค้าส่งใหม่" },
  };

  return (
    <Modal open title={`${booking.id} · ${customer.name}`} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={booking.status} />
        <DepositBadge status={booking.depositStatus} />
        {misses > 0 && <span className="rounded-full bg-busy-soft px-2.5 py-0.5 text-sm font-semibold text-busy">ไม่มา {misses} ครั้ง/90 วัน</span>}
      </div>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">ห้อง</dt><dd className="font-semibold">{room}</dd>
        <dt className="text-muted">เวลา</dt><dd className="font-semibold">{formatBookingWhen(booking.startAt, booking.endAt)} น. ({formatDuration((booking.endAt - booking.startAt) / MINUTE)})</dd>
        <dt className="text-muted">ประเภทลูกค้า</dt><dd className="font-semibold">{customer.type === "member" ? "สมาชิก" : customer.type === "corporate" ? `องค์กร (${customer.companyName})` : "ทั่วไป"}</dd>
        <dt className="text-muted">ราคา / มัดจำ</dt><dd className="font-semibold">{formatBaht(booking.totalAmount)} / {formatBaht(booking.depositAmount)}</dd>
      </dl>

      {booking.requiresOwnerApproval && booking.status === "pending_approval" && role !== "owner" && (
        <p role="note" className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">การจององค์กรเกิน 4 ชม. ต้องให้เจ้าของอนุมัติ — สลับบทบาทเป็น “เจ้าของ” ที่แผงเดโม</p>
      )}
      {booking.requiresStaffReview && booking.status === "pending_approval" && (
        <p role="note" className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">ลูกค้ามี no-show 2 ครั้งใน 90 วัน ต้องตรวจสอบก่อนยืนยัน</p>
      )}
      {awaitingVisit && !checkInOk && !noShowOk && (
        <p className="mt-3 text-sm text-muted">เช็กอินได้ตั้งแต่ {formatDayShort(dateKey(checkInOpensAt(booking)))} {formatClock(checkInOpensAt(booking))} น.</p>
      )}
      {awaitingVisit && !noShowOk && (
        <p className="mt-1 text-sm text-muted">บันทึก no-show ได้ตั้งแต่ {formatClock(noShowAllowedAt(booking))} น. (30 นาทีหลังเวลาเริ่ม)</p>
      )}

      {confirming ? (
        <div role="alertdialog" aria-labelledby="confirm-text" className="mt-4 rounded-xl border-2 border-busy bg-busy-soft p-4">
          <p id="confirm-text" className="font-semibold text-busy">{risky[confirming].text}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="danger" onClick={() => act(risky[confirming].event, risky[confirming].success)}>ยืนยัน: {risky[confirming].label}</Button>
            <Button autoFocus onClick={() => setConfirming(null)}>ย้อนกลับ</Button>
          </div>
        </div>
      ) : (
      <div className="mt-4 flex flex-wrap gap-2">
        {booking.status === "pending_approval" && (
          <>
            <Button variant="primary" disabled={ownerOnly} onClick={() => act({ type: "approve", approve: true }, "อนุมัติแล้ว ส่งข้อความให้ลูกค้ามัดจำ")}>อนุมัติ</Button>
            <Button variant="danger" disabled={ownerOnly} onClick={() => setConfirming("reject")}>ไม่อนุมัติ</Button>
          </>
        )}
        {booking.status === "pending_deposit" && booking.slipSubmittedAt && (
          <>
            <Button variant="primary" onClick={() => act({ type: "verify_slip", valid: true }, "ยืนยันสลิปแล้ว — การจองยืนยัน")}>สลิปถูกต้อง → ยืนยันการจอง</Button>
            <Button variant="danger" onClick={() => setConfirming("bad_slip")}>สลิปไม่ถูกต้อง</Button>
          </>
        )}
        {booking.status === "pending_deposit" && !booking.slipSubmittedAt && (
          <p className="text-sm text-muted">รอลูกค้าส่งสลิปภายในเวลาที่กำหนด</p>
        )}
        {(booking.status === "confirmed" || booking.status === "customer_confirmed") && (
          <>
            <Button variant="primary" disabled={!checkInOk} onClick={() => act({ type: "check_in" }, "เช็กอินแล้ว")}>เช็กอิน</Button>
            <Button variant="danger" disabled={!noShowOk} onClick={() => setConfirming("no_show")}>ไม่มาตามนัด (no-show)</Button>
          </>
        )}
        {booking.status === "checked_in" && (
          <Button variant="primary" onClick={() => act({ type: "complete" }, "จบการใช้งานแล้ว")}>จบการใช้งาน</Button>
        )}
        {booking.status === "no_show" && booking.depositStatus === "forfeited" && (
          <Button disabled={role !== "owner"} onClick={() => act({ type: "waive" }, "ยกเว้นการริบมัดจำแล้ว")}>
            ยกเว้นการริบมัดจำ{role !== "owner" && " (เจ้าของเท่านั้น)"}
          </Button>
        )}
        {canCancel(booking) && (
          <Button variant="danger" onClick={() => setConfirming("cancel")}>ยกเลิกการจอง</Button>
        )}
      </div>
      )}
    </Modal>
  );
}
