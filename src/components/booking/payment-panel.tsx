"use client";

import { useState } from "react";
import { RULES } from "@/lib/constants";
import { formatBaht } from "@/lib/pricing";
import { MINUTE, formatCountdown } from "@/lib/time";
import type { Booking } from "@/lib/types";
import { Button } from "@/components/ui/button";

/** Decorative stand-in for a PromptPay QR code (the demo never moves money). */
function FakeQr() {
  const cells = Array.from({ length: 169 }, (_, i) => ((i * 7 + Math.floor(i / 13) * 3) % 5 < 2 ? 1 : 0));
  return (
    <svg viewBox="0 0 13 13" role="img" aria-label="QR PromptPay ตัวอย่าง" className="h-36 w-36 rounded-lg border border-line bg-white p-2">
      {cells.map((on, i) => (on ? <rect key={i} x={i % 13} y={Math.floor(i / 13)} width="1" height="1" fill="#1c1917" /> : null))}
      {[[0, 0], [10, 0], [0, 10]].map(([x, y]) => (
        <g key={`${x}${y}`}>
          <rect x={x} y={y} width="3" height="3" fill="#1c1917" />
          <rect x={x + 0.5} y={y + 0.5} width="2" height="2" fill="#fff" />
          <rect x={x + 1} y={y + 1} width="1" height="1" fill="#1c1917" />
        </g>
      ))}
    </svg>
  );
}

interface Props {
  booking: Booking;
  now: number;
  onSubmitSlip: () => void;
}

export function PaymentPanel({ booking, now, onSubmitSlip }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const notImage = file !== null && !file.type.startsWith("image/");
  const due = booking.depositDueAt ?? now;
  const remaining = due - now;
  const urgent = remaining < 5 * MINUTE;

  if (booking.slipSubmittedAt) {
    return (
      <section aria-labelledby="pay-title" className="rounded-2xl border-2 border-info bg-info-soft p-5 text-info">
        <h2 id="pay-title" className="text-lg font-bold">ได้รับสลิปแล้ว กำลังตรวจสอบ</h2>
        <p className="mt-1">พนักงานกำลังตรวจสอบสลิปมัดจำ {formatBaht(booking.depositAmount)} เมื่อผ่านแล้วเราจะแจ้งยืนยันผ่าน LINE</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="pay-title" className="rounded-2xl border-2 border-warn bg-surface p-5">
      <h2 id="pay-title" className="text-lg font-bold text-warn">โอนมัดจำเพื่อยืนยันการจอง</h2>
      {booking.slipRejectedCount > 0 && (
        <p role="alert" className="mt-2 rounded-lg bg-busy-soft px-3 py-2 font-semibold text-busy">สลิปก่อนหน้าไม่ถูกต้อง กรุณาแนบสลิปใหม่</p>
      )}
      <div className="mt-3 flex flex-col gap-5 sm:flex-row">
        <FakeQr />
        <div className="flex-1 space-y-3">
          <p className="font-display text-3xl font-bold">{formatBaht(booking.depositAmount)}</p>
          <p className={`rounded-lg px-3 py-2 font-semibold tabular-nums ${urgent ? "bg-busy-soft text-busy" : "bg-warn-soft text-warn"}`} role="timer" aria-label="เวลาที่เหลือในการส่งสลิป">
            เหลือเวลา {formatCountdown(remaining)} นาที
            <span className="block text-sm font-normal text-muted">เกิน {RULES.slipHoldMinutes} นาที ห้องจะถูกปล่อยอัตโนมัติ</span>
          </p>
          <div className="relative">
            <input
              id="slip"
              type="file"
              accept="image/*"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="peer sr-only"
            />
            {/* The native control shows English text that cannot be translated, so the label is the button. */}
            <label
              htmlFor="slip"
              className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-line px-3 py-2 hover:border-brand hover:bg-brand-soft peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand"
            >
              <span className="shrink-0 font-semibold text-brand-strong">{file ? "เปลี่ยนรูป" : "แนบรูปสลิป"}</span>
              <span className="min-w-0 truncate text-sm text-muted">{file ? file.name : "JPG หรือ PNG"}</span>
            </label>
          </div>
          <Button
            variant="primary"
            loading={sending}
            disabled={!file || notImage}
            onClick={() => { setSending(true); window.setTimeout(() => { onSubmitSlip(); setSending(false); }, 700); }}
          >
            {sending ? "กำลังส่งสลิป…" : "ส่งสลิป"}
          </Button>
          {notImage ? (
            <p role="alert" className="text-sm font-semibold text-busy">ไฟล์นี้ไม่ใช่รูปภาพ กรุณาเลือกภาพสลิป เช่น JPG หรือ PNG</p>
          ) : (
            !file && <p className="text-sm text-muted">เลือกภาพสลิปก่อนจึงจะส่งได้ (เดโม: ใช้รูปใดก็ได้ ไฟล์ไม่ถูกอัปโหลด)</p>
          )}
        </div>
      </div>
    </section>
  );
}
