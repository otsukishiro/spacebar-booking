import { RULES } from "./constants";
import type { Customer } from "./types";

export interface Quote {
  total: number;
  deposit: number;
  balance: number;
  depositRequired: boolean;
}

/** Price, deposit (30%, members exempt) and the balance paid at the shop. */
export function quote(durationMinutes: number, customer: Customer): Quote {
  const total = Math.round((durationMinutes / 60) * RULES.pricePerHour);
  const depositRequired = customer.type !== "member" && total > 0;
  const deposit = depositRequired ? Math.round((total * RULES.depositPercent) / 100) : 0;
  return { total, deposit, balance: total - deposit, depositRequired };
}

export function formatBaht(amount: number): string {
  return `฿${amount.toLocaleString("th-TH")}`;
}
