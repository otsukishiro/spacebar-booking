// One place that knows where Playwright and Chromium live: the project's own install (CI, your machine) or a global one.
import { createRequire } from "node:module";
import { existsSync } from "node:fs";

function load() {
  for (const from of [import.meta.url, "/opt/node-tools/"]) {
    try {
      return createRequire(from)("playwright");
    } catch {
      // try the next location
    }
  }
  throw new Error("Playwright not found. Run: npm i --no-save playwright && npx playwright install chromium");
}

const { chromium } = load();
const preinstalled = "/opt/pw-browsers/chromium";

export const launch = () =>
  chromium.launch({ args: ["--no-sandbox"], ...(existsSync(preinstalled) && { executablePath: preinstalled }) });
