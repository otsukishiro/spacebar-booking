import { RULES } from "@/lib/constants";
import { formatBaht, quote } from "@/lib/pricing";
import { isFlagged, needsOwnerApproval } from "@/lib/rules";
import { MINUTE, formatDayLong, formatDuration, formatRange, dateKey } from "@/lib/time";
import type { Booking, Customer, Room } from "@/lib/types";
import { Button } from "@/components/ui/button";

export interface Selection {
  room: Room;
  startAt: number;
  endAt: number;
}

interface Props {
  selection: Selection | null;
  customer: Customer;
  bookings: Booking[];
  now: number;
  submitting: boolean;
  /** The typed time breaks a rule: hide the price and explain instead of offering to submit. */
  invalid: boolean;
  onSubmit: () => void;
  onClear: () => void;
}

/** What will happen to the request, so the customer knows before pressing the button. */
export function expectedOutcome(customer: Customer, minutes: number, bookings: Booking[], now: number): string {
  if (needsOwnerApproval(customer, minutes)) return "รอเจ้าของร้านอนุมัติ (องค์กรจองเกิน 4 ชม.) แล้วจึงมัดจำ";
  if (isFlagged(customer, bookings, now)) return "รอพนักงานตรวจสอบ (ไม่มาตามนัด 2 ครั้งใน 90 วัน) แล้วจึงมัดจำ";
  if (customer.type === "member") return "ยืนยันทันที — สมาชิกไม่ต้องมัดจำ";
  return `ห้องถูกกันไว้ ${RULES.slipHoldMinutes} นาที เพื่อรอสลิปมัดจำ`;
}

export function BookingSummary({ selection, customer, bookings, now, submitting, invalid, onSubmit, onClear }: Props) {
  if (!selection || invalid) {
    return (
      <section aria-labelledby="summary-title" className="rounded-2xl border border-dashed border-line bg-surface p-5">
        <h2 id="summary-title" className="text-lg font-bold">สรุปการจอง</h2>
        <p className="mt-2 text-muted">{invalid ? "เวลาที่กรอกยังจองไม่ได้ แก้ตามรายการสีแดงแล้วราคาและปุ่มส่งคำขอจะแสดงที่นี่" : "เลือกเวลาเริ่มที่ว่าง แล้วราคา มัดจำ และเงื่อนไขจะแสดงที่นี่"}</p>
      </section>
    );
  }

  const minutes = (selection.endAt - selection.startAt) / MINUTE;
  const price = quote(minutes, customer);

  return (
    <section aria-labelledby="summary-title" className="rounded-2xl border-2 border-brand bg-surface p-5 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <h2 id="summary-title" className="text-lg font-bold">สรุปการจอง</h2>
        <button type="button" onClick={onClear} className="rounded px-2 py-1 text-sm font-semibold text-muted underline">
          ล้างที่เลือก
        </button>
      </div>

      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-muted">ห้อง</dt>
        <dd className="font-semibold">{selection.room.name}</dd>
        <dt className="text-muted">วันที่</dt>
        <dd className="font-semibold">{formatDayLong(dateKey(selection.startAt))}</dd>
        <dt className="text-muted">เวลา</dt>
        <dd className="font-semibold">{formatRange(selection.startAt, selection.endAt)} น. ({formatDuration(minutes)})</dd>
      </dl>

      <div className="mt-4 rounded-xl bg-canvas p-4">
        <p className="flex items-baseline justify-between">
          <span className="text-muted">ราคารวม</span>
          <span className="text-2xl font-extrabold">{formatBaht(price.total)}</span>
        </p>
        {price.depositRequired ? (
          <>
            <p className="mt-1 flex justify-between font-semibold text-brand-strong">
              <span>มัดจำตอนนี้ ({RULES.depositPercent}%)</span>
              <span>{formatBaht(price.deposit)}</span>
            </p>
            <p className="flex justify-between text-muted">
              <span>ชำระที่ร้าน</span>
              <span>{formatBaht(price.balance)}</span>
            </p>
          </>
        ) : (
          <p className="mt-1 font-semibold text-free">สมาชิก: ไม่ต้องมัดจำ ชำระที่ร้าน {formatBaht(price.total)}</p>
        )}
        <p className="mt-2 text-xs text-warn">* ราคา {RULES.pricePerHour}฿/ชม. เป็นค่าตัวอย่าง รอเจ้าของร้านยืนยัน</p>
      </div>

      <p className="mt-3 rounded-lg bg-info-soft px-3 py-2 text-sm font-medium text-info">
        หลังกดส่ง: {expectedOutcome(customer, minutes, bookings, now)}
      </p>

      <details className="mt-3 text-sm" open>
        <summary className="cursor-pointer font-semibold">เงื่อนไขสำคัญ</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
          {price.depositRequired && <li>ส่งสลิปมัดจำภายใน {RULES.slipHoldMinutes} นาที ไม่เช่นนั้นห้องจะถูกปล่อยอัตโนมัติ</li>}
          <li>ยกเลิก/เลื่อนได้ฟรีก่อนเริ่ม {RULES.freeCancelMinutes / 60} ชม. หลังจากนั้นหรือไม่มา มัดจำจะไม่ถูกคืน</li>
          <li>มาสายเกิน {RULES.noShowGraceMinutes} นาที ห้องจะถูกปล่อยและถือว่าไม่มาตามนัด</li>
          <li>เว้น {RULES.bufferMinutes} นาทีหลังการจองเพื่อทำความสะอาดห้อง</li>
        </ul>
      </details>

      <Button variant="primary" className="mt-4 w-full" onClick={onSubmit} loading={submitting}>
        {submitting ? "กำลังส่งคำขอ…" : "ส่งคำขอจอง"}
      </Button>
    </section>
  );
}
