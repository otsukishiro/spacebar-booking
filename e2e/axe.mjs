// Runs axe-core on every page and the main dialogs/modes, at desktop and mobile size.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
const { chromium } = createRequire("/opt/node-tools/")("playwright");
const axeSource = readFileSync(new URL("../node_modules/axe-core/axe.min.js", import.meta.url), "utf8");
const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const VIEWS = [
  ["/", "จองห้อง", async (p) => p.locator("section[aria-labelledby^=room-]").first().waitFor({ state: "attached" })],
  ["/", "ระบุเวลาเอง (ผิดกติกา)", async (p) => { await p.getByRole("button", { name: "ระบุเวลาเอง" }).click(); await p.getByLabel("เริ่ม").fill("07:10"); }],
  ["/bookings", "การจองของฉัน", async () => {}],
  ["/bookings/BK-1009", "รอมัดจำ", async (p) => p.getByRole("timer").waitFor()],
  ["/bookings/BK-1009", "dialog เลื่อน", async (p) => p.getByRole("button", { name: "เลื่อนวันเวลา" }).click()],
  ["/staff", "เจ้าหน้าที่", async () => {}],
  ["/staff", "dialog ยืนยันยกเลิก", async (p) => { await p.getByRole("button", { name: "รายละเอียด" }).first().click(); await p.getByRole("dialog").getByRole("button", { name: "ยกเลิกการจอง" }).click(); }],
];
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
const results = [];
await Promise.all([["desktop", 1280, 800], ["mobile", 390, 844]].map(async ([viewport, width, height]) => {
  const page = await (await browser.newContext({ viewport: { width, height }, timezoneId: "Asia/Bangkok" })).newPage();
  for (const [path, name, prepare] of VIEWS) {
    await page.goto(BASE + path);
    await page.getByRole("heading", { level: 1 }).waitFor();
    await prepare(page);
    await page.waitForTimeout(400);
    await page.evaluate(axeSource);
    const { violations } = await page.evaluate(() => window.axe.run());
    results.push({ viewport, view: name, violations: violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, example: v.nodes[0].html.slice(0, 160) })) });
  }
}));
await browser.close();
const bad = results.filter((r) => r.violations.length);
for (const r of bad) console.log(`FAIL [${r.viewport}] ${r.view}`, JSON.stringify(r.violations));
writeFileSync(new URL("../docs/axe-results.json", import.meta.url), JSON.stringify({ ranAt: new Date().toISOString(), baseUrl: BASE, results }, null, 2));
console.log(`${results.length - bad.length}/${results.length} views without axe violations`);
process.exit(bad.length ? 1 : 0);
