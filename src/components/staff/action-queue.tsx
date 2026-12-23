"use client";

import { ROOMS } from "@/lib/constants";
import { formatBookingWhen } from "@/lib/time";
import type { Booking, Customer } from "@/lib/types";
import { canCheckIn, canMarkNoShow, type BookingEvent } from "@/lib/workflow";
import { Button } from "@/components/ui/button";

interface Props {
  bookings: Booking[];
  customers: Customer[];
  now: number;
  onOpen: (id: string, confirm?: "no_show") => void;
  onAction: (id: string, event: BookingEvent, success: string) => void;
}

interface Row {
  booking: Booking;
  note: string;
  /** Forfeits the deposit, so it opens the dialog to confirm instead of acting at once. */
  confirmNoShow?: boolean;
  primary?: { label: string; event: BookingEvent; success: string };
}

function groupRows(bookings: Booking[], now: number) {
  const approvals: Row[] = [];
  const slips: Row[] = [];
  const arrivals: Row[] = [];
  const noShows: Row[] = [];
  for (const b of bookings) {
    if (b.status === "pending_approval") {
      approvals.push({
        booking: b,
        note: b.requiresOwnerApproval ? "องค์กรเกิน 4 ชม. — เจ้าของอนุมัติ" : "ตรวจสอบลูกค้า no-show ซ้ำ",
        primary: b.requiresOwnerApproval ? undefined : { label: "อนุมัติ", event: { type: "approve", approve: true }, success: "อนุมัติแล้ว" },
      });
    } else if (b.status === "pending_deposit" && b.slipSubmittedAt) {
      slips.push({ booking: b, note: "ลูกค้าส่งสลิปแล้ว", primary: { label: "ยืนยันสลิป", event: { type: "verify_slip", valid: true }, success: "ยืนยันสลิปแล้ว" } });
    } else if (canMarkNoShow(b, now)) {
      noShows.push({ booking: b, note: "เลยเวลา 30 นาทีแล้ว", confirmNoShow: true });
    } else if (canCheckIn(b, now)) {
      arrivals.push({ booking: b, note: b.status === "customer_confirmed" ? "ลูกค้ายืนยันแล้วว่าจะมา" : "ถึงเวลานัดเร็วๆ นี้", primary: { label: "เช็กอิน", event: { type: "check_in" }, success: "เช็กอินแล้ว" } });
    }
  }
  return [
    { key: "approvals", title: "รออนุมัติ", rows: approvals },
    { key: "slips", title: "สลิปรอตรวจสอบ", rows: slips },
    { key: "arrivals", title: "ลูกค้าใกล้ถึงเวลา (เช็กอิน)", rows: arrivals },
    { key: "noshows", title: "เลยเวลา — รอบันทึก no-show", rows: noShows },
  ];
}

export function ActionQueue({ bookings, customers, now, onOpen, onAction }: Props) {
  const groups = groupRows(bookings, now);
  const total = groups.reduce((n, g) => n + g.rows.length, 0);

  return (
    <section aria-labelledby="queue-title" className="card p-5">
      <h2 id="queue-title" className="text-lg font-bold">งานที่ต้องจัดการ ({total})</h2>
      {total === 0 ? (
        <p className="mt-2 text-muted">ไม่มีงานค้าง ลองเลื่อนเวลาเดโมที่แผงด้านบนเพื่อดูสถานการณ์อื่น</p>
      ) : (
        <div className="mt-3 gap-x-10 xl:columns-2">
          {groups.filter((g) => g.rows.length > 0).map((g) => (
            <div key={g.key} className="mb-5 break-inside-avoid">
              <h3 className="text-sm font-bold text-muted">{g.title} ({g.rows.length})</h3>
              <ul className="mt-1 divide-y divide-line">
                {g.rows.map(({ booking: b, note, primary, confirmNoShow }) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <button type="button" onClick={() => onOpen(b.id)} className="min-w-0 text-left">
                      <span className="block font-semibold">{b.id} · {customers.find((c) => c.id === b.customerId)?.name} · {ROOMS.find((r) => r.id === b.roomId)?.name}</span>
                      <span className="block text-sm text-muted">{formatBookingWhen(b.startAt, b.endAt)} · {note}</span>
                    </button>
                    <div className="flex gap-2">
                      {primary && <Button size="sm" variant="primary" onClick={() => onAction(b.id, primary.event, primary.success)}>{primary.label}</Button>}
                      {confirmNoShow && <Button size="sm" variant="danger" onClick={() => onOpen(b.id, "no_show")}>บันทึก no-show</Button>}
                      <Button size="sm" onClick={() => onOpen(b.id)}>รายละเอียด</Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
