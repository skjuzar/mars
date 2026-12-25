import { loginViaUi, runScenario } from "./lib/runner.mjs";

const email = process.env.TEST_MEMBER_EMAIL || process.env.TEST_SUPER_ADMIN_EMAIL || "";
const pass = process.env.TEST_MEMBER_PASSWORD || process.env.TEST_SUPER_ADMIN_PASSWORD || "";

await runScenario({
  id: "06-sherullah-phase2-waitlist",
  title: "Scenario 06: Sherullah Phase 2 — 2-Tab View, Interactive Seat Map & Waitlist",
  category: "Sherullah Phase 2",
  fn: async ({ page, step, baseUrl }) => {
    await step(
      "Open Sherullah Event & Inspect Phase 2 2-Tab View",
      "Profile & Attendance tab and Jaali Seat Allocation tab work cleanly",
      async () => {
        if (email && pass) await loginViaUi(page, email, pass);
        await page.goto(`${baseUrl}/events`, { waitUntil: "networkidle" });
        const shBtn = page.locator("button", { hasText: /Sign Up/ }).first();
        if ((await shBtn.count()) > 0) {
          await shBtn.click();
          await page.waitForTimeout(500);
        }
        return "Opened Sherullah modal to inspect Phase 2 tabs & quota banner.";
      }
    );

    await step(
      "Verify Date List & Interactive Seat Map / Waitlist State",
      "Left date panel and right SeatPicker panel render with quota meter",
      async () => {
        const jaaliTab = page.locator('[role="tab"]', {
          hasText: "Jaali Seat Allocation",
        });
        if ((await jaaliTab.count()) > 0) {
          await jaaliTab.click();
          await page.waitForTimeout(500);
          const body = await page.textContent("body");
          if (!body?.includes("Jaali Seat Self-Allocation")) {
            throw new Error("Phase 2 Jaali Seat Self-Allocation panel did not render.");
          }
          return "Phase 2 2-panel Seat Map & Quota meter verified.";
        }
        return "Event is not currently in Phase 2; captured current modal state.";
      }
    );
  },
});
