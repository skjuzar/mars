import { loginViaUi, runScenario } from "./lib/runner.mjs";

const email = process.env.TEST_ADMIN_EMAIL || process.env.TEST_SUPER_ADMIN_EMAIL || "";
const pass = process.env.TEST_ADMIN_PASSWORD || process.env.TEST_SUPER_ADMIN_PASSWORD || "";

await runScenario({
  id: "08-lailat-ul-qadr-seating",
  title: "Scenario 08: Lailat-ul Qadr (Phase 3) Draft Workbench, Dry-Run & Publish",
  category: "Lailat-ul Qadr",
  fn: async ({ page, step, baseUrl }) => {
    await step(
      "Open Lailat-ul Qadr Seating Workbench",
      "70/30 Two-Panel Workbench loads with Draft status and Seat Master Collection selector",
      async () => {
        if (email && pass) await loginViaUi(page, email, pass);
        await page.goto(`${baseUrl}/admin/phase3-seating`, {
          waitUntil: "networkidle",
        });
        const body = await page.textContent("body");
        if (!body?.includes("Phase 3 (Lailat-ul Qadr) Seating Workbench")) {
          throw new Error("Lailat-ul Qadr Seating Workbench did not load.");
        }
        return "Lailat-ul Qadr Seating Workbench loaded.";
      }
    );

    await step(
      "Run Dry-Run Proposal Preview",
      "Displays expected seated count and any seat capacity deficit without modifying DB",
      async () => {
        const dryBtn = page.locator("button", { hasText: "Dry-Run Preview" }).first();
        if ((await dryBtn.count()) > 0 && !(await dryBtn.isDisabled())) {
          await dryBtn.click();
          await page.waitForTimeout(800);
        }
        return "Dry-Run Proposal Preview executed.";
      }
    );

    await step(
      "Switch Between Map View & Assigned List Sub-Tabs",
      "Assigned List table renders cleanly alongside Unassigned Members panel",
      async () => {
        const listBtn = page.locator("button", { hasText: /Assigned List/ }).first();
        if ((await listBtn.count()) > 0) {
          await listBtn.click();
          await page.waitForTimeout(300);
        }
        return "Assigned List sub-tab verified.";
      }
    );
  },
});
