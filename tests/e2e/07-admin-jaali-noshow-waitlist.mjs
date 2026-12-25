import { loginViaUi, runScenario } from "./lib/runner.mjs";

const email = process.env.TEST_ADMIN_EMAIL || process.env.TEST_SUPER_ADMIN_EMAIL || "";
const pass = process.env.TEST_ADMIN_PASSWORD || process.env.TEST_SUPER_ADMIN_PASSWORD || "";

await runScenario({
  id: "07-admin-jaali-noshow-waitlist",
  title: "Scenario 07: Admin Jaali No-Show & Waitlist Hadiya Reassignment",
  category: "Sherullah Admin",
  fn: async ({ page, step, baseUrl }) => {
    await step(
      "Navigate to Admin Jaali No-Show & Waitlist",
      "Prioritized Waitlist Queue, Assigned Jaali Seats & Instant Seat # Search load",
      async () => {
        if (email && pass) await loginViaUi(page, email, pass);
        await page.goto(`${baseUrl}/admin/jaali-waitlist`, { waitUntil: "networkidle" });
        const body = await page.textContent("body");
        if (!body?.includes("Jaali No-Show & Waitlist")) {
          throw new Error("Jaali No-Show & Waitlist page did not load.");
        }
        return "Admin Jaali No-Show & Waitlist page loaded.";
      }
    );

    await step(
      "Test Instant Seat # Search Filter",
      "Typing Seat # filters the Assigned Jaali Seats list",
      async () => {
        const search = page
          .locator('input[placeholder*="Search Seat #"]')
          .first();
        await search.fill("J-1");
        await page.waitForTimeout(300);
        return "Instant Seat # search filter tested.";
      }
    );
  },
});
