import Link from "next/link";
import { ROOMS } from "@/lib/constants";
import { formatBaht } from "@/lib/pricing";
import { formatBookingWhen, formatDuration, MINUTE } from "@/lib/time";
import type { Booking } from "@/lib/types";
import { DepositBadge, StatusBadge } from "@/components/status/status-badge";

export function BookingCard({ booking }: { booking: Booking }) {
  const room = ROOMS.find((r) => r.id === booking.roomId)?.name;
  return (
    <li>
      <Link
        href={`/bookings/${booking.id}`}
        className="block rounded-xl border border-line bg-surface p-4 transition-shadow hover:shadow-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold">{booking.id} · {room}</span>
          <StatusBadge status={booking.status} />
        </div>
        <p className="mt-1 font-semibold">{formatBookingWhen(booking.startAt, booking.endAt)} น.</p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
          {formatDuration((booking.endAt - booking.startAt) / MINUTE)} · {formatBaht(booking.totalAmount)}
          {booking.depositAmount > 0 && <DepositBadge status={booking.depositStatus} />}
        </p>
      </Link>
    </li>
  );
}
