import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const BASE_URL = "http://127.0.0.1:3000";
const SHOTS_DIR = path.resolve(process.cwd(), "screenshots");
fs.mkdirSync(SHOTS_DIR, { recursive: true });

async function hoverSvgPoint(page, chartLocator, relX, relY) {
  const box = await chartLocator.boundingBox();
  if (!box) throw new Error("Chart bounding box not found");
  await page.mouse.move(box.x + box.width * relX, box.y + box.height * relY);
  await page.waitForTimeout(250);
}

async function run() {
  const browser = await chromium.launch();
  try {
    const theme = (process.env.THEME || "dark").toLowerCase();
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await context.addInitScript((t) => {
      localStorage.setItem("wc-theme", t);
    }, theme);
    const page = await context.newPage();

    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await page.waitForSelector("text=Priority executive insight", {
      timeout: 15000,
    });

    // 1. CommandCentre line chart: M3 (~0.18), M12 (~0.66), M16 (~0.86)
    const lineSvg = page.locator("svg.recharts-surface").first();
    for (const [label, relX] of [
      ["M3", 0.18],
      ["M12", 0.66],
      ["M16", 0.86],
    ]) {
      await hoverSvgPoint(page, lineSvg, relX, 0.5);
      await page.screenshot({
        path: path.join(SHOTS_DIR, `tooltip_command_${label}.png`),
      });
      const tipText = await page
        .locator(".recharts-tooltip-wrapper")
        .first()
        .innerText()
        .catch(() => "");
      console.log(`[CommandCentre ${label}] tooltip:\n${tipText}`);
      if (label === "M12" && tipText.includes("Trend-projected")) {
        throw new Error("M12 tooltip leaked bridged Trend-projected row!");
      }
    }

    // 2. CommandCentre doughnut slice
    const pieSvg = page.locator("svg.recharts-surface").nth(1);
    await hoverSvgPoint(page, pieSvg, 0.72, 0.35);
    await page.screenshot({
      path: path.join(SHOTS_DIR, "tooltip_command_doughnut.png"),
    });
    const pieTip = await page
      .locator(".recharts-tooltip-wrapper")
      .nth(1)
      .innerText()
      .catch(() => "");
    console.log(`[CommandCentre Doughnut] tooltip:\n${pieTip}`);

    // 3. Screen 2 horizontal bar charts
    await page
      .locator("aside")
      .getByRole("button", { name: "Department Intelligence" })
      .click();
    await page.waitForTimeout(500);
    const bar1 = page.locator("svg.recharts-surface").first();
    await hoverSvgPoint(page, bar1, 0.45, 0.25);
    await page.screenshot({
      path: path.join(SHOTS_DIR, "tooltip_dept_bar1.png"),
    });
    const bar1Tip = await page
      .locator(".recharts-tooltip-wrapper")
      .first()
      .innerText()
      .catch(() => "");
    console.log(`[Dept Bar 1] tooltip:\n${bar1Tip}`);

    const bar2 = page.locator("svg.recharts-surface").nth(1);
    await hoverSvgPoint(page, bar2, 0.55, 0.35);
    await page.screenshot({
      path: path.join(SHOTS_DIR, "tooltip_dept_bar2.png"),
    });
    const bar2Tip = await page
      .locator(".recharts-tooltip-wrapper")
      .nth(1)
      .innerText()
      .catch(() => "");
    console.log(`[Dept Bar 2] tooltip:\n${bar2Tip}`);

    // 4. Screen 3 line chart
    await page
      .locator("aside")
      .getByRole("button", { name: "Workforce Forecast" })
      .click();
    await page.waitForTimeout(500);
    const fcSvg = page.locator("svg.recharts-surface").first();
    await fcSvg.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await hoverSvgPoint(page, fcSvg, 0.85, 0.45);
    await page.screenshot({
      path: path.join(SHOTS_DIR, "tooltip_forecast_line.png"),
    });
    const fcTip = await page
      .locator(".recharts-tooltip-wrapper")
      .first()
      .innerText()
      .catch(() => "");
    console.log(`[Forecast Line] tooltip:\n${fcTip}`);

    await context.close();
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
