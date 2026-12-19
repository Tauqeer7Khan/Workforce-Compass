import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

const BASELINE_URL = "http://127.0.0.1:3100";
const NEW_URL = "http://127.0.0.1:3000";
const BACKEND_URL = "http://127.0.0.1:8000";
const DIFF_DIR = path.resolve(process.cwd(), "screenshots", "diff");
fs.mkdirSync(DIFF_DIR, { recursive: true });

const LIGHT_VIEWPORTS = [
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
];

const DARK_VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

const SCREENS = [
  { key: "command", nav: "CEO Command Centre" },
  { key: "department", nav: "Department Intelligence" },
  { key: "forecast", nav: "Workforce Forecast" },
  { key: "review", nav: /Review & Validation/ },
  { key: "budget", nav: "Budget & Plan" },
];

async function preparePage(browser, baseUrl, viewport, theme) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript((t) => {
    localStorage.setItem("wc-theme", t);
  }, theme);
  const page = await context.newPage();
  await page.addStyleTag({
    content: "*, *::before, *::after { animation: none !important; transition: none !important; }",
  }).catch(() => {});
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.addStyleTag({
    content: "*, *::before, *::after { animation: none !important; transition: none !important; }",
  });
  await page.waitForSelector("text=Priority executive insight", { timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
  return { context, page };
}

async function switchRole(page, buttonText) {
  await page
    .locator("aside")
    .getByRole("button", { name: buttonText, exact: true })
    .click();
  await page.waitForTimeout(450);
}

async function goToScreen(page, navMatcher) {
  await page
    .locator("aside")
    .getByRole("button", { name: navMatcher })
    .click();
  await page.waitForTimeout(450);
}

function comparePngs(bufA, bufB, diffName) {
  const pngA = PNG.sync.read(bufA);
  const pngB = PNG.sync.read(bufB);
  if (pngA.width !== pngB.width || pngA.height !== pngB.height) {
    return {
      diffPixels: Math.max(pngA.width * pngA.height, pngB.width * pngB.height),
      note: `size mismatch ${pngA.width}x${pngA.height} vs ${pngB.width}x${pngB.height}`,
    };
  }
  const diff = new PNG({ width: pngA.width, height: pngA.height });
  const diffPixels = pixelmatch(
    pngA.data,
    pngB.data,
    diff.data,
    pngA.width,
    pngA.height,
    { threshold: 0 }
  );
  if (diffPixels > 0) {
    fs.writeFileSync(path.join(DIFF_DIR, `${diffName}.png`), PNG.sync.write(diff));
  }
  return { diffPixels, note: `${pngA.width}x${pngA.height}` };
}

async function captureSuite(browser, baseUrl, theme, viewport) {
  const shots = new Map();
  const { context, page } = await preparePage(browser, baseUrl, viewport, theme);
  const vpTag = `${viewport.width}x${viewport.height}`;

  try {
    for (const role of [
      { key: "CEO", btn: "CEO" },
      { key: "ENG_DEPT_HEAD", btn: "Eng Head" },
    ]) {
      await switchRole(page, role.btn);
      for (const scr of SCREENS) {
        await goToScreen(page, scr.nav);
        const buf = await page.screenshot({ fullPage: true, animations: "disabled" });
        shots.set(`${theme}_${vpTag}_${role.key}_${scr.key}`, buf);
      }
    }

    // HR_REVIEWER on Review screen
    if (theme === "light") {
      await switchRole(page, "HR Reviewer");
      await goToScreen(page, /Review & Validation/);
      const buf = await page.screenshot({ fullPage: true, animations: "disabled" });
      shots.set(`${theme}_${vpTag}_HR_REVIEWER_review`, buf);
    }

    // At 1440x900: SlideOver + Ask drawer (Rules mode for deterministic text)
    if (viewport.width === 1440 && viewport.height === 900) {
      await switchRole(page, "CEO");
      await goToScreen(page, "CEO Command Centre");

      const heatmapBtn = page
        .locator("button:has-text('Healthy'), button:has-text('Attention'), button:has-text('Critical')")
        .first();
      await heatmapBtn.click();
      await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
      await page.waitForTimeout(250);
      shots.set(
        `${theme}_${vpTag}_CEO_slideover`,
        await page.screenshot({ fullPage: true, animations: "disabled" })
      );
      await page.keyboard.press("Escape");
      await page.waitForTimeout(200);

      // Ensure Rules mode in Ask drawer
      const aiSwitch = page.locator("aside [role='switch']").first();
      if ((await aiSwitch.getAttribute("aria-checked")) === "true") {
        await aiSwitch.click();
        await page.waitForTimeout(100);
      }
      await page.getByRole("button", { name: "Ask Workforce Compass" }).click();
      await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
      await page
        .getByRole("button", { name: "Why is Engineering marked red?" })
        .click();
      await page.waitForSelector("text=Verified evidence", { timeout: 10000 });
      await page.waitForTimeout(250);
      shots.set(
        `${theme}_${vpTag}_CEO_ask`,
        await page.screenshot({ fullPage: true, animations: "disabled" })
      );
    }
  } finally {
    await context.close();
  }
  return shots;
}

async function run() {
  await fetch(`${BACKEND_URL}/api/reviews/reset`, { method: "POST" });

  const browser = await chromium.launch();
  const results = [];
  let totalFailing = 0;

  try {
    const jobs = [
      ...LIGHT_VIEWPORTS.map((vp) => ({ theme: "light", vp })),
      ...DARK_VIEWPORTS.map((vp) => ({ theme: "dark", vp })),
    ];

    for (const { theme, vp } of jobs) {
      const baseShots = await captureSuite(browser, BASELINE_URL, theme, vp);
      const newShots = await captureSuite(browser, NEW_URL, theme, vp);
      for (const [key, baseBuf] of baseShots.entries()) {
        const newBuf = newShots.get(key);
        const { diffPixels, note } = comparePngs(baseBuf, newBuf, key);
        if (diffPixels > 0) totalFailing++;
        results.push({ key, diffPixels, note });
      }
    }
  } finally {
    await browser.close();
  }

  console.log("=== DESKTOP PIXEL DIFF REPORT (threshold=0) ===");
  for (const r of results) {
    console.log(`${r.diffPixels === 0 ? "PASS" : "FAIL"} | ${r.key} | diffPixels=${r.diffPixels} (${r.note})`);
  }
  console.log(`Total pairs: ${results.length}, Failing pairs: ${totalFailing}`);
  if (totalFailing > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
