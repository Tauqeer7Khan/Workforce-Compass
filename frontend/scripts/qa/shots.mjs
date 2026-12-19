import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const BASE_URL = "http://127.0.0.1:3000";
const SHOTS_DIR = path.resolve(process.cwd(), "screenshots");
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const THEME_ARG = (process.env.THEME || "dark").toLowerCase();
const THEMES = THEME_ARG === "both" ? ["dark", "light"] : [THEME_ARG];

const VIEWPORTS = [
  { name: "1440", width: 1440, height: 900 },
];

const ROLES = [
  { key: "CEO", buttonText: "CEO" },
  { key: "ENG_DEPT_HEAD", buttonText: "Eng Head" },
];

async function openSidebarIfMobile(page, width) {
  if (width < 1024) {
    const openBtn = page.getByRole("button", { name: "Open navigation" });
    if (await openBtn.isVisible()) {
      await openBtn.click();
      await page.waitForTimeout(250);
    }
  }
}

async function closeSidebarIfMobile(page, width) {
  if (width < 1024) {
    const closeBtn = page.getByRole("button", { name: "Close navigation" });
    if (await closeBtn.isVisible()) {
      await closeBtn.click();
      await page.waitForTimeout(250);
    }
  }
}

async function checkHorizontalOverflow(page, label) {
  const res = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  if (res.scrollWidth > res.innerWidth) {
    console.warn(
      `[OVERFLOW] ${label}: scrollWidth=${res.scrollWidth} > innerWidth=${res.innerWidth}`
    );
  } else {
    console.log(
      `[OK] ${label}: scrollWidth=${res.scrollWidth} <= innerWidth=${res.innerWidth}`
    );
  }
}

