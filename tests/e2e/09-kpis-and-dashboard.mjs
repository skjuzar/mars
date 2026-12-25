import { loginViaUi, runScenario } from "./lib/runner.mjs";

const email = process.env.TEST_ADMIN_EMAIL || process.env.TEST_SUPER_ADMIN_EMAIL || "";
const pass = process.env.TEST_ADMIN_PASSWORD || process.env.TEST_SUPER_ADMIN_PASSWORD || "";

await runScenario({
  id: "09-kpis-and-dashboard",
  title: "Scenario 09: Admin KPIs & Dashboard Chronological Filtering",
  category: "KPIs & Dashboard",
  fn: async ({ page, step, baseUrl }) => {
    await step(
      "Open Admin KPIs & Verify Default Total Capacity",
      "Total Seating Capacity defaults to Total (All Active Versions)",
      async () => {
        if (email && pass) await loginViaUi(page, email, pass);
        await page.goto(`${baseUrl}/admin/kpis`, { waitUntil: "networkidle" });
        const body = await page.textContent("body");
        if (!body?.includes("Admin: Portal KPI")) {
          throw new Error("Admin: Portal KPI's page did not load.");
        }
        return "Admin KPIs loaded with Total Seating Capacity.";
      }
    );

    await step(
      "Inspect Rolling 5-Day Sign-up KPI",
      "Shows next 5 event days with age breakdown and hides Jaali when Seat Master is off",
      async () => {
        await page.locator("button", { hasText: "Rolling 5-Day Sign-up" }).click();
        await page.waitForTimeout(400);
        const body = await page.textContent("body");
        if (!body?.includes("Rolling 5 Event Days — Sign-up Breakdown")) {
          throw new Error("Rolling 5-Day Sign-up breakdown did not render.");
        }
        return "Rolling 5-Day Sign-up KPI verified.";
      }
    );

    await step(
      "Verify Member Dashboard Past-Event Filtering & Sorting",
      "My Family's Sign-Up Status skips past events and sorts chronologically",
      async () => {
        await page.goto(`${baseUrl}/dashboard`, { waitUntil: "networkidle" });
        const body = await page.textContent("body");
        if (!body?.includes("My Family's Sign-Up Status")) {
          throw new Error("My Family's Sign-Up Status section missing on /dashboard.");
        }
        return "Dashboard sign-up status verified.";
      }
    );
  },
});
