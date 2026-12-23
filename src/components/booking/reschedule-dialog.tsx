"use client";

import { useMemo, useState } from "react";
import { slotsForRoom } from "@/lib/availability";
import { ROOMS } from "@/lib/constants";
import { dayStatus } from "@/lib/rules";
import { MINUTE, dateKey, formatClock } from "@/lib/time";
import type { Booking, Customer } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";

interface Props {
  open: boolean;
  booking: Booking;
  customer: Customer;
  bookings: Booking[];
  now: number;
  onClose: () => void;
  onConfirm: (roomId: number, startAt: number, endAt: number) => void;
}

export function RescheduleDialog({ open, booking, customer, bookings, now, onClose, onConfirm }: Props) {
  const [day, setDay] = useState(() => dateKey(booking.startAt));
  const [roomId, setRoomId] = useState(booking.roomId);
  const [startAt, setStartAt] = useState<number | "">("");
  const minutes = (booking.endAt - booking.startAt) / MINUTE;

  const status = dayStatus(day, now);
  const free = useMemo(
    () =>
      status === "open"
        ? slotsForRoom(roomId, day, minutes, customer, { bookings, now, ignoreBookingId: booking.id }).filter((s) => s.available && !(roomId === booking.roomId && s.startAt === booking.startAt))
        : [],
    [status, roomId, day, minutes, customer, bookings, now, booking.id, booking.roomId, booking.startAt],
  );
  const valid = startAt !== "" && free.some((s) => s.startAt === startAt);

  return (
    <Modal open={open} title="เลื่อนการจอง" onClose={onClose}>
      <p className="text-sm text-muted">ระยะเวลาเท่าเดิม ({minutes / 60} ชม.) เลื่อนได้ฟรีก่อนเริ่ม 4 ชั่วโมง</p>
      <div className="mt-3 grid gap-3">
        <label className="grid gap-1 text-sm font-semibold">
          วันที่ใหม่
          <input type="date" value={day} onChange={(e) => { setDay(e.target.value); setStartAt(""); }} className="min-h-11 rounded-lg border border-line px-3 font-normal" />
        </label>
        {status !== "open" && <p role="alert" className="text-sm font-semibold text-busy">วันนี้จองไม่ได้ (ปิดทำการ / อยู่นอกช่วงจอง)</p>}
        <label className="grid gap-1 text-sm font-semibold">
          ห้อง
          <select value={roomId} onChange={(e) => { setRoomId(Number(e.target.value)); setStartAt(""); }} className="min-h-11 rounded-lg border border-line px-3 font-normal">
            {ROOMS.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          เวลาเริ่มที่ว่าง
          <select value={startAt} onChange={(e) => setStartAt(e.target.value ? Number(e.target.value) : "")} className="min-h-11 rounded-lg border border-line px-3 font-normal" disabled={free.length === 0}>
            <option value="">{free.length === 0 ? "ไม่มีเวลาว่าง" : "เลือกเวลา"}</option>
            {free.map((s) => <option key={s.startAt} value={s.startAt}>{formatClock(s.startAt)}–{formatClock(s.endAt)}</option>)}
          </select>
        </label>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button onClick={onClose}>ยกเลิก</Button>
        <Button variant="primary" disabled={!valid} onClick={() => { if (startAt !== "") onConfirm(roomId, startAt, startAt + booking.endAt - booking.startAt); }}>
          ยืนยันการเลื่อน
        </Button>
      </div>
    </Modal>
  );
}
