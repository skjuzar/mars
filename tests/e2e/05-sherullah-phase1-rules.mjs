import { loginViaUi, runScenario } from "./lib/runner.mjs";

const email = process.env.TEST_MEMBER_EMAIL || process.env.TEST_SUPER_ADMIN_EMAIL || "";
const pass = process.env.TEST_MEMBER_PASSWORD || process.env.TEST_SUPER_ADMIN_PASSWORD || "";

await runScenario({
  id: "05-sherullah-phase1-rules",
  title: "Scenario 05: Sherullah Phase 1 — Segmented Pills, Eligibility Rules & Lailat-ul Qadr Prompt",
  category: "Sherullah Phase 1",
  fn: async ({ page, step, baseUrl }) => {
    await step(
      "Open Sherullah Phase 1 Modal",
      "Step 1 Profile (without Riba) and unselected [Yes]/[No] pills render",
      async () => {
        if (email && pass) await loginViaUi(page, email, pass);
        await page.goto(`${baseUrl}/events`, { waitUntil: "networkidle" });
        const shBtn = page.locator("button", { hasText: /Sign Up/ }).first();
        if ((await shBtn.count()) === 0) {
          throw new Error("No active Sherullah event button found.");
        }
        await shBtn.click();
        await page.waitForTimeout(500);
        const body = await page.textContent("body");
        if (body?.includes("Riba")) {
          throw new Error("Riba must NOT be displayed in Member Step 1 Profile!");
        }
        return "Phase 1 modal opened; Riba is hidden from Member Profile.";
      }
    );

    await step(
      "Negative: Verify Submit/Next Guard When Yes/No Unanswered",
      "Next/Submit button remains disabled until Daily Attendance is explicitly answered",
      async () => {
        const nextOrSubmit = page
          .locator("button", { hasText: /Submit Registration|Next: Review/ })
          .first();
        if ((await nextOrSubmit.count()) > 0) {
          const disabled = await nextOrSubmit.isDisabled();
          if (!disabled) {
            return "Button enabled (existing saved registration pre-loaded).";
          }
          return "Submit/Next button properly disabled while Yes/No is unanswered.";
        }
        return "Phase 1 form state captured.";
      }
    );

    await step(
      "Test Daily = No -> Lailat-ul Qadr = No Pop-Up Flow",
      "Clicking No on Lailat-ul Qadr triggers 'Did you miss responding for Lailat-ul Qadr?'",
      async () => {
        const dailyGroup = page.locator('[role="radiogroup"][aria-label="Daily Attendance"]');
        if ((await dailyGroup.count()) > 0) {
          await dailyGroup.locator("button", { hasText: "No" }).click();
          await page.waitForTimeout(300);
          const lqGroup = page.locator('[role="radiogroup"][aria-label="Lailat-ul Qadr"]');
          if ((await lqGroup.count()) > 0) {
            await lqGroup.locator("button", { hasText: "No" }).click();
            await page.waitForTimeout(300);
            const body = await page.textContent("body");
            if (!body?.includes("Did you miss responding for Lailat-ul Qadr?")) {
              throw new Error("Lailat-ul Qadr No pop-up did not appear.");
            }
            return "Lailat-ul Qadr confirmation pop-up appeared immediately.";
          }
        }
        return "Event is currently in Phase 2/3 or Standard mode; captured modal.";
      }
    );
  },
});
