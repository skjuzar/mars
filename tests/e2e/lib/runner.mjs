import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

export const BASE_URL = process.env.TEST_BASE_URL || "http://localhost:3001";
export const REPORT_DIR = path.resolve(process.cwd(), "test-reports");

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function loginViaUi(page, email, password) {
  await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  const emailInput = page.locator('input[type="email"]').first();
  const passInput = page.locator('input[type="password"]').first();
  await emailInput.fill(email);
  await passInput.fill(password);
  await Promise.all([
    page.waitForLoadState("networkidle"),
    page.locator('button[type="submit"]').first().click(),
  ]);
  await page.waitForTimeout(800);
}

export async function runScenario({ id, title, category, fn }) {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const startedAt = new Date();
  const stamp = startedAt.toISOString().replace(/[:.]/g, "-");
  const pdfFile = `${id}-${stamp}.pdf`;
  const pdfPath = path.join(REPORT_DIR, pdfFile);
  const latestJsonPath = path.join(REPORT_DIR, `${id}-latest.json`);

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  const steps = [];
  let idx = 0;

  const step = async (name, expected, actionFn) => {
    idx += 1;
    const t0 = Date.now();
    let status = "PASS";
    let actual = expected;
    try {
      const res = await actionFn(page);
      if (typeof res === "string" && res.trim()) actual = res;
    } catch (err) {
      status = "FAIL";
      actual = err instanceof Error ? err.message : String(err);
    }
    let screenshotBase64 = "";
    try {
      const buf = await page.screenshot({ fullPage: true });
      screenshotBase64 = buf.toString("base64");
    } catch {
      // ignore if page closed
    }
    steps.push({
      index: idx,
      name,
      expected,
      actual,
      status,
      durationMs: Date.now() - t0,
      screenshotBase64,
    });
  };

  try {
    await fn({ page, context, step, baseUrl: BASE_URL });
  } catch (err) {
    steps.push({
      index: idx + 1,
      name: "Scenario Execution Error",
      expected: "Clean scenario completion",
      actual: err instanceof Error ? err.message : String(err),
      status: "FAIL",
      durationMs: 0,
      screenshotBase64: "",
    });
  }

  const passedCount = steps.filter((s) => s.status === "PASS").length;
  const failedCount = steps.filter((s) => s.status === "FAIL").length;
  const overallStatus = failedCount === 0 ? "PASS" : "FAIL";

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 24px; }
  .header { border-bottom: 2px solid #065f46; padding-bottom: 12px; margin-bottom: 18px; }
  .title { font-size: 20px; font-weight: 800; margin: 0 0 4px 0; }
  .meta { font-size: 12px; color: #475569; }
  .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }
  .pass { background: #dcfce7; color: #166534; }
  .fail { background: #ffe4e6; color: #9f1239; }
  .step { border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px; margin-bottom: 16px; page-break-inside: avoid; }
  .step-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; font-size: 13px; font-weight: 700; }
  .step-meta { font-size: 11px; color: #334155; margin-bottom: 8px; line-height: 1.45; }
  .shot { width: 100%; max-height: 460px; object-fit: contain; border: 1px solid #e2e8f0; border-radius: 6px; background: #f8fafc; }
</style>
</head>
<body>
  <div class="header">
    <h1 class="title">${escapeHtml(title)}</h1>
    <div class="meta">
      Scenario ID: <strong>${escapeHtml(id)}</strong> &bull;
      Category: <strong>${escapeHtml(category || "E2E")}</strong> &bull;
      Executed: ${escapeHtml(startedAt.toLocaleString())} &bull;
      Result: <span class="badge ${overallStatus === "PASS" ? "pass" : "fail"}">${overallStatus} (${passedCount}/${steps.length} passed)</span>
    </div>
  </div>
  ${steps
    .map(
      (s) => `
    <div class="step">
      <div class="step-head">
        <span>Step ${s.index}: ${escapeHtml(s.name)}</span>
        <span class="badge ${s.status === "PASS" ? "pass" : "fail"}">${s.status} (${s.durationMs}ms)</span>
      </div>
      <div class="step-meta">
        <div><strong>Expected:</strong> ${escapeHtml(s.expected)}</div>
        <div><strong>Actual:</strong> ${escapeHtml(s.actual)}</div>
      </div>
      ${
        s.screenshotBase64
          ? `<img class="shot" src="data:image/png;base64,${s.screenshotBase64}" />`
          : ""
      }
    </div>`
    )
    .join("")}
</body>
</html>`;

  const reportPage = await context.newPage();
  await reportPage.setContent(html, { waitUntil: "load" });
  await reportPage.pdf({ path: pdfPath, format: "A4", printBackground: true });
  await browser.close();

  const summary = {
    id,
    title,
    overallStatus,
    passedCount,
    failedCount,
    totalSteps: steps.length,
    executedAt: startedAt.toISOString(),
    pdfFile,
    steps: steps.map(({ screenshotBase64: _omit, ...rest }) => rest),
  };
  fs.writeFileSync(latestJsonPath, JSON.stringify(summary, null, 2));
  console.log(`__RESULT_JSON__${JSON.stringify(summary)}`);
  if (failedCount > 0) process.exitCode = 1;
}
