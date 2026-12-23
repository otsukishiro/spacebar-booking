// Full-lifecycle and edge cases, each in its own browser context, on desktop and mobile.
// Run: BASE_URL=http://localhost:3100 node e2e/cases.mjs
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const { chromium } = createRequire("/opt/node-tools/")("playwright");
const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const MIN = 60_000;
const KEY = "spacebar-demo-v1";
const bkk = (ms) => new Date(ms + 7 * 60 * MIN);
const tomorrow = () => { let t = Date.now() + 24 * 60 * MIN; if (bkk(t).getUTCDay() === 0) t += 24 * 60 * MIN; return bkk(t).toISOString().slice(0, 10); };
const at = (d, hhmm) => Date.parse(`${d}T${hhmm}:00+07:00`);
const D = tomorrow();

/** A booking for room 1 tomorrow 14:00-16:00 (free in the seed), overridable per case. */
const booking = (o = {}) => ({ id: "BK-2001", roomId: 1, customerId: "c-pim", startAt: at(D, "14:00"), endAt: at(D, "16:00"), status: "confirmed", totalAmount: 600, depositAmount: 180, depositStatus: "paid", slipRejectedCount: 0, requiresOwnerApproval: false, requiresStaffReview: false, createdAt: Date.now(), rescheduleCount: 0, history: [{ at: Date.now(), to: "confirmed", by: "staff" }], messages: [], ...o });

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
const results = [];

function helpers(page) {
  const h = {
    /** Edit the saved demo state, then reload `path`. `clock` is the demo time to jump to. */
    async state({ add = [], only, clock, customerId, role }, path) {
      await page.goto(`${BASE}/bookings`);
      await page.waitForFunction((k) => localStorage.getItem(k), KEY);
      await page.evaluate(([k, add, only, clock, customerId, role]) => {
        const d = JSON.parse(localStorage.getItem(k));
        d.bookings = [...(only ? [] : d.bookings), ...add];
        if (clock) d.clockOffset = clock - Date.now();
        if (customerId) d.session.customerId = customerId;
        if (role) d.session.role = role;
        window.addEventListener("pagehide", () => localStorage.setItem(k, JSON.stringify(d)));
        localStorage.setItem(k, JSON.stringify(d));
      }, [KEY, add, only, clock, customerId, role]);
      await page.goto(BASE + path);
      await page.getByRole("heading", { level: 1 }).waitFor();
    },
    saved: (id) => page.evaluate(([k, id]) => JSON.parse(localStorage.getItem(k)).bookings.find((b) => b.id === id), [KEY, id]),
    async until(id, test) { for (let i = 0; i < 25; i++) { const b = await h.saved(id); if (b && test(b)) return b; await page.waitForTimeout(100); } return h.saved(id); },
    /** Open a booking's dialog from the action queue or tomorrow's schedule. */
    async openStaff(id) {
      const queued = page.getByRole("listitem").filter({ hasText: id }).getByRole("button", { name: "รายละเอียด" });
      if (await queued.count()) await queued.first().click();
      else { const b = page.locator("main button", { hasText: id }).or(page.locator(`main button[aria-label*="${id}"]`)).locator("visible=true"); if (!(await b.count())) await page.getByRole("button", { name: "วันถัดไป" }).click(); await b.first().click(); }
      return page.getByRole("dialog");
    },
    /** Click an action, then the confirmation step if the app asks for one. */
    async confirmIn(dlg, name) { await dlg.getByRole("button", { name }).first().click(); const c = dlg.getByRole("button", { name: /^ยืนยัน: / }); if (await c.isVisible().catch(() => false)) await c.click(); },
  };
  return h;
}

const eq = (a, b, what) => { if (a !== b) throw new Error(`${what}: expected ${b}, got ${a}`); };
const yes = (v, what) => { if (!v) throw new Error(what); };

