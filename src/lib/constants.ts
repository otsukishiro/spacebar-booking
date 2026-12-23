import type { Room } from "./types";

/**
 * Business rules from Hackathon #1 (interview with พี่แนน).
 * Every number the UI shows or validates against lives here.
 */
export const RULES = {
  /** 0 = Sunday. Open Monday–Saturday. */
  closedWeekday: 0,
  openMinutes: 8 * 60,
  closeMinutes: 20 * 60,
  slotMinutes: 30,
  bufferMinutes: 30,
  minDurationMinutes: 60,
  maxDurationMinutes: 240,
  /** Corporate customers may book longer than 4 hours, with owner approval. */
  corporateMaxDurationMinutes: 480,
  minLeadMinutes: 60,
  maxAdvanceDays: 30,
  depositPercent: 30,
  freeCancelMinutes: 240,
  slipHoldMinutes: 30,
  noShowGraceMinutes: 30,
  /** ASSUMPTION: Hackathon #1 did not say how early staff may check a customer in. */
  checkInOpensMinutes: 60,
  /** LINE reminder asking the customer to confirm, and when that confirmation opens. */
  reminderMinutes: 60,
  noShowThreshold: 2,
  noShowWindowDays: 90,
  /** PLACEHOLDER: pricing was not defined in Hackathon #1. Owner must confirm. */
  pricePerHour: 300,
} as const;

export const ROOMS: readonly Room[] = [
  { id: 1, name: "ห้อง 1" },
  { id: 2, name: "ห้อง 2" },
  { id: 3, name: "ห้อง 3" },
  { id: 4, name: "ห้อง 4" },
];

export const STORAGE_KEY = "spacebar-demo-v1";
