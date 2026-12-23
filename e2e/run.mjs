// End-to-end check at desktop and mobile sizes. Run: BASE_URL=http://localhost:3100 node e2e/run.mjs
import { launch } from "./browser.mjs";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const OUT = new URL("../docs/screenshots/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
];

const results = [];
function check(viewport, name, ok, detail = "") {
  results.push({ viewport, name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} [${viewport}] ${name}${detail ? " — " + detail : ""}`);
}

/** Visible within 5 s: pages first render a skeleton while the saved data loads. */
const appears = (locator) => locator.first().waitFor({ timeout: 5000 }).then(() => true, () => false);

async function overflow(page) {
  return page.evaluate(() => {
    const el = document.scrollingElement;
    return el.scrollWidth - el.clientWidth;
  });
}

async function unnamedControls(page) {
  return page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll("button, a[href], input, select, textarea")) {
      if (el.closest("[hidden]") || el.offsetParent === null && getComputedStyle(el).position !== "fixed") continue;
      const name = (el.getAttribute("aria-label") || el.textContent || el.value || "").trim() ||
        (el.id && document.querySelector(`label[for="${el.id}"]`)?.innerText.trim()) ||
        el.closest("label")?.innerText.trim() || el.getAttribute("title");
      if (!name && el.type !== "hidden") bad.push(el.outerHTML.slice(0, 80));
    }
    return bad;
  });
}

const browser = await launch();

for (const vp of VIEWPORTS) {
  const v = vp.name;
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, locale: "th-TH", timezoneId: "Asia/Bangkok" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  // 1. Search: loading skeleton then rooms
  await page.goto(BASE);
  await page.getByRole("heading", { name: "จองห้องประชุม" }).waitFor();
  check(v, "loading skeleton shown while searching", await page.getByRole("status", { name: "กำลังโหลดห้องว่าง" }).isVisible().catch(() => false));
  await page.getByRole("button", { name: /ว่าง$/ }).first().waitFor();
  check(v, "free slots listed", (await page.getByRole("button", { name: /ว่าง$/ }).count()) > 0);
  check(v, "no horizontal overflow on home", (await overflow(page)) <= 0, `overflow=${await overflow(page)}`);
  await page.screenshot({ path: `${OUT}${v}-1-search.png`, fullPage: true });

  // 2. Closed day (Sunday) shows an explanation and empty state
  const sunday = await page.evaluate(() => {
    const d = new Date(); d.setDate(d.getDate() + 1);
    while (d.getDay() !== 0) d.setDate(d.getDate() + 1);
    return d.toLocaleDateString("en-CA");
  });
  await page.getByLabel("วันที่", { exact: true }).fill(sunday);
  await page.getByText("ร้านปิดวันอาทิตย์").first().waitFor();
  check(v, "closed day explained", await page.getByRole("alert").filter({ hasText: "ร้านปิดวันอาทิตย์" }).isVisible());
  await page.getByText("ร้านปิดทำการวันอาทิตย์ ไม่มีห้องให้จอง").waitFor();
  check(v, "closed day empty state with next action", await page.getByRole("button", { name: "ไปวันจันทร์ถัดไป" }).isVisible());
  await page.screenshot({ path: `${OUT}${v}-2-closed-day.png`, fullPage: true });

  // 3. Manual mode lists every broken rule
  await page.getByRole("button", { name: "ระบุเวลาเอง" }).click();
  await page.getByLabel("เริ่ม").fill("07:10");
  await page.getByLabel("สิ้นสุด").fill("13:00");
  const list = page.locator("ul", { hasText: "จองไม่ได้" }).or(page.getByText("จองไม่ได้ เพราะ:").locator(".."));
  const text = await list.first().innerText();
  for (const rule of ["ร้านปิดวันอาทิตย์", "นอกเวลาทำการ", "ตรงรอบ 30 นาที", "ไม่เกิน 4 ชั่วโมง"]) {
    check(v, `manual validation mentions: ${rule}`, text.includes(rule));
  }
  await page.screenshot({ path: `${OUT}${v}-3-validation.png`, fullPage: true });

  // 4. Book via grid (next open weekday) → result with status
  await page.getByRole("button", { name: "ดูห้องว่าง" }).click();
  await page.getByLabel("วันที่", { exact: true }).fill(await page.evaluate(() => {
    const d = new Date(); d.setDate(d.getDate() + 3); while (d.getDay() === 0) d.setDate(d.getDate() + 1); return d.toLocaleDateString("en-CA");
  }));
  await page.getByRole("button", { name: /ว่าง$/ }).first().waitFor();
  if (v === "mobile") await page.getByRole("button", { name: /^ห้อง 2/ }).click(); // rooms are tabs on small screens
  await page.getByRole("button", { name: /ห้อง 2 10:00 .* ว่าง/ }).click();
  check(v, "summary shows price and deposit", (await page.getByText("มัดจำตอนนี้").isVisible()) && (await page.getByText("฿600").first().isVisible()));
  check(v, "summary shows key conditions", await page.getByText("เงื่อนไขสำคัญ").isVisible());
  await page.screenshot({ path: `${OUT}${v}-4-selected.png`, fullPage: true });
  await page.getByRole("button", { name: "ส่งคำขอจอง" }).click();
  check(v, "submit shows loading", await page.getByRole("button", { name: "กำลังส่งคำขอ…" }).isVisible().catch(() => false));
  const bookingId = (await page.getByRole("heading", { name: /^การจอง BK-/ }).innerText()).match(/BK-\d+/)[0];
  check(v, "result shows pending-deposit status", await page.getByText("รอมัดจำ").first().isVisible());
  await page.screenshot({ path: `${OUT}${v}-5-result.png`, fullPage: true });

  // 5. Detail: pay panel, send slip
  await page.getByRole("link", { name: "ดูสถานะการจอง" }).click();
  await page.getByRole("heading", { name: "โอนมัดจำเพื่อยืนยันการจอง" }).waitFor();
  check(v, "countdown visible", await page.getByRole("timer").isVisible());
  await page.screenshot({ path: `${OUT}${v}-6-detail.png`, fullPage: true });
  check(v, "send-slip disabled until a file is chosen", await page.getByRole("button", { name: "ส่งสลิป" }).isDisabled());
  await page.setInputFiles("#slip", { name: "slip.png", mimeType: "image/png", buffer: Buffer.from("x") });
  await page.getByRole("button", { name: "ส่งสลิป" }).click();
  await page.getByRole("heading", { name: "ได้รับสลิปแล้ว กำลังตรวจสอบ" }).waitFor();
  check(v, "slip received feedback", true);
  check(v, "no horizontal overflow on detail", (await overflow(page)) <= 0);

  // 6. My bookings
  await page.goto(`${BASE}/bookings`);
  await page.getByRole("heading", { name: "การจองของฉัน" }).waitFor();
  check(v, "my bookings lists the new booking", await appears(page.getByRole("link", { name: new RegExp(bookingId) })));
  check(v, "no horizontal overflow on list", (await overflow(page)) <= 0);
  await page.screenshot({ path: `${OUT}${v}-7-my-bookings.png`, fullPage: true });

  // 7. Staff: verify the slip, check-in, no-show
  await page.goto(`${BASE}/staff`);
  await page.getByRole("heading", { name: /งานที่ต้องจัดการ/ }).waitFor();
  check(v, "staff schedule visible", await appears(v === "desktop" ? page.getByRole("button", { name: /ห้อง 1 .*10:00/ }) : page.getByRole("list").filter({ hasText: "BK-1004" })));
  check(v, "no horizontal overflow on staff", (await overflow(page)) <= 0, `overflow=${await overflow(page)}`);
  await page.screenshot({ path: `${OUT}${v}-8-staff.png`, fullPage: true });
  await page.getByRole("button", { name: "ยืนยันสลิป" }).first().click();
  await page.getByRole("status").filter({ hasText: "ยืนยันสลิปแล้ว" }).waitFor();
  check(v, "staff verify slip → success toast", true);

  await page.getByRole("button", { name: "รายละเอียด" }).first().click();
  const dlg = page.getByRole("dialog");
  await dlg.waitFor();
  check(v, "booking dialog opens with actions", (await dlg.getByRole("button").count()) > 1);
  await page.screenshot({ path: `${OUT}${v}-9-staff-dialog.png` });
  await page.keyboard.press("Escape");
  check(v, "dialog closes with Esc", await dlg.isHidden());

  // 8. Demo clock: move past 10:30, when BK-1004 (10:00) can be recorded as a no-show, whatever the time is now
  await page.locator("summary", { hasText: "แผงเดโม" }).click();
  const hoursNow = await page.evaluate(() => new Date().getHours() + new Date().getMinutes() / 60);
  for (let i = 0; i < Math.max(4, Math.ceil(10.6 - hoursNow)); i++) await page.getByRole("button", { name: "+1 ชม." }).click();
  const noShowBtn = page.getByRole("button", { name: "บันทึก no-show" }).first();
  check(v, "time travel surfaces no-show queue", await appears(noShowBtn));

  // 9. Accessibility sanity
  for (const path of ["/", "/bookings", "/staff"]) {
    await page.goto(`${BASE}${path}`);
    await page.getByRole("heading", { level: 1 }).waitFor();
    check(v, `one h1 on ${path}`, (await page.locator("h1").count()) === 1);
    check(v, `landmarks on ${path}`, (await page.locator("main").count()) === 1 && (await page.locator("header").count()) >= 1 && (await page.locator("nav").count()) >= 1);
    const bad = await unnamedControls(page);
    check(v, `all controls have names on ${path}`, bad.length === 0, bad.join(" | "));
  }
  check(v, "html lang=th", (await page.getAttribute("html", "lang")) === "th");
  check(v, "no console/page errors", errors.length === 0, errors.slice(0, 2).join(" | "));
  await context.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
writeFileSync(new URL("../docs/e2e-results.json", import.meta.url), JSON.stringify({ ranAt: new Date().toISOString(), passed: results.length - failed.length, failed: failed.length, results }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
