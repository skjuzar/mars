import { loginViaUi, runScenario } from "./lib/runner.mjs";

const superEmail = process.env.TEST_SUPER_ADMIN_EMAIL || "";
const superPass = process.env.TEST_SUPER_ADMIN_PASSWORD || "";
const memberEmail = process.env.TEST_MEMBER_EMAIL || "";
const memberPass = process.env.TEST_MEMBER_PASSWORD || "";

await runScenario({
  id: "01-auth-and-roles",
  title: "Scenario 01: Authentication, Verification & Role Access Control",
  category: "Auth & RBAC",
  fn: async ({ page, step, baseUrl }) => {
    await step(
      "Load Sign-In Page",
      "Your Gateway to Every Miqaat branding and Sign In form are visible",
      async () => {
        await page.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
        const body = await page.textContent("body");
        if (!body?.includes("Your Gateway to Every Miqaat") && !body?.includes("A Connected Miqaat Experience")) {
          throw new Error("Missing Sign-In portal branding");
        }
        return "Sign-in page loaded with portal branding.";
      }
    );

    await step(
      "Negative: Invalid Password Login",
      "Error message shown and user remains on sign-in page",
      async () => {
        await loginViaUi(page, "invalid-user@example.com", "WrongPass123!");
        const url = page.url();
        if (url.includes("/dashboard")) {
          throw new Error("Unexpectedly redirected to dashboard on invalid login");
        }
        return "Invalid login rejected as expected.";
      }
    );

    await step(
      "Negative: Unauthenticated Access to Admin Route",
      "Redirects unauthenticated user away from /admin/members",
      async () => {
        await page.goto(`${baseUrl}/admin/members`, { waitUntil: "networkidle" });
        if (page.url().includes("/admin/members")) {
          throw new Error("Unauthenticated user stayed on /admin/members");
        }
        return `Redirected to ${page.url()}`;
      }
    );

    if (superEmail && superPass) {
      await step(
        "Happy Path: Super Admin Login & Role Column Visibility",
        "Super Admin accesses /admin/members and sees Role column",
        async () => {
          await loginViaUi(page, superEmail, superPass);
          await page.goto(`${baseUrl}/admin/members`, { waitUntil: "networkidle" });
          const text = await page.textContent("body");
          if (!text?.includes("Role")) {
            throw new Error("Role column not visible to Super Admin");
          }
          return "Super Admin signed in and Role column verified on /admin/members.";
        }
      );
    }

    if (memberEmail && memberPass) {
      await step(
        "Negative: Member Blocked from Super Admin Seat Master",
        "Access Denied or redirect shown on /admin/seat-master",
        async () => {
          await loginViaUi(page, memberEmail, memberPass);
          await page.goto(`${baseUrl}/admin/seat-master`, { waitUntil: "networkidle" });
          const text = await page.textContent("body");
          if (!text?.includes("Access Denied") && page.url().includes("/admin/seat-master")) {
            throw new Error("Member was not blocked from /admin/seat-master");
          }
          return "Member properly blocked from /admin/seat-master.";
        }
      );
    }
  },
});