async function run() {
  const browser = await chromium.launch();
  const consoleErrors = [];

  try {
    for (const theme of THEMES) {
      for (const vp of VIEWPORTS) {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
        });
        await context.addInitScript((t) => {
          if (!sessionStorage.getItem("wc-qa-seeded")) {
            localStorage.setItem("wc-theme", t);
            sessionStorage.setItem("wc-qa-seeded", "1");
          }
        }, theme);
        const page = await context.newPage();
        page.on("console", (msg) => {
          if (msg.type() === "error") {
            consoleErrors.push(`[${theme} ${vp.name}] ${msg.text()}`);
          }
        });

        await page.goto(BASE_URL, { waitUntil: "networkidle" });
        await page.waitForSelector("text=Priority executive insight", {
          timeout: 15000,
        });

        // Verify html class matches theme immediately
        const hasDarkClass = await page.evaluate(() =>
          document.documentElement.classList.contains("dark")
        );
        if ((theme === "dark") !== hasDarkClass) {
          throw new Error(
            `Theme mismatch on initial load: expected ${theme}, darkClass=${hasDarkClass}`
          );
        }

        for (const roleObj of ROLES) {
          // Switch role via sidebar control
          await openSidebarIfMobile(page, vp.width);
          await page
            .locator("aside")
            .getByRole("button", { name: roleObj.buttonText, exact: true })
            .click();
          await page.waitForTimeout(500);
          await closeSidebarIfMobile(page, vp.width);

          // 1. Command Centre
          await openSidebarIfMobile(page, vp.width);
          await page
            .locator("aside")
            .getByRole("button", { name: "CEO Command Centre" })
            .click();
          await page.waitForTimeout(600);
          await checkHorizontalOverflow(
            page,
            `${theme}_${roleObj.key}_command_${vp.name}`
          );
          await page.screenshot({
            path: path.join(
              SHOTS_DIR,
              `${theme}_${roleObj.key}_command_${vp.name}.png`
            ),
          });

          // 1b. Chart tooltip on Command Centre
          const lineSvg = page.locator("svg.recharts-surface").first();
          const box = await lineSvg.boundingBox();
          if (box) {
            await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.5);
            await page.waitForTimeout(250);
            await page.screenshot({
              path: path.join(
                SHOTS_DIR,
                `${theme}_${roleObj.key}_tooltip_${vp.name}.png`
              ),
            });
          }

          // 2. SlideOver opened from a heatmap cell
          const heatmapBtn = page
            .locator("button:has-text('Healthy'), button:has-text('Attention'), button:has-text('Critical')")
            .first();
          await heatmapBtn.click();
          await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
          await page.waitForTimeout(300);
          await page.screenshot({
            path: path.join(
              SHOTS_DIR,
              `${theme}_${roleObj.key}_slideover_${vp.name}.png`
            ),
          });
          await page.keyboard.press("Escape");
          await page.waitForTimeout(250);

          // 3. Department Intelligence
          await openSidebarIfMobile(page, vp.width);
          await page
            .locator("aside")
            .getByRole("button", { name: "Department Intelligence" })
            .click();
          await page.waitForTimeout(600);
          await checkHorizontalOverflow(
            page,
            `${theme}_${roleObj.key}_department_${vp.name}`
          );
          await page.screenshot({
            path: path.join(
              SHOTS_DIR,
              `${theme}_${roleObj.key}_department_${vp.name}.png`
            ),
          });

          // 4. Workforce Forecast
          await openSidebarIfMobile(page, vp.width);
          await page
            .locator("aside")
            .getByRole("button", { name: "Workforce Forecast" })
            .click();
          await page.waitForTimeout(600);
          await checkHorizontalOverflow(
            page,
            `${theme}_${roleObj.key}_forecast_${vp.name}`
          );
          await page.screenshot({
            path: path.join(
              SHOTS_DIR,
              `${theme}_${roleObj.key}_forecast_${vp.name}.png`
            ),
          });

          // 5. Review & Validation
          await openSidebarIfMobile(page, vp.width);
          await page
            .locator("aside")
            .getByRole("button", { name: /Review & Validation/ })
            .click();
          await page.waitForTimeout(500);
          await checkHorizontalOverflow(
            page,
            `${theme}_${roleObj.key}_review_${vp.name}`
          );
          await page.screenshot({
            path: path.join(
              SHOTS_DIR,
              `${theme}_${roleObj.key}_review_${vp.name}.png`
            ),
          });

          // 5b. Budget & Plan
          await openSidebarIfMobile(page, vp.width);
          await page
            .locator("aside")
            .getByRole("button", { name: "Budget & Plan" })
            .click();
          await page.waitForSelector("text=People-change calculator", {
            timeout: 10000,
          });
          await page.waitForTimeout(450);
          await checkHorizontalOverflow(
            page,
            `${theme}_${roleObj.key}_budget_${vp.name}`
          );
          await page.screenshot({
            path: path.join(
              SHOTS_DIR,
              `${theme}_${roleObj.key}_budget_${vp.name}.png`
            ),
          });

          // 6. Ask drawer open on "Why is Engineering marked red?"
          await page
            .getByRole("button", { name: "Ask Workforce Compass" })
            .click();
          await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
          await page
            .getByRole("button", { name: "Why is Engineering marked red?" })
            .click();
          await page.waitForSelector("text=Verified evidence", { timeout: 20000 });
          await page.waitForTimeout(300);
          await page.screenshot({
            path: path.join(
              SHOTS_DIR,
              `${theme}_${roleObj.key}_ask_${vp.name}.png`
            ),
          });
          await page.keyboard.press("Escape");
          await page.waitForTimeout(250);
        }

        // Verify toggle persists after reload
        const toggleBtn = page.locator("aside [role='switch'][aria-label^='Switch to ']").first();
        await toggleBtn.click();
        await page.waitForTimeout(150);
        const expectedAfterToggle = theme === "dark" ? false : true;
        await page.reload({ waitUntil: "networkidle" });
        const darkAfterReload = await page.evaluate(() =>
          document.documentElement.classList.contains("dark")
        );
        if (darkAfterReload !== expectedAfterToggle) {
          throw new Error(
            `Theme toggle did not persist after reload (expected dark=${expectedAfterToggle}, got ${darkAfterReload})`
          );
        }
        console.log(`[OK] ${theme} toggle persisted across reload.`);

        await context.close();
      }
    }
  } finally {
    await browser.close();
  }

  if (consoleErrors.length > 0) {
    console.warn("Console errors detected:", consoleErrors);
  } else {
    console.log("Zero console errors across all screens and viewports.");
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