const CASES = {
  "สลิปไม่ถูกต้อง → ลูกค้าเห็นคำเตือนและส่งใหม่ได้": async (page, h) => {
    await h.state({ add: [booking({ status: "pending_deposit", depositStatus: "pending", slipSubmittedAt: Date.now(), depositDueAt: Date.now() + 25 * MIN })] }, "/staff");
    await h.confirmIn(await h.openStaff("BK-2001"), "สลิปไม่ถูกต้อง");
    eq((await h.until("BK-2001", (b) => b.slipRejectedCount)).slipRejectedCount, 1, "rejected count");
    await page.goto(`${BASE}/bookings/BK-2001`);
    await page.getByText("สลิปก่อนหน้าไม่ถูกต้อง").waitFor({ timeout: 4000 });
    await page.setInputFiles("#slip", { name: "a.png", mimeType: "image/png", buffer: Buffer.from("x") });
    await page.getByRole("button", { name: "ส่งสลิป" }).click();
    await page.getByRole("heading", { name: /ได้รับสลิปแล้ว/ }).waitFor({ timeout: 4000 });
  },
  "แนบไฟล์ที่ไม่ใช่ภาพ → ไม่ให้ส่ง": async (page, h) => {
    await h.state({ add: [booking({ status: "pending_deposit", depositStatus: "pending", depositDueAt: Date.now() + 25 * MIN })] }, "/bookings/BK-2001");
    await page.setInputFiles("#slip", { name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
    yes(await page.getByRole("button", { name: "ส่งสลิป" }).isDisabled(), "text file accepted as a slip");
  },
  "ไม่ส่งสลิปใน 30 นาที → หมดอายุ ห้องว่างอีกครั้ง": async (page, h) => {
    await h.state({ add: [booking({ status: "pending_deposit", depositStatus: "pending", depositDueAt: Date.now() + 25 * MIN })], clock: Date.now() + 31 * MIN }, "/bookings/BK-2001");
    const b = await h.until("BK-2001", (x) => x.status === "expired"); eq(b.status, "expired", "status"); eq(b.depositStatus, "void", "deposit");
    await page.getByText("หมดอายุ").first().waitFor({ timeout: 4000 });
  },
  "ยกเลิกก่อน 4 ชม. (จ่ายแล้ว) → คืนมัดจำ": async (page, h) => {
    await h.state({ add: [booking()] }, "/bookings/BK-2001");
    await page.getByRole("button", { name: "ยกเลิกการจอง" }).click();
    yes(await page.getByRole("dialog").getByText(/จะคืนมัดจำ ฿180/).isVisible(), "no refund text");
    await page.getByRole("button", { name: "ยืนยันยกเลิก" }).click();
    eq((await h.until("BK-2001", (b) => b.status === "cancelled")).depositStatus, "refunded", "deposit");
  },
  "ยกเลิกน้อยกว่า 4 ชม. → ริบมัดจำ และเลื่อนไม่ได้": async (page, h) => {
    await h.state({ add: [booking()], clock: at(D, "11:00") }, "/bookings/BK-2001");
    eq(await page.getByRole("button", { name: "เลื่อนวันเวลา" }).count(), 0, "reschedule buttons");
    await page.getByRole("button", { name: "ยกเลิกการจอง" }).click();
    yes(await page.getByRole("dialog").getByText(/฿180 จะไม่ถูกคืน/).isVisible(), "no forfeit text");
    await page.getByRole("button", { name: "ยืนยันยกเลิก" }).click();
    eq((await h.until("BK-2001", (b) => b.status === "cancelled")).depositStatus, "forfeited", "deposit");
  },
  "เช็กอิน → จบการใช้งาน": async (page, h) => {
    await h.state({ add: [booking()], clock: at(D, "13:50") }, "/staff");
    await h.confirmIn(await h.openStaff("BK-2001"), "เช็กอิน");
    eq((await h.until("BK-2001", (b) => b.status === "checked_in")).status, "checked_in", "status");
    await h.confirmIn(await h.openStaff("BK-2001"), "จบการใช้งาน");
    eq((await h.until("BK-2001", (b) => b.status === "completed")).status, "completed", "status");
  },
  "เช็กอินล่วงหน้าข้ามวันไม่ได้ และบอกเหตุผล": async (page, h) => {
    await h.state({ add: [booking()] }, "/staff");
    const dlg = await h.openStaff("BK-2001");
    yes(await dlg.getByRole("button", { name: "เช็กอิน" }).isDisabled(), "check-in enabled a day early");
    yes(await dlg.getByText(/เช็กอินได้ตั้งแต่/).isVisible(), "no reason shown");
  },
  "no-show ก่อนครบ 30 นาทีกดไม่ได้ และบอกเวลาที่กดได้": async (page, h) => {
    await h.state({ add: [booking()], clock: at(D, "14:10") }, "/staff");
    const dlg = await h.openStaff("BK-2001");
    yes(await dlg.getByRole("button", { name: /no-show/ }).isDisabled(), "no-show enabled early");
    yes(await dlg.getByText(/no-show ได้ตั้งแต่ 14:30/).isVisible(), "no time shown");
  },
  "no-show ต้องยืนยันก่อน → ริบมัดจำ → เจ้าของยกเว้นได้": async (page, h) => {
    await h.state({ add: [booking()], clock: at(D, "14:40") }, "/staff");
    await page.getByRole("listitem").filter({ hasText: "BK-2001" }).getByRole("button", { name: "บันทึก no-show" }).click();
    await page.waitForTimeout(300);
    eq((await h.saved("BK-2001")).status, "confirmed", "status after a single click");
    await page.getByRole("dialog").getByRole("button", { name: /^ยืนยัน: / }).click();
    eq((await h.until("BK-2001", (b) => b.status === "no_show")).depositStatus, "forfeited", "deposit");
    await h.state({ role: "owner" }, "/staff");
    await h.confirmIn(await h.openStaff("BK-2001"), /ยกเว้นการริบ/);
    eq((await h.until("BK-2001", (b) => b.depositStatus === "waived")).depositStatus, "waived", "deposit");
  },
  "พนักงานยกเลิกต้องยืนยันและเห็นผลต่อมัดจำ": async (page, h) => {
    await h.state({ add: [booking()] }, "/staff");
    const dlg = await h.openStaff("BK-2001");
    await dlg.getByRole("button", { name: "ยกเลิกการจอง" }).click();
    await page.waitForTimeout(300);
    eq((await h.saved("BK-2001")).status, "confirmed", "status after a single click");
    yes(await dlg.getByText(/คืนมัดจำ ฿180/).isVisible(), "no consequence shown");
    await dlg.getByRole("button", { name: /^ยืนยัน: / }).click();
    eq((await h.until("BK-2001", (b) => b.status === "cancelled")).depositStatus, "refunded", "deposit");
  },
  "องค์กรเกิน 4 ชม.: พนักงานกดอนุมัติไม่ได้ เจ้าของอนุมัติได้": async (page, h) => {
    await h.state({}, "/staff");
    let dlg = await h.openStaff("BK-1010");
    yes(await dlg.getByRole("button", { name: "อนุมัติ", exact: true }).isDisabled(), "staff can press approve");
    await h.state({ role: "owner" }, "/staff");
    dlg = await h.openStaff("BK-1010");
    await h.confirmIn(dlg, /^อนุมัติ$/);
    eq((await h.until("BK-1010", (b) => b.status === "pending_deposit")).status, "pending_deposit", "status");
  },
  "ไม่อนุมัติคำขอ → ลูกค้าเห็นผล": async (page, h) => {
    await h.state({}, "/staff");
    await h.confirmIn(await h.openStaff("BK-1011"), "ไม่อนุมัติ");
    eq((await h.until("BK-1011", (b) => b.status === "rejected")).status, "rejected", "status");
    await h.state({ customerId: "c-bank" }, "/bookings/BK-1011");
    await page.getByText("ไม่อนุมัติ").first().waitFor({ timeout: 4000 });
  },
  "ลูกค้า no-show 2 ครั้งจองใหม่ → รอพนักงานตรวจ": async (page, h) => {
    await h.state({ customerId: "c-bank" }, "/");
    await h.book(page, "14:00");
    yes(await page.getByText("รอพนักงานตรวจสอบ เมื่อผ่านแล้ว").isVisible(), "not sent to review");
  },
  "องค์กรจอง 6 ชม. → รอเจ้าของอนุมัติ": async (page, h) => {
    await h.state({ customerId: "c-arm" }, "/");
    await page.getByLabel("วันที่", { exact: true }).fill(D);
    await page.getByText("6 ชม.", { exact: false }).first().click();
    await h.book(page, "08:00");
    yes(await page.getByText("รอเจ้าของร้านอนุมัติ เมื่ออนุมัติแล้ว").isVisible(), "not sent to owner");
  },
  "จองแล้วช่องนั้นไม่ว่างสำหรับลูกค้าคนอื่น": async (page, h) => {
    await h.state({}, "/"); await h.book(page, "14:00");
    await h.state({ customerId: "c-ton" }, "/");
    await page.getByLabel("วันที่", { exact: true }).fill(D);
    await page.locator('[aria-label^="ห้อง 1 14:00"]').waitFor({ state: "attached", timeout: 4000 });
    yes((await page.locator('[aria-label^="ห้อง 1 14:00"]').getAttribute("aria-label")).includes("มีการจองแล้ว"), "slot still free");
  },
  "กรอกเวลาผิดกติกา → ไม่แสดงราคา และปุ่มส่งปิด": async (page, h) => {
    await h.state({}, "/");
    await page.getByRole("button", { name: "ระบุเวลาเอง" }).click();
    await page.getByLabel("เริ่ม").fill("07:10"); await page.getByLabel("สิ้นสุด").fill("06:00");
    yes(!/฿-/.test(await page.locator("main").innerText()), "negative price shown");
    const cta = page.getByRole("button", { name: "ส่งคำขอจอง" });
    yes(!(await cta.count()) || (await cta.isDisabled()), "submit enabled for an invalid request");
  },
  "เปลี่ยนผู้ใช้แล้วเวลาที่เลือกค้างถูกล้าง": async (page, h) => {
    await h.state({}, "/");
    await page.getByLabel("วันที่", { exact: true }).fill(D);
    await page.getByRole("button", { name: /ห้อง 1 14:00 .* ว่าง/ }).click();
    await page.locator("summary", { hasText: "แผงเดโม" }).click();
    await page.getByLabel(/ลูกค้า \(จำลอง/).selectOption("c-ploy");
    await page.waitForTimeout(600);
    eq(await page.getByRole("button", { name: "ส่งคำขอจอง" }).count(), 0, "submit buttons left over");
  },
  "ดูการจองของคนอื่นไม่ได้": async (page, h) => {
    await h.state({ customerId: "c-ploy" }, "/bookings/BK-1009");
    yes(!(await page.getByRole("button", { name: "ยกเลิกการจอง" }).count()), "can cancel someone else's booking");
  },
  "เปิดสองแท็บ (ลูกค้า + พนักงาน) ข้อมูลตรงกัน": async (page, h, ctx) => {
    await h.state({ add: [booking({ status: "pending_deposit", depositStatus: "pending", slipSubmittedAt: Date.now(), depositDueAt: Date.now() + 25 * MIN })] }, "/bookings/BK-2001");
    const staff = await ctx.newPage(); await staff.goto(`${BASE}/staff`);
    await staff.getByRole("listitem").filter({ hasText: "BK-2001" }).getByRole("button", { name: "ยืนยันสลิป" }).click();
    await page.locator("main header").getByText("ยืนยันแล้ว").waitFor({ timeout: 4000 });
  },
  "รีเฟรชแล้วข้อมูลยังอยู่": async (page, h) => {
    await h.state({}, "/"); await h.book(page, "14:00");
    await page.getByRole("link", { name: "ดูสถานะการจอง" }).click();
    await page.getByRole("timer").waitFor(); await page.reload();
    await page.getByRole("timer").waitFor({ timeout: 4000 });
  },
  "ช่องแรกที่ขึ้นว่าว่าง จองได้จริงในนาทีแรกของครึ่งชั่วโมง": async (page, h) => {
    await h.state({ clock: at(D, "13:00") + 20_000 }, "/");
    await h.book(page, "14:00");
  },
  "เตือนใน LINE ก่อนเริ่ม 1 ชม. ครั้งเดียว แล้วลูกค้ายืนยันได้": async (page, h) => {
    await h.state({ add: [booking()], clock: at(D, "13:05") }, "/bookings/BK-2001");
    const reminder = page.getByText(/^เตือนการจอง BK-2001/);
    await reminder.waitFor();
    await page.reload(); await reminder.first().waitFor(); await page.waitForTimeout(1500);
    eq(await reminder.count(), 1, "reminders");
    await page.getByRole("button", { name: /ยืนยันว่าจะมา|ยืนยันการมา/ }).first().click();
    eq((await h.until("BK-2001", (b) => b.status === "customer_confirmed")).status, "customer_confirmed", "status");
  },
  "ไม่ล้นจอที่ความกว้าง 320, 360, 390, 430": async (page, h) => {
    const bad = [];
    const check = async (where) => {
      for (const width of [320, 360, 390, 430]) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(80);
        const r = await page.evaluate(() => {
          const input = document.querySelector("#booking-date");
          const card = input?.closest("section");
          const dialog = document.querySelector("[role=dialog]");
          return { page: document.documentElement.scrollWidth, gap: card ? card.getBoundingClientRect().right - input.getBoundingClientRect().right : 16, dialog: dialog ? dialog.scrollWidth - dialog.clientWidth : 0 };
        });
        if (r.page > width || r.gap < 12 || r.dialog > 0) bad.push(`${where}@${width} ${JSON.stringify(r)}`);
      }
    };
    await h.state({}, "/");
    const slot = page.locator('[aria-label^="ห้อง 1 "]'); await slot.first().waitFor({ state: "attached" });
    await check("booking");
    await page.getByRole("button", { name: "ระบุเวลาเอง" }).click(); await check("manual");
    await page.goto(`${BASE}/bookings`); await page.getByRole("heading", { level: 1 }).waitFor(); await check("list");
    await page.goto(`${BASE}/bookings/BK-1009`); await page.getByRole("timer").waitFor(); await check("detail");
    await page.getByRole("button", { name: "เลื่อนวันเวลา" }).click(); await check("reschedule");
    await page.goto(`${BASE}/staff`); await page.getByRole("button", { name: "รายละเอียด" }).first().waitFor(); await check("staff");
    await page.getByRole("button", { name: "รายละเอียด" }).first().click(); await check("staff dialog");
    eq(bad.join(" | "), "", "overflow");
  },
  "ส่งคำขอแล้วเห็นผลลัพธ์ทันทีโดยไม่ต้องเลื่อนจอ": async (page, h) => {
    await h.state({}, "/"); await h.book(page, "14:00");
    await page.waitForTimeout(300);
    const box = await page.getByRole("heading", { level: 1 }).boundingBox();
    yes(box.y >= 0 && box.y < 700, `result heading at y=${Math.round(box.y)}`);
  },
};

async function book(page, time) {
  await page.getByLabel("วันที่", { exact: true }).fill(D);
  await page.getByRole("button", { name: new RegExp(`ห้อง 1 ${time} .* ว่าง`) }).click();
  await page.getByRole("button", { name: "ส่งคำขอจอง" }).click();
  await page.getByRole("heading", { name: /^การจอง BK-/ }).waitFor({ timeout: 5000 });
}

const jobs = [["desktop", 1280, 800], ["mobile", 390, 844]].flatMap(([vp, width, height]) => Object.entries(CASES).map(([name, fn]) => ({ vp, width, height, name, fn })));
async function worker() {
  for (let job; (job = jobs.shift()); ) {
    const ctx = await browser.newContext({ viewport: { width: job.width, height: job.height }, locale: "th-TH", timezoneId: "Asia/Bangkok" });
    const page = await ctx.newPage(); page.setDefaultTimeout(6000);
    const h = helpers(page); h.book = book;
    let error = "";
    page.on("pageerror", (e) => { error ||= `page error: ${e.message}`; });
    try { await job.fn(page, h, ctx); } catch (e) { error = e.message.split("\n").slice(0, 3).join(" "); }
    results.push({ viewport: job.vp, name: job.name, pass: !error, error });
    await ctx.close();
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
await browser.close();
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"} [${r.viewport}] ${r.name}${r.error ? " — " + r.error : ""}`);
const passed = results.filter((r) => r.pass).length;
writeFileSync(new URL("../docs/cases-results.json", import.meta.url), JSON.stringify({ ranAt: new Date().toISOString(), baseUrl: BASE, passed, total: results.length, results }, null, 2));
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
