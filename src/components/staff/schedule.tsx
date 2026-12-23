"use client";

import { ROOMS } from "@/lib/constants";
import { holdsRoom } from "@/lib/rules";
import { MINUTE, atLocal, formatClock, formatRange } from "@/lib/time";
import type { Booking, Customer } from "@/lib/types";
import { STATUS_META, StatusBadge } from "@/components/status/status-badge";

const GRID_START = 8;
const GRID_END = 20;
const HOURS = Array.from({ length: GRID_END - GRID_START }, (_, i) => GRID_START + i);
const PX_PER_HOUR = 56;

/** Left edge carries the status colour; the label carries the meaning. */
const BAR: Record<string, string> = {
  pending_approval: "border-warn bg-warn-soft text-warn",
  pending_deposit: "border-warn bg-warn-soft text-warn border-dashed",
  confirmed: "border-free bg-free-soft text-free",
  customer_confirmed: "border-free bg-free-soft text-free",
  checked_in: "border-info bg-info-soft text-info",
  completed: "border-line bg-neutral-soft text-muted",
  no_show: "border-busy bg-busy-soft text-busy",
};

const isShown = (b: Booking) => holdsRoom(b.status) || b.status === "no_show";

interface Props {
  day: string;
  bookings: Booking[];
  customers: Customer[];
  now: number;
  onOpen: (id: string) => void;
}

/** Rooms × time grid (md and up). Mobile gets <ScheduleList/> instead. */
export function ScheduleGrid({ day, bookings, customers, now, onOpen }: Props) {
  const dayStart = atLocal(day, GRID_START);
  const nowTop = ((now - dayStart) / MINUTE / 60) * PX_PER_HOUR;
  const showNow = nowTop >= 0 && nowTop <= HOURS.length * PX_PER_HOUR;

  return (
    <div className="hidden overflow-x-auto card md:block">
      <div className="grid min-w-[40rem]" style={{ gridTemplateColumns: "3.5rem repeat(4, minmax(0, 1fr))" }}>
        <div />
        {ROOMS.map((r) => (
          <div key={r.id} className="border-l border-line px-2 py-2 text-center font-bold">{r.name}</div>
        ))}

        <div className="relative" style={{ height: HOURS.length * PX_PER_HOUR }}>
          {HOURS.map((h, i) => (
            <span key={h} className="absolute right-2 -translate-y-1/2 text-xs text-muted" style={{ top: i * PX_PER_HOUR + 8 }}>
              {String(h).padStart(2, "0")}:00
            </span>
          ))}
        </div>

        {ROOMS.map((room) => (
          <div key={room.id} className="relative border-l border-line" style={{ height: HOURS.length * PX_PER_HOUR }}>
            {HOURS.map((h, i) => (
              <div key={h} className="absolute inset-x-0 border-t border-line/70" style={{ top: i * PX_PER_HOUR }} />
            ))}
            {showNow && <div aria-hidden className="absolute inset-x-0 z-10 border-t-2 border-busy" style={{ top: nowTop }} />}
            {bookings
              .filter((b) => b.roomId === room.id && isShown(b) && b.startAt >= atLocal(day, 0) && b.startAt < atLocal(day, 24))
              .map((b) => {
                const top = ((b.startAt - dayStart) / MINUTE / 60) * PX_PER_HOUR;
                const height = Math.max(((b.endAt - b.startAt) / MINUTE / 60) * PX_PER_HOUR - 2, 28);
                const who = customers.find((c) => c.id === b.customerId)?.name ?? "";
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onOpen(b.id)}
                    style={{ top, height }}
                    className={`absolute inset-x-1 flex flex-col items-start overflow-hidden rounded-md border border-l-4 px-2 py-1 text-left text-sm leading-tight transition-shadow hover:shadow-md ${BAR[b.status] ?? BAR.completed}`}
                  >
                    <span className="sr-only">{room.name} </span>
                    <span className="block font-bold">{formatClock(b.startAt)} {who} </span>
                    <span className="block truncate">{STATUS_META[b.status].label}</span>
                    <span className="sr-only"> ถึง {formatClock(b.endAt)} {b.id}</span>
                  </button>
                );
              })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Mobile schedule: one card per booking, sorted by time. */
export function ScheduleList({ day, bookings, customers, onOpen }: Omit<Props, "now">) {
  const rows = bookings
    .filter((b) => atLocal(day, 0) <= b.startAt && b.startAt < atLocal(day, 24) && isShown(b))
    .sort((a, b) => a.startAt - b.startAt);

  if (rows.length === 0) return <p className="md:hidden text-muted">ไม่มีการจองในวันนี้</p>;

  return (
    <ul className="space-y-2 md:hidden">
      {rows.map((b) => (
        <li key={b.id}>
          <button type="button" onClick={() => onOpen(b.id)} className="w-full card p-3 text-left">
            <span className="flex items-center justify-between gap-2">
              <span className="font-bold">{formatRange(b.startAt, b.endAt)} · {ROOMS.find((r) => r.id === b.roomId)?.name}</span>
              <StatusBadge status={b.status} />
            </span>
            <span className="mt-1 block text-sm text-muted">{customers.find((c) => c.id === b.customerId)?.name} · {b.id}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
