import { RULES } from "@/lib/constants";
import { formatDuration } from "@/lib/time";
import type { Customer } from "@/lib/types";
import { maxDurationFor } from "@/lib/rules";

interface Props {
  value: number;
  customer: Customer;
  onChange: (minutes: number) => void;
}

export function durationOptions(customer: Customer): number[] {
  const out: number[] = [];
  for (let m = RULES.minDurationMinutes; m <= maxDurationFor(customer); m += m < RULES.maxDurationMinutes ? 30 : 60) out.push(m);
  return out;
}

export function DurationPicker({ value, customer, onChange }: Props) {
  return (
    <fieldset className="min-w-0">
      <legend className="font-semibold">ระยะเวลา</legend>
      <div className="-mx-4 mt-1 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {durationOptions(customer).map((m) => {
          const long = m > RULES.maxDurationMinutes;
          return (
            <label key={m} className="relative shrink-0 cursor-pointer">
              <input
                type="radio"
                name="duration"
                value={m}
                checked={value === m}
                onChange={() => onChange(m)}
                className="peer sr-only"
              />
              <span className="keycap inline-flex min-h-11 items-center whitespace-nowrap rounded-lg border border-line bg-surface px-3 text-sm font-semibold peer-checked:border-deep peer-checked:bg-brand peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand">
                {formatDuration(m)}
                {long && <span className="ml-1 text-xs font-normal">(รออนุมัติ)</span>}
              </span>
            </label>
          );
        })}
      </div>
      <p className="mt-1 text-sm text-muted">
        {customer.type === "corporate"
          ? "ลูกค้าองค์กรจองเกิน 4 ชม. ได้ (สูงสุด 8 ชม.) โดยเจ้าของร้านต้องอนุมัติ"
          : `จองได้ ${RULES.minDurationMinutes / 60}–${RULES.maxDurationMinutes / 60} ชั่วโมง ต่อครั้ง`}
      </p>
    </fieldset>
  );
}
