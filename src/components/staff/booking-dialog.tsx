"use client";

import { ROOMS } from "@/lib/constants";
import { formatBaht } from "@/lib/pricing";
import { noShowCount } from "@/lib/rules";
import { MINUTE, formatBookingWhen, formatClock, formatDuration } from "@/lib/time";
import type { Booking, Customer, StaffRole } from "@/lib/types";
import {
  canCancel,
  canCheckIn,
  canMarkNoShow,
  noShowAllowedAt,
  type BookingEvent,
} from "@/lib/workflow";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { DepositBadge, StatusBadge } from "@/components/status/status-badge";

interface Props {
  booking: Booking | null;
  customer: Customer | undefined;
  bookings: Booking[];
  role: StaffRole;
  now: number;
  onClose: () => void;
  onAction: (id: string, event: BookingEvent, success: string) => void;
}

export function StaffBookingDialog({ booking, customer, bookings, role, now, onClose, onAction }: Props) {
  if (!booking || !customer) return <Modal open={false} title="" onClose={onClose}>{null}</Modal>;

  const act = (event: BookingEvent, success: string) => onAction(booking.id, event, success);
  const misses = noShowCount(customer.id, bookings, now);
  const room = ROOMS.find((r) => r.id === booking.roomId)?.name;
  const checkInOk = canCheckIn(booking, now);
  const noShowOk = canMarkNoShow(booking, now);
  const waitingForNoShow = (booking.status === "confirmed" || booking.status === "customer_confirmed") && !checkInOk && !noShowOk;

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
      {waitingForNoShow && (
        <p role="note" className="mt-3 text-sm text-muted">เลยเวลาเช็กอินแล้ว: บันทึก no-show ได้ตั้งแต่ {formatClock(noShowAllowedAt(booking))} น.</p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {booking.status === "pending_approval" && (
          <>
            <Button variant="primary" onClick={() => act({ type: "approve", approve: true }, "อนุมัติแล้ว ส่งข้อความให้ลูกค้ามัดจำ")}>อนุมัติ</Button>
            <Button variant="danger" onClick={() => act({ type: "approve", approve: false }, "ปฏิเสธคำขอแล้ว")}>ไม่อนุมัติ</Button>
          </>
        )}
        {booking.status === "pending_deposit" && booking.slipSubmittedAt && (
          <>
            <Button variant="primary" onClick={() => act({ type: "verify_slip", valid: true }, "ยืนยันสลิปแล้ว — การจองยืนยัน")}>สลิปถูกต้อง → ยืนยันการจอง</Button>
            <Button variant="danger" onClick={() => act({ type: "verify_slip", valid: false }, "ปฏิเสธสลิป แจ้งลูกค้าส่งใหม่")}>สลิปไม่ถูกต้อง</Button>
          </>
        )}
        {booking.status === "pending_deposit" && !booking.slipSubmittedAt && (
          <p className="text-sm text-muted">รอลูกค้าส่งสลิปภายในเวลาที่กำหนด</p>
        )}
        {(booking.status === "confirmed" || booking.status === "customer_confirmed") && (
          <>
            <Button variant="primary" disabled={!checkInOk} onClick={() => act({ type: "check_in" }, "เช็กอินแล้ว")}>เช็กอิน</Button>
            <Button variant="danger" disabled={!noShowOk} onClick={() => act({ type: "no_show" }, "บันทึกไม่มาตามนัด ห้องถูกปล่อยแล้ว")}>ไม่มาตามนัด (no-show)</Button>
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
          <Button variant="danger" onClick={() => act({ type: "cancel" }, "ยกเลิกการจองแล้ว")}>ยกเลิกการจอง</Button>
        )}
      </div>
    </Modal>
  );
}
