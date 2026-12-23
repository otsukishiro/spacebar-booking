"use client";

import { RULES } from "@/lib/constants";
import { dayStatus, lastBookableDate } from "@/lib/rules";
import { addDays, dateKey, formatDayLong, formatDayShort, weekdayOf } from "@/lib/time";

interface Props {
  value: string;
  now: number;
  onChange: (day: string) => void;
}

export function DatePicker({ value, now, onChange }: Props) {
  const status = dayStatus(value, now);
  const today = dateKey(now);
  const quick: string[] = [];
  for (let i = 0; quick.length < 6 && i < 14; i++) {
    const d = addDays(today, i);
    if (weekdayOf(d) !== RULES.closedWeekday) quick.push(d);
  }

  const message =
    status === "closed_day"
      ? "ร้านปิดวันอาทิตย์ (เปิดจันทร์–เสาร์) กรุณาเลือกวันอื่น"
      : status === "past"
        ? "วันที่นี้ผ่านไปแล้ว กรุณาเลือกวันอื่น"
        : status === "too_far"
          ? `จองล่วงหน้าได้ไม่เกิน ${RULES.maxAdvanceDays} วัน (ถึง ${formatDayShort(lastBookableDate(now))})`
          : null;

  return (
    // min-w-0: a grid item otherwise grows to fit the scrolling chips and overflows narrow phones.
    <div className="min-w-0">
      <label htmlFor="booking-date" className="block font-semibold">วันที่</label>
      <input
        id="booking-date"
        type="date"
        value={value}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        aria-invalid={message ? true : undefined}
        aria-describedby="date-help"
        className={`mt-1 min-h-11 w-full rounded-lg border bg-surface px-3 ${message ? "border-busy" : "border-line"}`}
      />
      <p id="date-help" className={`mt-1 text-sm ${message ? "font-semibold text-busy" : "text-muted"}`} role={message ? "alert" : undefined}>
        {message ?? formatDayLong(value)}
      </p>
      <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="เลือกวันด่วน">
        {quick.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => onChange(d)}
            aria-pressed={d === value}
            className={`keycap min-h-11 shrink-0 rounded-lg border px-3 text-sm font-semibold ${d === value ? "border-deep bg-brand text-white" : "border-line bg-surface hover:bg-neutral-soft"}`}
          >
            {d === today ? "วันนี้" : formatDayShort(d)}
          </button>
        ))}
      </div>
    </div>
  );
}
