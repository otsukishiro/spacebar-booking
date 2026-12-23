"use client";

import Link from "next/link";
import { useMemo } from "react";
import { BookingCard } from "@/components/booking/booking-card";
import { useStore } from "@/store/booking-store";

const DONE = new Set(["completed", "cancelled", "rejected", "expired", "no_show"]);

export default function MyBookingsPage() {
  const { ready, bookings, currentCustomer } = useStore();

  const mine = useMemo(
    () => bookings.filter((b) => b.customerId === currentCustomer.id).sort((a, b) => b.startAt - a.startAt),
    [bookings, currentCustomer.id],
  );
  const active = mine.filter((b) => !DONE.has(b.status));
  const past = mine.filter((b) => DONE.has(b.status));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-white sm:text-4xl">การจองของฉัน</h1>
        <p className="mt-1.5 text-on-deep">แสดงการจองของ {currentCustomer.name} (เปลี่ยนผู้ใช้ได้ที่แผงเดโมด้านบน)</p>
      </div>

      {!ready ? (
        <div role="status" aria-label="กำลังโหลด" className="space-y-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-neutral-soft" />)}
        </div>
      ) : mine.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center">
          <p className="text-lg font-bold">ยังไม่มีการจอง</p>
          <p className="mt-1 text-muted">เริ่มจองห้องประชุมแรกของคุณได้เลย</p>
          <Link href="/" className="mt-4 inline-flex min-h-11 items-center keycap rounded-lg border border-deep bg-brand px-5 font-semibold text-white">จองห้อง</Link>
        </div>
      ) : (
        <>
          <section aria-labelledby="active-title">
            <h2 id="active-title" className="text-lg font-bold text-white">กำลังดำเนินการ ({active.length})</h2>
            {active.length === 0 ? (
              <p className="mt-2 card p-5 text-muted">ไม่มีการจองที่กำลังดำเนินการ</p>
            ) : (
              <ul className="mt-2 grid gap-3 md:grid-cols-2">{active.map((b) => <BookingCard key={b.id} booking={b} />)}</ul>
            )}
          </section>
          {past.length > 0 && (
            <section aria-labelledby="past-title">
              <h2 id="past-title" className="text-lg font-bold">ประวัติ ({past.length})</h2>
              <ul className="mt-2 grid gap-3 md:grid-cols-2">{past.map((b) => <BookingCard key={b.id} booking={b} />)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
