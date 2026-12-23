import Link from "next/link";
import { ROOMS } from "@/lib/constants";
import { formatBaht } from "@/lib/pricing";
import { dateKey, formatDayShort, formatDuration, formatRange, MINUTE } from "@/lib/time";
import type { Booking } from "@/lib/types";
import { DepositBadge, StatusBadge } from "@/components/status/status-badge";

export function BookingCard({ booking }: { booking: Booking }) {
  const room = ROOMS.find((r) => r.id === booking.roomId)?.name;
  const [weekday, dayOfMonth, month] = formatDayShort(dateKey(booking.startAt)).split(" ");
  return (
    <li>
      <Link
        href={`/bookings/${booking.id}`}
        className="flex h-full gap-4 card p-4 transition-colors hover:border-brand"
      >
        <p className="w-14 shrink-0 self-start rounded-lg bg-brand-soft py-2 text-center text-sm font-semibold leading-tight text-brand-strong">
          {weekday} <span className="block font-display text-2xl font-bold">{dayOfMonth} </span>{month}
        </p>
        <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold">{booking.id} · {room}</span>
          <StatusBadge status={booking.status} />
        </div>
        <p className="mt-1 font-semibold">{formatRange(booking.startAt, booking.endAt)} น.</p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
          {formatDuration((booking.endAt - booking.startAt) / MINUTE)} · {formatBaht(booking.totalAmount)}
          {booking.depositAmount > 0 && <DepositBadge status={booking.depositStatus} />}
        </p>
        </div>
      </Link>
    </li>
  );
}
