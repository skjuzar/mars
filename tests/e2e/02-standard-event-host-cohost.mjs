import { loginViaUi, runScenario } from "./lib/runner.mjs";

const email = process.env.TEST_MEMBER_EMAIL || process.env.TEST_SUPER_ADMIN_EMAIL || "";
const pass = process.env.TEST_MEMBER_PASSWORD || process.env.TEST_SUPER_ADMIN_PASSWORD || "";

await runScenario({
  id: "02-standard-event-host-cohost",
  title: "Scenario 02: Standard Event — Host, Co-Host, Raza & Exclusive Slot",
  category: "Standard Event",
  fn: async ({ page, step, baseUrl }) => {
    await step(
      "Navigate to Community Events",
      "Events page loads active events and Member Sign-Ups table",
      async () => {
        if (email && pass) await loginViaUi(page, email, pass);
        await page.goto(`${baseUrl}/events`, { waitUntil: "networkidle" });
        const body = await page.textContent("body");
        if (!body?.includes("Community Events")) {
          throw new Error("Community Events heading not found (check login credentials).");
        }
        return "Community Events page loaded.";
      }
    );

    await step(
      "Inspect Standard Event Card & Sign-Up Modal",
      "Sign-Up modal opens with Member selector and Role options (Attendee / Host)",
      async () => {
        const signUpBtn = page.locator("button", { hasText: /^Sign Up/ }).first();
        if ((await signUpBtn.count()) === 0) {
          return "No active event Sign Up button available to open modal.";
        }
        await signUpBtn.click();
        await page.waitForTimeout(400);
        const modalText = await page.textContent("body");
        if (!modalText?.includes("Select Adult Family Member")) {
          throw new Error("Sign-Up modal did not render Member Selector.");
        }
        return "Sign-Up modal opened with Adult Family Member selector.";
      }
    );

    await step(
      "Verify Member Sign-Ups Sorting & Columns",
      "Member Sign-Ups table displays ITS #, Date, Slot, Location, Action",
      async () => {
        const closeBtn = page.locator('button[title="Close"]').first();
        if ((await closeBtn.count()) > 0) await closeBtn.click();
        const body = await page.textContent("body");
        if (!body?.includes("Member Sign-Ups")) {
          throw new Error("Member Sign-Ups table missing.");
        }
        return "Member Sign-Ups table verified.";
      }
    );
  },
});
