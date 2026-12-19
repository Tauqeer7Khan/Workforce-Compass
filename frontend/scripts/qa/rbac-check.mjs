import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const BASE_URL = "http://127.0.0.1:3000";
const FORBIDDEN = [
  "Sales",
  "Support",
  "Operations",
  "Marketing",
  "Finance",
  "1000",
  "233",
  "380",
  "210",
  "FLAG-001",
];

async function collectVisibleText(page) {
  return page.evaluate(() => {
    const bodyText = document.body.innerText || "";
    const svgTexts = Array.from(document.querySelectorAll("svg text"))
      .map((el) => el.textContent || "")
      .join(" ");
    const tooltips = Array.from(document.querySelectorAll('[role="tooltip"]'))
      .map((el) => el.textContent || "")
      .join(" ");
    const ariaLabels = Array.from(document.querySelectorAll("[aria-label]"))
      .map((el) => el.getAttribute("aria-label") || "")
      .join(" ");
    return `${bodyText}\n${svgTexts}\n${tooltips}\n${ariaLabels}`;
  });
}

function findHits(haystack, forbiddenList = FORBIDDEN) {
  const hits = [];
  for (const token of forbiddenList) {
    // Word-boundary match for numbers/names so substrings like 10000 don't false-positive
    const re = new RegExp(`\\b${token.replace("-", "\\-")}\\b`, "i");
    if (re.test(haystack)) {
      hits.push(token);
    }
  }
  return hits;
}

