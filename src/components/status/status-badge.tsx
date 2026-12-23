import type { BookingStatus, DepositStatus } from "@/lib/types";

type Tone = "free" | "busy" | "warn" | "info" | "neutral";

const TONE: Record<Tone, string> = {
  free: "bg-free-soft text-free",
  busy: "bg-busy-soft text-busy",
  warn: "bg-warn-soft text-warn",
  info: "bg-info-soft text-info",
  neutral: "bg-neutral-soft text-muted",
};

export const STATUS_META: Record<BookingStatus, { label: string; tone: Tone; icon: string; hint: string }> = {
  pending_approval: { label: "รออนุมัติ", tone: "warn", icon: "…", hint: "ทางร้านกำลังตรวจสอบคำขอ" },
  pending_deposit: { label: "รอมัดจำ", tone: "warn", icon: "฿", hint: "โอนมัดจำและส่งสลิปภายในเวลาที่กำหนด" },
  confirmed: { label: "ยืนยันแล้ว", tone: "free", icon: "✓", hint: "ห้องของคุณถูกจองเรียบร้อย" },
  customer_confirmed: { label: "ลูกค้ายืนยันมา", tone: "free", icon: "✓✓", hint: "แจ้งว่าจะมาตามนัดแล้ว" },
  checked_in: { label: "กำลังใช้ห้อง", tone: "info", icon: "▶", hint: "เช็กอินแล้ว" },
  completed: { label: "เสร็จสิ้น", tone: "neutral", icon: "■", hint: "ใช้งานเสร็จสิ้น" },
  cancelled: { label: "ยกเลิก", tone: "neutral", icon: "×", hint: "การจองถูกยกเลิก" },
  rejected: { label: "ไม่อนุมัติ", tone: "busy", icon: "×", hint: "คำขอไม่ได้รับการอนุมัติ" },
  expired: { label: "หมดอายุ", tone: "neutral", icon: "◌", hint: "ไม่ได้ส่งสลิปภายในเวลา" },
  no_show: { label: "ไม่มาตามนัด", tone: "busy", icon: "!", hint: "ไม่มาภายใน 30 นาที ห้องถูกปล่อยแล้ว" },
};

export const DEPOSIT_META: Record<DepositStatus, { label: string; tone: Tone }> = {
  not_required: { label: "ไม่ต้องมัดจำ", tone: "neutral" },
  pending: { label: "ยังไม่ชำระ", tone: "warn" },
  paid: { label: "ชำระมัดจำแล้ว", tone: "free" },
  refunded: { label: "คืนมัดจำแล้ว", tone: "info" },
  forfeited: { label: "ริบมัดจำ", tone: "busy" },
  waived: { label: "ยกเว้นการริบ (คืนมัดจำ)", tone: "info" },
  void: { label: "ยกเลิกมัดจำ", tone: "neutral" },
};

/** Status is shown with text AND an icon, never colour alone. */
export function StatusBadge({ status }: { status: BookingStatus }) {
  const meta = STATUS_META[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-semibold ${TONE[meta.tone]}`}>
      <span aria-hidden className="text-xs">{meta.icon}</span>
      {meta.label}
    </span>
  );
}

export function DepositBadge({ status }: { status: DepositStatus }) {
  const meta = DEPOSIT_META[status];
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-sm font-semibold ${TONE[meta.tone]}`}>{meta.label}</span>;
}
