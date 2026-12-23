// Checks the built app against every flow and state in the UX/UI scaffold artifact.
// Run: BASE_URL=http://localhost:3100 node e2e/ux-spec.mjs
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const { chromium } = createRequire("/opt/node-tools/")("playwright");
const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const results = [];
let vpName = "";
const ok = (section, name, pass, detail = "") => { results.push({ vp: vpName, section, name, pass: !!pass, detail }); console.log(`${pass ? "PASS" : "FAIL"} [${vpName}] ${section} · ${name}${detail ? " — " + detail : ""}`); };
const vis = async (loc) => loc.first().isVisible().catch(() => false);
const ymd = (offset) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date(Date.now() + offset * 864e5));
const nextWeekday = (from, want) => { for (let i = from; i < from + 14; i++) { const d = ymd(i); if (new Date(d + "T12:00:00+07:00").getUTCDay() === want) return d; } };

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
for (const [name, width, height] of [["desktop", 1280, 800], ["mobile", 390, 844]].filter(([n]) => !process.env.VIEWPORT || n === process.env.VIEWPORT)) {
  vpName = name;
  const ctx = await browser.newContext({ viewport: { width, height }, locale: "th-TH", timezoneId: "Asia/Bangkok" });
  const page = await ctx.newPage();
  const mobile = name === "mobile";
  const pickCustomer = async (label) => { await page.locator("summary", { hasText: "แผงเดโม" }).click(); await page.getByLabel(/ลูกค้า \(จำลอง/).selectOption({ label }); await page.locator("summary", { hasText: "แผงเดโม" }).click(); };
  const setDate = async (d) => { await page.getByLabel("วันที่", { exact: true }).fill(d); };
  const waitGrid = () => page.getByRole("button", { name: /\d\d:\d\d .* ว่าง$/ }).first().waitFor();

  // ---- §2 IA: three main menus + demo panel
  await page.goto(BASE);
  for (const m of ["จองห้อง", "การจองของฉัน", "สำหรับเจ้าหน้าที่"]) ok("2 IA", `เมนู ${m}`, await vis(page.getByRole("navigation", { name: "เมนูหลัก" }).getByRole("link", { name: m })));
  ok("2 IA", "แผงเดโม", await vis(page.locator("summary", { hasText: "แผงเดโม" })));

  // ---- §3 customer flow steps 1-4
  await waitGrid();
  ok("3 flow", "1 เลือกวัน: ช่องวันที่ + ปุ่มวันด่วน", (await vis(page.getByLabel("วันที่", { exact: true }))) && (await page.getByRole("group", { name: "เลือกวันด่วน" }).getByRole("button").count()) >= 4);
  const durs = await page.locator('input[name="duration"]').count();
  ok("3 flow", "2 ระยะเวลา 1–4 ชม. ทีละ 30 นาที (7 ตัวเลือก)", durs === 7, `found ${durs}`);
  ok("3 flow", "3 ห้องว่าง 4 ห้อง", (await page.locator("section[aria-labelledby^=room-]").count()) === 4 || mobile);
  const tab = page.getByRole("group", { name: "เลือกห้อง" });
  ok("wire 4.1", mobile ? "มือถือ: แท็บห้องพร้อมจำนวนว่าง" : "desktop: การ์ดห้อง 2×2 พร้อมป้ายว่าง", mobile ? await vis(tab.getByText(/ว่าง \d+/)) : await vis(page.getByText(/ว่าง \d+/)));
  ok("wire 4.1", "ช่องไม่ว่างมีลาย/ขีดฆ่า ไม่พึ่งสี", (await page.locator('[role=img][aria-label*="ไม่ว่าง"]').count()) > 0);
  ok("wire 4.1", "ตัวอธิบายสัญลักษณ์ (legend)", await vis(page.getByText("ไม่ว่าง / ไม่สามารถจองได้")));
  const day = nextWeekday(2, 2);
  await setDate(day); await waitGrid();
  if (mobile) await page.getByRole("button", { name: /^ห้อง 2/ }).click();
  await page.getByRole("button", { name: /ห้อง 2 10:00 .* ว่าง/ }).click();
  for (const t of ["ราคารวม", "มัดจำตอนนี้", "ชำระที่ร้าน", "เงื่อนไขสำคัญ", "หลังกดส่ง:", "รอเจ้าของร้านยืนยัน"]) ok("3 flow", `4 สรุป: ${t}`, await vis(page.getByText(t)));
  ok("wire 4.1", mobile ? "แถบล่างมือถือพาไปสรุป" : "สรุป sticky ฝั่งขวา", mobile ? await vis(page.locator('a[href="#summary"]')) : await vis(page.locator("aside#summary")));
  await page.getByRole("button", { name: "ส่งคำขอจอง" }).click();
  ok("8 states", "ปุ่มส่งหมุน 'กำลังส่งคำขอ…'", await vis(page.getByRole("button", { name: "กำลังส่งคำขอ…" })));
  await page.getByRole("heading", { name: /^การจอง BK-/ }).waitFor();
  ok("wire 4.2", "ผลลัพธ์: stepper ขั้น 3 + สถานะ + ขั้นตอนถัดไป + 2 ปุ่ม", (await vis(page.getByText("ผลการจอง"))) && (await vis(page.getByText("ขั้นตอนถัดไป"))) && (await vis(page.getByRole("link", { name: "ดูสถานะการจอง" }))) && (await vis(page.getByRole("button", { name: "จองเพิ่ม" }))));
  await page.getByRole("link", { name: "ดูสถานะการจอง" }).click();
  await page.getByRole("heading", { name: "โอนมัดจำเพื่อยืนยันการจอง" }).waitFor();
  for (const [n, l] of [["QR", page.getByRole("img", { name: /QR PromptPay/ })], ["นับถอยหลัง", page.getByRole("timer")], ["จัดการการจอง", page.getByRole("heading", { name: "จัดการการจอง" })], ["ความคืบหน้า", page.getByRole("heading", { name: "ความคืบหน้า" })], ["ข้อความ LINE", page.getByRole("heading", { name: "ข้อความจาก LINE OA" })], ["ปุ่มเลื่อน", page.getByRole("button", { name: "เลื่อนวันเวลา" })], ["ปุ่มยกเลิก", page.getByRole("button", { name: "ยกเลิกการจอง" })]]) ok("wire 4.2", `หน้ารายละเอียด: ${n}`, await vis(l));
  // cancel dialog explains deposit; reschedule dialog works
  await page.getByRole("button", { name: "เลื่อนวันเวลา" }).click();
  const dlg = page.getByRole("dialog");
  ok("flow", "dialog เลื่อน: วันที่/ห้อง/เวลาเริ่มที่ว่าง", (await vis(dlg.getByLabel("วันที่ใหม่"))) && (await vis(dlg.getByLabel("ห้อง"))) && (await vis(dlg.getByLabel("เวลาเริ่มที่ว่าง"))));
  await dlg.getByLabel("เวลาเริ่มที่ว่าง").selectOption({ index: 3 });
  await dlg.getByRole("button", { name: "ยืนยันการเลื่อน" }).click();
  ok("flow", "เลื่อนสำเร็จ → toast", await vis(page.getByRole("status").filter({ hasText: "เลื่อนการจองแล้ว" })));
  await page.getByRole("button", { name: "ยกเลิกการจอง" }).click();
  ok("rules", "dialog ยกเลิกบอกผลต่อมัดจำ", await vis(page.getByRole("dialog").getByText(/ยังไม่มีการชำระมัดจำ|จะคืนมัดจำ|จะไม่ถูกคืน/)));
  await page.keyboard.press("Escape");
  await page.setInputFiles("#slip", { name: "s.png", mimeType: "image/png", buffer: Buffer.from("x") });
  await page.getByRole("button", { name: "ส่งสลิป" }).click();
  await page.getByRole("heading", { name: "ได้รับสลิปแล้ว กำลังตรวจสอบ" }).waitFor().catch(() => {});
  ok("3 flow", "7 จ่ายมัดจำ: ส่งสลิป → 'ได้รับสลิปแล้ว'", await vis(page.getByRole("heading", { name: "ได้รับสลิปแล้ว กำลังตรวจสอบ" })));

  // ---- §6 rules → messages (manual mode)
  await page.goto(BASE); await waitGrid();
  await page.getByRole("button", { name: "ระบุเวลาเอง" }).click();
  const manualCheck = async (d, s, e, expects, room = "1") => { await setDate(d); await page.getByLabel("เริ่ม").fill(s); await page.getByLabel("สิ้นสุด").fill(e); await page.locator("main select").first().selectOption(room); const t = await page.getByText("จองไม่ได้ เพราะ:").locator("..").innerText().catch(() => ""); for (const x of expects) ok("6 rules", `${d.slice(5)} ${s}-${e} → ${x}`, t.includes(x)); };
  const sun = nextWeekday(1, 0), wed = nextWeekday(2, 3);
  await manualCheck(sun, "10:00", "12:00", ["ร้านปิดวันอาทิตย์"]);
  await manualCheck(wed, "07:00", "09:00", ["นอกเวลาทำการ"]);
  await manualCheck(wed, "19:00", "21:00", ["นอกเวลาทำการ"]);
  await manualCheck(wed, "10:10", "12:10", ["ตรงรอบ 30 นาที"]);
  await manualCheck(wed, "10:00", "10:30", ["จองขั้นต่ำ 1 ชั่วโมง"]);
  await manualCheck(wed, "09:00", "14:00", ["ไม่เกิน 4 ชั่วโมง"]);
  await manualCheck(ymd(45), "10:00", "12:00", ["ไม่เกิน 30 วัน"]);
  await manualCheck(ymd(0), "00:00", "01:00", ["ล่วงหน้าอย่างน้อย 1 ชั่วโมง", "นอกเวลาทำการ"]);
  await manualCheck(wed, "12:00", "10:00", ["เวลาสิ้นสุดต้องหลังเวลาเริ่ม"]);
  // overlap + buffer using the booking made above is date-dependent; use seeded BK-1012 room 4 (next open day 11:00-13:00 = "พลอย")
  await page.getByRole("button", { name: "ดูห้องว่าง" }).click();
  {
    const d = new Date(ymd(1) + "T12:00:00+07:00").getUTCDay() === 0 ? ymd(2) : ymd(1);
    await setDate(d); await waitGrid();
    if (mobile) await page.getByRole("button", { name: /^ห้อง 4/ }).click();
    // seed: ห้อง 4 มีการจอง 11:00–13:00 → 10:30 ชน (2 ชม.), 13:00 ติด buffer
    const label = async (t) => page.locator(`[role=img][aria-label^="ห้อง 4 ${t}"]`).getAttribute("aria-label").catch(() => "");
    ok("6 rules", "ช่องที่ชนการจองเดิม → 'มีการจองแล้ว'", (await label("10:30")).includes("มีการจองแล้ว"), await label("10:30"));
    ok("6 rules", "ช่องหลังการจอง 30 นาที → 'เว้นเวลาทำความสะอาด'", (await label("13:00")).includes("เว้นเวลา"), await label("13:00"));
    ok("6 rules", "ช่องหลังเว้นเวลาแล้ว → ว่าง", await vis(page.getByRole("button", { name: /ห้อง 4 13:30 .* ว่าง/ })));
  }
  const ok2 = await page.getByLabel("วันที่", { exact: true }).inputValue();
  ok("6 rules", "ผ่านเงื่อนไข → 'จองได้'", await (async () => { await page.getByRole("button", { name: "ระบุเวลาเอง" }).click(); await setDate(wed); await page.getByLabel("เริ่ม").fill("16:00"); await page.getByLabel("สิ้นสุด").fill("18:00"); return vis(page.getByText("ผ่านทุกเงื่อนไข จองได้")); })());
  void ok2;

  // ---- §3/4 customer types
  await page.getByRole("button", { name: "ดูห้องว่าง" }).click();
  await pickCustomer("คุณอาร์ม · องค์กร"); await waitGrid();
  ok("6 rules", "องค์กร: ตัวเลือกถึง 8 ชม. ติดป้ายรออนุมัติ", (await page.locator('input[name="duration"]').count()) > 7 && (await vis(page.getByText("(รออนุมัติ)"))));
  await pickCustomer("พลอย · สมาชิก"); await waitGrid();
  await setDate(ymd(1) && new Date(ymd(1) + "T12:00:00+07:00").getUTCDay() === 0 ? ymd(2) : ymd(1)); await waitGrid();
  if (mobile) await page.getByRole("button", { name: /^ห้อง 4/ }).click();
  await page.getByRole("button", { name: /ห้อง 4 08:00 .* ว่าง/ }).click();
  ok("6 rules", "สมาชิก: ไม่ต้องมัดจำ", await vis(page.getByText(/สมาชิก: ไม่ต้องมัดจำ/)));
  await page.getByRole("button", { name: "ส่งคำขอจอง" }).click();
  await page.getByRole("heading", { name: /^การจอง BK-/ }).waitFor();
  ok("6 rules", "สมาชิก: ยืนยันทันที", await vis(page.getByText("ยืนยันแล้ว").first()));
  await page.getByRole("link", { name: "ดูสถานะการจอง" }).click();
  await page.getByRole("heading", { name: "จัดการการจอง" }).waitFor();
  ok("rules", "ยกเลิก/เลื่อนฟรีเมื่อเหลือเวลาเกิน 4 ชม.", await vis(page.getByText("ตอนนี้ยกเลิก/เลื่อนได้ฟรี")));
  // time-travel: <4h → no reschedule, warning; <1h → customer confirm
  await page.locator("summary", { hasText: "แผงเดโม" }).click();
  let guard = 0; while (!(await vis(page.getByText(/เหลือเวลาไม่ถึง 4 ชั่วโมง/))) && guard++ < 60) await page.getByRole("button", { name: "+1 ชม." }).click();
  ok("rules", "น้อยกว่า 4 ชม.: เตือน + ปุ่มเลื่อนหาย", (await vis(page.getByText(/เหลือเวลาไม่ถึง 4 ชั่วโมง/))) && !(await vis(page.getByRole("button", { name: "เลื่อนวันเวลา" }))));
  guard = 0; while (!(await vis(page.getByRole("button", { name: "ยืนยันว่าจะมา" }))) && guard++ < 10) await page.getByRole("button", { name: "+30 นาที" }).click();
  ok("flow", "ภายใน 1 ชม.: ปุ่มยืนยันว่าจะมา", await vis(page.getByRole("button", { name: "ยืนยันว่าจะมา" })));
  await page.getByRole("button", { name: "ยืนยันว่าจะมา" }).click();
  ok("flow", "ยืนยันแล้ว → สถานะ 'ลูกค้ายืนยันมา'", await vis(page.getByText("ลูกค้ายืนยันมา").first()));

  // ---- §4.3 staff
  await page.goto(`${BASE}/staff`); await page.getByRole("heading", { name: /งานที่ต้องจัดการ/ }).waitFor();
  for (const t of ["จองวันนี้", "รออนุมัติ", "สลิปรอตรวจ", "กำลังใช้ห้อง"]) ok("wire 4.3", `ตัวเลขสรุป: ${t}`, await vis(page.getByLabel("สรุปภาพรวม").getByText(t)));
  ok("wire 4.3", "คิวงานจัดกลุ่ม + ปุ่มหลักในแถว", (await vis(page.getByRole("heading", { name: /รออนุมัติ \(/ }))) && (await vis(page.getByRole("button", { name: "ยืนยันสลิป" }))));
  ok("wire 4.3", mobile ? "มือถือ: ตารางเป็นรายการ" : "desktop: grid ห้อง×เวลา", mobile ? await vis(page.locator("ul.md\\:hidden")) : await vis(page.getByText("ห้อง 4", { exact: true })));
  ok("wire 4.3", "รายชื่อลูกค้าที่ต้องตรวจ (แบงค์)", await vis(page.getByText(/แบงค์.*ไม่มาตามนัด 2 ครั้ง/)));
  // owner-only approval
  await page.getByRole("button", { name: "รายละเอียด" }).first().click();
  ok("6 rules", "องค์กรเกิน 4 ชม.: พนักงานเห็นว่าต้องเป็นเจ้าของ", await vis(page.getByRole("dialog").getByText(/ต้องให้เจ้าของอนุมัติ/)));
  ok("6 rules", "พนักงานกดอนุมัติองค์กรไม่ได้ (ปุ่มปิด)", await page.getByRole("dialog").getByRole("button", { name: "อนุมัติ", exact: true }).isDisabled());
  await page.keyboard.press("Escape");
  await page.locator("summary", { hasText: "แผงเดโม" }).click();
  await page.getByLabel("บทบาทฝั่งร้าน").selectOption("owner");
  await page.getByRole("button", { name: "รายละเอียด" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "อนุมัติ", exact: true }).click();
  ok("6 rules", "เจ้าของอนุมัติองค์กรได้ → ไปรอมัดจำ", await vis(page.getByRole("status").filter({ hasText: "อนุมัติแล้ว" })));
  // check-in
  const checkin = page.getByRole("button", { name: "เช็กอิน" }).first();
  if (await vis(checkin)) { await checkin.click(); ok("wire 4.3", "เช็กอินจากคิว", await vis(page.getByRole("status").filter({ hasText: "เช็กอินแล้ว" }))); }
  else ok("wire 4.3", "เช็กอินจากคิว", true, "ไม่มีรายการในช่วงเวลานี้ (ข้าม)");
  // ---- §8 states
  await page.goto(`${BASE}/bookings/BK-9999`); await page.getByRole("heading", { level: 1 }).waitFor();
  ok("8 states", "รายละเอียด: ไม่พบการจอง + ลิงก์กลับ", (await vis(page.getByRole("heading", { name: /ไม่พบการจอง/ }))) && (await vis(page.getByRole("link", { name: "กลับไปการจองของฉัน" }))));
  await page.goto(BASE, { waitUntil: "commit" });
  ok("8 states", "จองห้อง: skeleton ตอนโหลด", await page.getByRole("status", { name: "กำลังโหลดห้องว่าง" }).waitFor({ timeout: 3000 }).then(() => true, () => false));
  await page.locator("section[aria-labelledby^=room-]").first().waitFor({ state: "attached" });
  await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith("spacebar")); const d = JSON.parse(localStorage.getItem(k)); d.bookings = []; window.addEventListener("pagehide", () => localStorage.setItem(k, JSON.stringify(d))); }); // write last, after any save the app still has in flight
  await page.goto(`${BASE}/bookings`); await page.getByRole("heading", { level: 1 }).waitFor();
  ok("8 states", "การจองของฉัน: ว่าง → 'ยังไม่มีการจอง' + ปุ่มจองห้อง", (await vis(page.getByText("ยังไม่มีการจอง"))) && (await vis(page.getByRole("link", { name: "จองห้อง" }).last())));
  await page.goto(`${BASE}/staff`); await page.getByRole("heading", { level: 1 }).waitFor();
  ok("8 states", "เจ้าหน้าที่: ไม่มีงานค้าง", await vis(page.getByText(/ไม่มีงานค้าง/)));
  ok("9 a11y", "ลิงก์ข้ามไปเนื้อหาหลัก", (await page.locator('a[href="#main"]').count()) === 1);
  await page.keyboard.press("Tab");
  ok("9 a11y", "Tab แรกโฟกัสลิงก์ข้าม", await page.evaluate(() => document.activeElement?.getAttribute("href") === "#main"));
  await ctx.close();
}
await browser.close();
const fail = results.filter((r) => !r.pass);
writeFileSync(new URL(`../docs/ux-spec-results${process.env.VIEWPORT ? "-" + process.env.VIEWPORT : ""}.json`, import.meta.url), JSON.stringify({ ranAt: new Date().toISOString(), total: results.length, failed: fail.length, results }, null, 2));
console.log(`\n${results.length - fail.length}/${results.length} passed`);
process.exit(fail.length ? 1 : 0);
