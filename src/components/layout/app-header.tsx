"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "@/store/booking-store";
import { formatClock, formatDayShort, dateKey } from "@/lib/time";
import { Button } from "@/components/ui/button";

const NAV = [
  { href: "/", label: "จองห้อง" },
  { href: "/bookings", label: "การจองของฉัน" },
  { href: "/staff", label: "สำหรับเจ้าหน้าที่" },
] as const;

/** Logo mark: the space key with its ⎵ legend. */
function SpacebarKey() {
  return (
    <svg aria-hidden viewBox="0 0 40 22" className="h-5 w-9">
      <rect x="0.5" y="2" width="39" height="19.5" rx="5" fill="#7fb5ab" />
      <rect x="0.5" y="0.5" width="39" height="17.5" rx="5" fill="#ffffff" />
      <path d="M11 7.5v4h18v-4" fill="none" stroke="#0f766e" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const TYPE_LABEL = { regular: "ลูกค้าทั่วไป", member: "สมาชิก", corporate: "องค์กร" } as const;

export function AppHeader() {
  const pathname = usePathname();
  const { ready, now, customers, currentCustomer, setCustomerId, role, setRole, advanceClock, resetClock, resetDemo, clockOffset } = useStore();
  const isStaffArea = pathname.startsWith("/staff");

  return (
    <header className="on-deep relative bg-deep text-white">
      {/* The band continues behind the page title. */}
      <div aria-hidden className="absolute inset-x-0 top-full h-48 bg-deep sm:h-52" />
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/" className="font-display text-xl font-bold tracking-wide text-white">
          <span className="flex items-center gap-2.5">
            <SpacebarKey />
            SPACEBAR
          </span>
          <span className="sr-only"> หน้าแรก</span>
        </Link>
        <nav aria-label="เมนูหลัก" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {NAV.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold ${active ? "bg-white text-brand-strong" : "text-on-deep hover:bg-white/10 hover:text-white"}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <p className="ml-auto text-sm text-on-deep" aria-live="off">
          {ready ? (
            <>
              <span className="sr-only">เวลาในระบบ: </span>
              {formatDayShort(dateKey(now))} {formatClock(now)} น.
              {clockOffset !== 0 && <span className="ml-1 rounded bg-warn-soft px-1.5 text-xs font-semibold text-warn">เวลาจำลอง</span>}
            </>
          ) : (
            "กำลังโหลด…"
          )}
        </p>
      </div>

      <details className="border-t border-white/15">
        <summary className="mx-auto flex max-w-6xl cursor-pointer list-none items-center gap-2 px-4 py-2 text-sm font-semibold text-on-deep hover:text-white sm:px-6">
          <span aria-hidden>⚙</span> แผงเดโม (จำลองผู้ใช้และเวลา)
          <span className="ml-auto font-normal">
            {isStaffArea ? `บทบาท: ${role === "owner" ? "เจ้าของ" : "พนักงาน"}` : `ผู้ใช้: ${currentCustomer.name} (${TYPE_LABEL[currentCustomer.type]})`}
          </span>
        </summary>
        <div className="mx-auto grid max-w-6xl gap-4 px-4 pb-4 pt-1 sm:grid-cols-3 sm:px-6">
          <label className="grid gap-1 text-sm font-semibold">
            ลูกค้า (จำลองผู้ใช้ LINE)
            <select
              value={currentCustomer.id}
              onChange={(e) => setCustomerId(e.target.value)}
              className="min-h-11 rounded-lg border border-line bg-surface px-3 font-normal text-ink"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {TYPE_LABEL[c.type]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            บทบาทฝั่งร้าน
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as "staff" | "owner")}
              className="min-h-11 rounded-lg border border-line bg-surface px-3 font-normal text-ink"
            >
              <option value="staff">พนักงาน</option>
              <option value="owner">เจ้าของ</option>
            </select>
          </label>
          <div className="grid gap-1 text-sm font-semibold">
            เลื่อนเวลาในระบบ
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => advanceClock(30)}>+30 นาที</Button>
              <Button size="sm" onClick={() => advanceClock(60)}>+1 ชม.</Button>
              <Button size="sm" onClick={resetClock} disabled={clockOffset === 0}>เวลาจริง</Button>
              <Button size="sm" variant="danger" onClick={() => { if (window.confirm("รีเซ็ตข้อมูลเดโมทั้งหมด?")) resetDemo(); }}>
                รีเซ็ตเดโม
              </Button>
            </div>
          </div>
        </div>
      </details>
    </header>
  );
}
