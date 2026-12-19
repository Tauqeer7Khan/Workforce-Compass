import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const BASE_URL = "http://127.0.0.1:3000";
const MOBILE_DIR = path.resolve(process.cwd(), "screenshots", "mobile");
fs.mkdirSync(MOBILE_DIR, { recursive: true });

const VIEWPORTS = [
  { name: "320x568", width: 320, height: 568, touch: true, themes: ["light"] },
  { name: "375x667", width: 375, height: 667, touch: true, themes: ["light"] },
  { name: "390x844", width: 390, height: 844, touch: true, themes: ["light", "dark"] },
  { name: "412x915", width: 412, height: 915, touch: true, themes: ["light"] },
  { name: "844x390", width: 844, height: 390, touch: true, themes: ["light"] },
  { name: "768x1024", width: 768, height: 1024, touch: true, themes: ["light"] },
  { name: "1024x768", width: 1024, height: 768, touch: false, themes: ["light"] },
  { name: "1280x720", width: 1280, height: 720, touch: false, themes: ["light"] },
];

const SCREENS = [
  { key: "command", nav: "CEO Command Centre" },
  { key: "department", nav: "Department Intelligence" },
  { key: "forecast", nav: "Workforce Forecast" },
  { key: "review", nav: /Review & Validation/ },
  { key: "budget", nav: "Budget & Plan" },
];

async function run() {
  const browser = await chromium.launch();
  const consoleErrors = [];
  const rows = [];
  let anyFail = false;

  try {
    for (const vp of VIEWPORTS) {
      for (const theme of vp.themes) {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          hasTouch: vp.touch,
          isMobile: vp.width < 1024,
        });
        await context.addInitScript((t) => {
          localStorage.setItem("wc-theme", t);
        }, theme);

        const page = await context.newPage();
        page.on("console", (msg) => {
          if (msg.type() === "error") {
            consoleErrors.push(`[${vp.name} ${theme}] ${msg.text()}`);
          }
        });

        await page.goto(BASE_URL, { waitUntil: "networkidle" });
        await page.waitForSelector("text=Priority executive insight", { timeout: 15000 });

        const roles = [
          { key: "CEO", btn: "CEO" },
          { key: "ENG_DEPT_HEAD", btn: "Eng Head" },
          { key: "HR_REVIEWER", btn: "HR Reviewer", reviewOnly: true },
        ];

        for (const r of roles) {
          const openNav = page.getByRole("button", { name: "Open navigation" });
          if ((await openNav.isVisible()) && (await openNav.getAttribute("aria-expanded")) !== "true") {
            await openNav.click();
            await page.waitForTimeout(200);
          }
          await page.locator("aside").getByRole("button", { name: r.btn, exact: true }).click();
          await page.waitForTimeout(350);

          const scrList = r.reviewOnly
            ? SCREENS.filter((s) => s.key === "review")
            : SCREENS;

          for (const scr of scrList) {
            if ((await openNav.isVisible()) && (await openNav.getAttribute("aria-expanded")) !== "true") {
              await openNav.click();
              await page.waitForTimeout(200);
            }
            await page.locator("aside").getByRole("button", { name: scr.nav }).click();
            await page.waitForTimeout(350);

            const metrics = await page.evaluate((isSmall) => {
              const sw = document.documentElement.scrollWidth;
              const iw = window.innerWidth;

              // Small tap targets (<44px height on <1024px)
              const smallTargets = [];
              if (isSmall) {
                for (const el of document.querySelectorAll("button, a")) {
                  const style = window.getComputedStyle(el);
                  if (style.display === "none" || style.visibility === "hidden") continue;
                  const rect = el.getBoundingClientRect();
                  if (rect.width === 0 || rect.height === 0) continue;
                  if (rect.height < 43.5) {
                    const txt = (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30);
                    smallTargets.push(`${txt}(${Math.round(rect.width)}x${Math.round(rect.height)})`);
                  }
                }
              }

              // Text < 11px
              const tinyText = [];
              const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
              let node;
              while ((node = walker.nextNode())) {
                if (!node.nodeValue || !node.nodeValue.trim()) continue;
                const parent = node.parentElement;
                if (!parent) continue;
                const style = window.getComputedStyle(parent);
                if (style.display === "none" || style.visibility === "hidden") continue;
                const rect = parent.getBoundingClientRect();
                if (rect.width === 0 || rect.height === 0) continue;
                const fs = parseFloat(style.fontSize);
                if (fs < 10.9) {
                  tinyText.push(`${node.nodeValue.trim().slice(0, 20)}(${fs}px)`);
                }
              }

              return { sw, iw, smallTargets: smallTargets.slice(0, 5), tinyText: tinyText.slice(0, 5) };
            }, vp.width < 1024);

            const overflowOk = metrics.sw <= metrics.iw;
            if (!overflowOk) anyFail = true;

            rows.push({
              vp: vp.name,
              theme,
              role: r.key,
              screen: scr.key,
              overflowOk,
              sw: metrics.sw,
              iw: metrics.iw,
              smallTargets: metrics.smallTargets,
              tinyText: metrics.tinyText,
            });

            if (vp.name === "390x844" && r.key === "CEO") {
              await page.screenshot({
                path: path.join(MOBILE_DIR, `${theme}_390_${scr.key}.png`),
              });
            }
          }
        }
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }

  console.log("=== MOBILE & VIEWPORT QA RESULTS ===");
  for (const row of rows) {
    const targetNote = row.smallTargets.length ? ` | smallTargets=[${row.smallTargets.join(",")}]` : "";
    const textNote = row.tinyText.length ? ` | tinyText=[${row.tinyText.join(",")}]` : "";
    console.log(
      `${row.overflowOk ? "PASS" : "FAIL"} | ${row.vp} | ${row.theme} | ${row.role} | ${row.screen} | ${row.sw}<=${row.iw}${targetNote}${textNote}`
    );
  }
  console.log(`Console errors: ${consoleErrors.length}`);
  if (consoleErrors.length) console.log(consoleErrors);
  if (anyFail || consoleErrors.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