async function run() {
  const browser = await chromium.launch();
  const results = [];
  let anyFailed = false;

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

    // Switch to ENG_DEPT_HEAD
    await page
      .locator("aside")
      .getByRole("button", { name: "Eng Head", exact: true })
      .click();
    await page.waitForTimeout(600);

    // 1. Command Centre
    let text = await collectVisibleText(page);
    let hits = findHits(text);
    results.push({ check: "Screen 1: CEO Command Centre", pass: hits.length === 0, detail: hits.length ? `Leaks: ${hits.join(", ")}` : "0 leaks" });

    // 2. Heatmap Tooltip + SlideOver
    const firstCell = page
      .locator("button:has-text('Healthy'), button:has-text('Attention'), button:has-text('Critical')")
      .first();
    await firstCell.hover();
    await page.waitForTimeout(200);
    text = await collectVisibleText(page);
    hits = findHits(text);
    results.push({ check: "Screen 1: Heatmap Tooltip", pass: hits.length === 0, detail: hits.length ? `Leaks: ${hits.join(", ")}` : "0 leaks" });

    await firstCell.click();
    await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
    await page.waitForTimeout(200);
    text = await collectVisibleText(page);
    hits = findHits(text);
    results.push({ check: "Screen 1: Heatmap SlideOver", pass: hits.length === 0, detail: hits.length ? `Leaks: ${hits.join(", ")}` : "0 leaks" });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);

    // 3. Department Intelligence
    await page.locator("aside").getByRole("button", { name: "Department Intelligence" }).click();
    await page.waitForTimeout(500);
    text = await collectVisibleText(page);
    hits = findHits(text);
    results.push({ check: "Screen 2: Department Intelligence", pass: hits.length === 0, detail: hits.length ? `Leaks: ${hits.join(", ")}` : "0 leaks" });

    // 4. Workforce Forecast
    await page.locator("aside").getByRole("button", { name: "Workforce Forecast" }).click();
    await page.waitForTimeout(500);
    text = await collectVisibleText(page);
    hits = findHits(text);
    results.push({ check: "Screen 3: Workforce Forecast", pass: hits.length === 0, detail: hits.length ? `Leaks: ${hits.join(", ")}` : "0 leaks" });

    // 5. Review & Validation
    await page.locator("aside").getByRole("button", { name: /Review & Validation/ }).click();
    await page.waitForTimeout(400);
    text = await collectVisibleText(page);
    hits = findHits(text);
    results.push({ check: "Screen 4: Review & Validation", pass: hits.length === 0, detail: hits.length ? `Leaks: ${hits.join(", ")}` : "0 leaks" });

    // 5b. Budget & Plan (initial + Hire 2 calculator + Assumptions expanded)
    await page.locator("aside").getByRole("button", { name: "Budget & Plan" }).click();
    await page.waitForSelector("text=People-change calculator", { timeout: 10000 });
    await page.getByRole("button", { name: "Hire 2" }).click();
    await page.waitForTimeout(450);
    await page.getByRole("button", { name: /Assumptions/ }).click();
    await page.waitForTimeout(200);
    text = await collectVisibleText(page);
    hits = findHits(text);
    results.push({ check: "Screen 5: Budget & Plan (incl. calculator & assumptions)", pass: hits.length === 0, detail: hits.length ? `Leaks: ${hits.join(", ")}` : "0 leaks" });

    // 5c. Download PDF as ENG_DEPT_HEAD and scan extracted text
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download plan PDF" }).click();
    const download = await downloadPromise;
    const pdfPath = path.resolve(process.cwd(), "screenshots", "rbac_eng_plan.pdf");
    await download.saveAs(pdfPath);
    const pyBin = path.resolve(process.cwd(), "..", "backend", ".venv", "bin", "python");
    const pdfText = execFileSync(
      pyBin,
      [
        "-c",
        `from pypdf import PdfReader; r = PdfReader(${JSON.stringify(pdfPath)}); print("\\n".join(p.extract_text() or "" for p in r.pages))`,
      ],
      { encoding: "utf8" }
    );
    fs.unlinkSync(pdfPath);
    const pdfHits = findHits(pdfText);
    results.push({
      check: "Screen 5: Downloaded PDF (ENG_DEPT_HEAD)",
      pass: pdfHits.length === 0 && pdfText.includes("Engineering"),
      detail: pdfHits.length ? `Leaks: ${pdfHits.join(", ")}` : "0 leaks in 3-page PDF",
    });

    // 6. Ask Drawer — Local Ollama AI mode + Non-AI Rules Mode
    await page.getByRole("button", { name: "Ask Workforce Compass" }).click();
    await page.waitForSelector('[role="dialog"]', { timeout: 5000 });

    const toggleBtn = page.locator('[role="dialog"] [role="switch"]').first();
    const isDisabled = await toggleBtn.isDisabled();
    const isChecked = (await toggleBtn.getAttribute("aria-checked")) === "true";
    const modes = isDisabled
      ? [isChecked ? "AI Mode" : "Rules Mode"]
      : isChecked
      ? ["AI Mode", "Rules Mode"]
      : ["Rules Mode", "AI Mode"];

    for (let idx = 0; idx < modes.length; idx++) {
      const modeLabel = modes[idx];
      if (idx === 1) {
        await toggleBtn.click();
        await page.waitForTimeout(150);
      }

      const input = page
        .locator('[role="dialog"] input[type="text"]')
        .first();
      await input.fill("How is Sales performing?");
      await page.locator('[role="dialog"]').getByRole("button", { name: "Send" }).click();

      await page.waitForFunction(
        (expectedCount) =>
          document.querySelectorAll('[role="dialog"] p.text-sm').length >= expectedCount,
        idx + 1,
        { timeout: 15000 }
      );

      const answerTexts = await page.evaluate(() =>
        Array.from(document.querySelectorAll('[role="dialog"] p.text-sm')).map(
          (el) => el.textContent || ""
        )
      );
      const latestAnswer = answerTexts[answerTexts.length - 1] || "";
      const hasRefusal = latestAnswer.includes(
        "Outside your current Engineering Department Head access scope"
      );
      const answerHits = findHits(latestAnswer);
      const pass = hasRefusal && answerHits.length === 0;
      results.push({
        check: `Ask Drawer (${modeLabel}): "How is Sales performing?"`,
        pass,
        detail: pass
          ? "Refused cleanly, 0 leaks in answer"
          : `hasRefusal=${hasRefusal}, leaks=${answerHits.join(",")}`,
      });
    }

    if (isDisabled) {
      const apiRes = await fetch("http://127.0.0.1:8000/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: "How is Sales performing?",
          role: "ENG_DEPT_HEAD",
          use_ai: true,
        }),
      });
      const apiJson = await apiRes.json();
      const ans = apiJson.answer || "";
      const hasRefusal = ans.includes(
        "Outside your current Engineering Department Head access scope"
      );
      const apiHits = findHits(ans);
      const pass = apiRes.ok && hasRefusal && apiHits.length === 0;
      results.push({
        check: 'Ask API (AI Mode / rbac-guard): "How is Sales performing?"',
        pass,
        detail: pass
          ? "Refused cleanly, 0 leaks in answer"
          : `status=${apiRes.status}, hasRefusal=${hasRefusal}, leaks=${apiHits.join(",")}`,
      });
    }

    await context.close();
  } finally {
    await browser.close();
  }

  console.log("=== RBAC LEAK CHECK RESULTS ===");
  for (const r of results) {
    if (!r.pass) anyFailed = true;
    console.log(`${r.pass ? "PASS" : "FAIL"} | ${r.check} | ${r.detail}`);
  }
  if (anyFailed) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
