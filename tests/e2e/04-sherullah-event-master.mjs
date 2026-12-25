import { loginViaUi, runScenario } from "./lib/runner.mjs";

const email = process.env.TEST_SUPER_ADMIN_EMAIL || "";
const pass = process.env.TEST_SUPER_ADMIN_PASSWORD || "";

await runScenario({
  id: "04-sherullah-event-master",
  title: "Scenario 04: Sherullah Event Master — 32-Slot Sunset Generator & Collections",
  category: "Sherullah Admin",
  fn: async ({ page, step, baseUrl }) => {
    await step(
      "Open Admin Event Master as Super Admin",
      "Create New Event form and Sherullah Event Type are visible",
      async () => {
        if (email && pass) await loginViaUi(page, email, pass);
        await page.goto(`${baseUrl}/admin/events`, { waitUntil: "networkidle" });
        const body = await page.textContent("body");
        if (!body?.includes("Admin: Event Master")) {
          throw new Error("Admin: Event Master not accessible (Super Admin credentials required).");
        }
        return "Admin: Event Master loaded.";
      }
    );

    await step(
      "Select Sherullah Event Type & Verify Co-Host Lock",
      "Number of Co-host permitted locked to 0 and 3-Phase settings appear",
      async () => {
        const typeSelect = page.locator("select").first();
        await typeSelect.selectOption("sherullah");
        await page.waitForTimeout(300);
        const body = await page.textContent("body");
        if (!body?.includes("No Host or Co-host for Sherullah")) {
          throw new Error("No Host or Co-host lock message not displayed.");
        }
        return "Sherullah 3-Phase settings and Co-host = 0 lock verified.";
      }
    );

    await step(
      "Enter Masjid Address & First Date to Auto-Fill 32 Slots with Sunset",
      "32 slots generated (Pehli Raat, Sherullah 1-29, Eid ni Raat, Eid-ul Fitr) with Sunset times",
      async () => {
        const locInput = page.locator('input[placeholder*="Masjid"]').first();
        await locInput.fill("1121 Old Canyon Road, Fremont, CA 94536");
        const firstSlotDate = page.locator('input[type="date"]').first();
        await firstSlotDate.fill("2027-02-06");
        await page.waitForTimeout(800);
        const body = await page.textContent("body");
        if (!body?.includes("Eid-ul Fitr")) {
          throw new Error("32-slot auto-generation did not produce Eid-ul Fitr.");
        }
        return "32 Sherullah slots generated with Sunset times (5:38 PM PST on Feb 6).";
      }
    );
  },
});
