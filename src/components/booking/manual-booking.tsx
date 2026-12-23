"use client";

import { useMemo } from "react";
import { ROOMS } from "@/lib/constants";
import { validateRequest } from "@/lib/rules";
import { atLocal, parseTimeInput } from "@/lib/time";
import type { Booking, Customer } from "@/lib/types";

export interface ManualInput {
  roomId: number;
  start: string;
  end: string;
}

interface Props {
  day: string;
  value: ManualInput;
  customer: Customer;
  bookings: Booking[];
  now: number;
  onChange: (value: ManualInput) => void;
}

/** Parses the three fields into a request, or null while a time is incomplete. */
export function toRequest(day: string, value: ManualInput) {
  const s = parseTimeInput(value.start);
  const e = parseTimeInput(value.end);
  if (!s || !e) return null;
  return {
    roomId: value.roomId,
    startAt: atLocal(day, s.hour, s.minute),
    endAt: atLocal(day, e.hour, e.minute),
  };
}

/**
 * Free-form entry. It exists so every business rule can be seen being enforced:
 * the list below updates live and says exactly which rule a request breaks.
 */
export function ManualBooking({ day, value, customer, bookings, now, onChange }: Props) {
  const request = toRequest(day, value);
  const violations = useMemo(
    () => (request ? validateRequest(request, customer, { bookings, now }) : []),
    [request, customer, bookings, now],
  );

  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="text-sm text-muted">กรอกเวลาเองเพื่อตรวจกติกา เช่น ลองเลือกวันอาทิตย์ นอกเวลาทำการ หรือเวลาที่ไม่ตรงรอบ 30 นาที</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-sm font-semibold">
          ห้อง
          <select
            value={value.roomId}
            onChange={(e) => onChange({ ...value, roomId: Number(e.target.value) })}
            className="min-h-11 rounded-lg border border-line bg-surface px-3 font-normal"
          >
            {ROOMS.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          เริ่ม
          <input
            type="time"
            value={value.start}
            onChange={(e) => onChange({ ...value, start: e.target.value })}
            className="min-h-11 rounded-lg border border-line bg-surface px-3 font-normal"
          />
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          สิ้นสุด
          <input
            type="time"
            value={value.end}
            onChange={(e) => onChange({ ...value, end: e.target.value })}
            className="min-h-11 rounded-lg border border-line bg-surface px-3 font-normal"
          />
        </label>
      </div>

      <div className="mt-3" aria-live="polite">
        {!request ? (
          <p className="text-sm text-muted">กรอกเวลาเริ่มและสิ้นสุดให้ครบ</p>
        ) : violations.length === 0 ? (
          <p className="rounded-lg bg-free-soft px-3 py-2 text-sm font-semibold text-free">✓ ผ่านทุกเงื่อนไข จองได้</p>
        ) : (
          <div className="rounded-lg border-2 border-busy bg-busy-soft px-3 py-2 text-busy">
            <p className="text-sm font-bold">จองไม่ได้ เพราะ:</p>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {violations.map((v) => (
                <li key={v.code}>{v.message}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
