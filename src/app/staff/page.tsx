"use client";

import { useMemo, useState } from "react";
import { ActionQueue } from "@/components/staff/action-queue";
import { StaffBookingDialog } from "@/components/staff/booking-dialog";
import { ScheduleGrid, ScheduleList } from "@/components/staff/schedule";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { isFlagged, noShowCount } from "@/lib/rules";
import { addDays, atLocal, dateKey, formatDayLong, weekdayOf } from "@/lib/time";
import { RULES } from "@/lib/constants";
import type { Actor } from "@/lib/types";
import type { BookingEvent } from "@/lib/workflow";
import { useStore } from "@/store/booking-store";

export default function StaffPage() {
  const { ready, now, bookings, customers, role, act } = useStore();
  const notify = useToast();
  const [dayOverride, setDay] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const [confirmNoShow, setConfirmNoShow] = useState(false);

  const today = dateKey(now);
  const day = dayOverride ?? today;

  const dayBookings = useMemo(
    () => bookings.filter((b) => b.startAt >= atLocal(day, 0) && b.startAt < atLocal(day, 24)),
    [bookings, day],
  );
  const flagged = customers.filter((c) => isFlagged(c, bookings, now));
  const open = bookings.find((b) => b.id === openId) ?? null;

  function openBooking(id: string, confirm?: "no_show") {
    setConfirmNoShow(confirm === "no_show");
    setOpenId(id);
  }

  function handleAction(id: string, event: BookingEvent, success: string) {
    const actor: Actor = role;
    const r = act(id, event, actor);
    notify(r.ok ? "success" : "error", r.ok ? success : r.error);
    if (r.ok) setOpenId(null);
  }

  if (!ready) return <div role="status" aria-label="กำลังโหลด" className="h-64 animate-pulse rounded-2xl bg-neutral-soft" />;

  const stats = [
    { label: "จองวันนี้", value: bookings.filter((b) => dateKey(b.startAt) === today && !["cancelled", "rejected", "expired"].includes(b.status)).length },
    { label: "รออนุมัติ", value: bookings.filter((b) => b.status === "pending_approval").length },
    { label: "สลิปรอตรวจ", value: bookings.filter((b) => b.status === "pending_deposit" && b.slipSubmittedAt).length },
    { label: "กำลังใช้ห้อง", value: bookings.filter((b) => b.status === "checked_in").length },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-3xl font-bold text-white sm:text-4xl">สำหรับเจ้าหน้าที่</h1>
          <p className="mt-1.5 text-on-deep">บทบาทตอนนี้: <strong>{role === "owner" ? "เจ้าของ" : "พนักงาน"}</strong> (เปลี่ยนที่แผงเดโม)</p>
        </div>
      </div>

      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="สรุปภาพรวม">
        {stats.map((s) => (
          <li key={s.label} className="card p-4">
            <p className={`font-display text-4xl font-bold tabular-nums leading-tight ${s.value > 0 ? "text-brand-strong" : "text-muted"}`}>{s.value}</p>
            <p className="text-sm text-muted">{s.label}</p>
          </li>
        ))}
      </ul>

      <ActionQueue bookings={bookings} customers={customers} now={now} onOpen={openBooking} onAction={handleAction} />

      <section aria-labelledby="schedule-title" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="schedule-title" className="text-lg font-bold">ตารางห้อง · {formatDayLong(day)}</h2>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setDay(addDays(day, -1))} aria-label="วันก่อนหน้า">←</Button>
            <Button size="sm" onClick={() => setDay(today)} disabled={day === today}>วันนี้</Button>
            <Button size="sm" onClick={() => setDay(addDays(day, 1))} aria-label="วันถัดไป">→</Button>
          </div>
        </div>
        {weekdayOf(day) === RULES.closedWeekday && <p className="rounded-lg bg-warn-soft px-3 py-2 font-semibold text-warn">ร้านปิดวันอาทิตย์</p>}
        <ScheduleGrid day={day} bookings={dayBookings} customers={customers} now={now} onOpen={openBooking} />
        <ScheduleList day={day} bookings={dayBookings} customers={customers} onOpen={openBooking} />
      </section>

      <section aria-labelledby="flag-title" className="card p-4">
        <h2 id="flag-title" className="text-lg font-bold">ลูกค้าที่ต้องตรวจสอบก่อนรับจอง</h2>
        {flagged.length === 0 ? (
          <p className="mt-1 text-muted">ไม่มีลูกค้าที่ no-show ครบ 2 ครั้งใน 90 วัน</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {flagged.map((c) => (
              <li key={c.id} className="font-semibold">
                {c.name} <span className="font-normal text-busy">— ไม่มาตามนัด {noShowCount(c.id, bookings, now)} ครั้งใน 90 วัน</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <StaffBookingDialog
        key={`${openId}-${confirmNoShow}`}
        startWith={confirmNoShow ? "no_show" : null}
        booking={open}
        customer={customers.find((c) => c.id === open?.customerId)}
        bookings={bookings}
        role={role}
        now={now}
        onClose={() => setOpenId(null)}
        onAction={handleAction}
      />
    </div>
  );
}
