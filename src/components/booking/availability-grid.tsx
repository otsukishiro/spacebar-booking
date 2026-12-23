"use client";

import { useMemo, useState } from "react";
import { SLOT_REASON_SHORT, SLOT_REASON_TEXT, countAvailable, slotsForRoom, type Slot } from "@/lib/availability";
import { ROOMS } from "@/lib/constants";
import { formatClock, formatDayLong } from "@/lib/time";
import type { Booking, Customer, Room } from "@/lib/types";

interface Props {
  day: string;
  durationMinutes: number;
  customer: Customer;
  bookings: Booking[];
  now: number;
  selected: { roomId: number; startAt: number } | null;
  onSelect: (room: Room, slot: Slot) => void;
}

export function AvailabilityGrid({ day, durationMinutes, customer, bookings, now, selected, onSelect }: Props) {
  const [activeRoom, setActiveRoom] = useState<number>(ROOMS[0].id);

  const perRoom = useMemo(
    () =>
      ROOMS.map((room) => ({
        room,
        slots: slotsForRoom(room.id, day, durationMinutes, customer, { bookings, now }),
      })),
    [day, durationMinutes, customer, bookings, now],
  );

  const totalFree = perRoom.reduce((sum, r) => sum + countAvailable(r.slots), 0);

  return (
    <div>
      <h2 className="text-lg font-bold">เลือกเวลาเริ่ม · {formatDayLong(day)}</h2>
      <p className="text-sm text-muted" role="status">
        {totalFree > 0
          ? `มีช่วงเวลาว่าง ${totalFree} ช่วง ใน ${perRoom.filter((r) => countAvailable(r.slots) > 0).length} ห้อง`
          : "ไม่มีช่วงเวลาว่างสำหรับระยะเวลานี้ในวันที่เลือก"}
      </p>

      <Legend />

      <div role="group" aria-label="เลือกห้อง" className="mt-3 flex gap-2 overflow-x-auto pb-1 lg:hidden">
        {perRoom.map(({ room, slots }) => {
          const free = countAvailable(slots);
          return (
            <button
              key={room.id}
              type="button"
              aria-pressed={activeRoom === room.id}
              onClick={() => setActiveRoom(room.id)}
              className={`min-h-11 shrink-0 rounded-lg border px-4 text-sm font-semibold ${activeRoom === room.id ? "border-brand bg-brand text-white" : "border-line bg-surface"}`}
            >
              {room.name}
              <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${activeRoom === room.id ? "bg-white text-brand-strong" : free > 0 ? "bg-free-soft text-free" : "bg-neutral-soft text-muted"}`}>
                {free > 0 ? `ว่าง ${free}` : "เต็ม"}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        {perRoom.map(({ room, slots }) => {
          const free = countAvailable(slots);
          return (
            <section
              key={room.id}
              aria-labelledby={`room-${room.id}`}
              className={`rounded-xl border border-line bg-surface p-3 ${activeRoom === room.id ? "" : "max-lg:hidden"}`}
            >
              <h3 id={`room-${room.id}`} className="flex items-center justify-between font-bold">
                {room.name}
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${free > 0 ? "bg-free-soft text-free" : "bg-busy-soft text-busy"}`}>
                  {free > 0 ? `ว่าง ${free}` : "เต็ม"}
                </span>
              </h3>
              <ul className="mt-2 grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                {slots.map((slot) => {
                  const isSelected = selected?.roomId === room.id && selected.startAt === slot.startAt;
                  const time = formatClock(slot.startAt);
                  return (
                    <li key={slot.startAt}>
                      {slot.available ? (
                        <button
                          type="button"
                          onClick={() => onSelect(room, slot)}
                          aria-pressed={isSelected}
                          aria-label={`${room.name} ${time} ถึง ${formatClock(slot.endAt)} ว่าง`}
                          className={`min-h-10 w-full rounded-md border-2 text-sm font-semibold ${isSelected ? "border-brand bg-brand text-white" : "border-free bg-free-soft text-free hover:bg-free hover:text-white"}`}
                        >
                          {time}
                        </button>
                      ) : (
                        <span
                          role="img"
                          aria-label={`${room.name} ${time} ไม่ว่าง ${slot.reason ? SLOT_REASON_TEXT[slot.reason] : ""}`}
                          title={slot.reason ? SLOT_REASON_TEXT[slot.reason] : undefined}
                          className="flex min-h-10 flex-col items-center justify-center rounded-md border border-line bg-[repeating-linear-gradient(135deg,#f5f5f4,#f5f5f4_4px,#e7e5e4_4px,#e7e5e4_8px)] text-sm leading-tight text-muted"
                        >
                          <span className="line-through">{time}</span>
                          {slot.reason && <span className="text-[11px]">{SLOT_REASON_SHORT[slot.reason]}</span>}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Legend() {
  return (
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="คำอธิบายสี">
      <li className="flex items-center gap-1.5"><span aria-hidden className="h-4 w-4 rounded border-2 border-free bg-free-soft" /> ว่าง (กดเพื่อเลือกเวลาเริ่ม)</li>
      <li className="flex items-center gap-1.5"><span aria-hidden className="h-4 w-4 rounded border border-line bg-[repeating-linear-gradient(135deg,#f5f5f4,#f5f5f4_3px,#d6d3d1_3px,#d6d3d1_6px)]" /> ไม่ว่าง / ไม่สามารถจองได้</li>
      <li className="flex items-center gap-1.5"><span aria-hidden className="h-4 w-4 rounded border-2 border-brand bg-brand" /> ที่เลือก</li>
    </ul>
  );
}
