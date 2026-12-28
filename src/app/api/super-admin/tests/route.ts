import { NextRequest, NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { getAuthenticatedContext } from "@/lib/auth-helper";

const execFileAsync = promisify(execFile);

export interface TestScenarioMeta {
  id: string;
  script: string;
  title: string;
  category: string;
  description: string;
}

const SCENARIOS: TestScenarioMeta[] = [
  {
    id: "01-auth-and-roles",
    script: "01-auth-and-roles.mjs",
    title: "Authentication, Verification & Role Access",
    category: "Auth & RBAC",
    description:
      "Happy path & negative tests for login, invalid credentials, unauthenticated redirect, and Role visibility.",
  },
  {
    id: "02-standard-event-host-cohost",
    script: "02-standard-event-host-cohost.mjs",
    title: "Standard Event: Host, Co-Host, Raza & Exclusive",
    category: "Standard Event",
    description:
      "Tests Standard Event card, Sign-Up modal role options, and Member Sign-Ups table.",
  },
  {
    id: "03-standard-event-seating",
    script: "03-standard-event-seating.mjs",
    title: "Standard Event: Multi-Day & Seat Master",
    category: "Standard Event",
    description:
      "Tests dynamic Seat # / Role / Raza column visibility and seat selection guard.",
  },
  {
    id: "04-sherullah-event-master",
    script: "04-sherullah-event-master.mjs",
    title: "Sherullah Event Master & 32-Slot Sunset Generator",
    category: "Sherullah Admin",
    description:
      "Verifies No Host/Co-host lock and 32-slot Sunset auto-generation from Masjid address.",
  },
  {
    id: "05-sherullah-phase1-rules",
    script: "05-sherullah-phase1-rules.mjs",
    title: "Sherullah Phase 1: Segmented Pills & Rules",
    category: "Sherullah Phase 1",
    description:
      "Tests Riba hidden, unselected [Yes]/[No] submit guard, and Lailat-ul Qadr = No pop-up.",
  },
  {
    id: "06-sherullah-phase2-waitlist",
    script: "06-sherullah-phase2-waitlist.mjs",
    title: "Sherullah Phase 2: Seat Map & Waitlist",
    category: "Sherullah Phase 2",
    description:
      "Tests Phase 2 2-tab view, Quota banner, and interactive Seat Map panel.",
  },
  {
    id: "07-admin-jaali-noshow-waitlist",
    script: "07-admin-jaali-noshow-waitlist.mjs",
    title: "Admin Jaali No-Show & Waitlist Hadiya",
    category: "Sherullah Admin",
    description:
      "Tests prioritized waitlist queue, assigned seats list, and instant Seat # search.",
  },
  {
    id: "08-lailat-ul-qadr-seating",
    script: "08-lailat-ul-qadr-seating.mjs",
    title: "Lailat-ul Qadr (Phase 3) Workbench",
    category: "Lailat-ul Qadr",
    description:
      "Tests Draft workbench, Dry-Run Proposal Preview, and Map / Assigned List sub-tabs.",
  },
  {
    id: "09-kpis-and-dashboard",
    script: "09-kpis-and-dashboard.mjs",
    title: "Admin KPIs & Dashboard Filtering",
    category: "KPIs & Dashboard",
    description:
      "Tests Total Capacity default, Rolling 5-Day Sign-up KPI, and Dashboard past-event filtering.",
  },
];

const REPORT_DIR = path.resolve(process.cwd(), "test-reports");

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Super Admin access required." },
      { status: 403 }
    );
  }

  const downloadFile = request.nextUrl.searchParams.get("download");
  if (downloadFile) {
    const safeName = path.basename(downloadFile);
    if (!safeName.endsWith(".pdf")) {
      return NextResponse.json({ error: "Invalid file" }, { status: 400 });
    }
    const filePath = path.join(REPORT_DIR, safeName);
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }
    const buf = fs.readFileSync(filePath);
    return new NextResponse(buf, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${safeName}"`,
      },
    });
  }

  const scenariosWithStatus = SCENARIOS.map((sc) => {
    const latestPath = path.join(REPORT_DIR, `${sc.id}-latest.json`);
    let latest = null;
    if (fs.existsSync(latestPath)) {
      try {
        latest = JSON.parse(fs.readFileSync(latestPath, "utf8"));
      } catch {
        latest = null;
      }
    }
    return { ...sc, latest };
  });

  return NextResponse.json({ scenarios: scenariosWithStatus });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Super Admin access required." },
      { status: 403 }
    );
  }

  if (process.env.VERCEL === "1") {
    return NextResponse.json(
      {
        error:
          "Playwright test execution is only available in local/self-hosted environments.",
      },
      { status: 501 }
    );
  }

  const body = await request.json();
  const scenarioId = String(body.scenarioId || "");
  const scenario = SCENARIOS.find((s) => s.id === scenarioId);
  if (!scenario) {
    return NextResponse.json({ error: "Unknown scenarioId" }, { status: 400 });
  }

  const scriptPath = path.resolve(process.cwd(), "tests/e2e", scenario.script);
  if (!fs.existsSync(scriptPath)) {
    return NextResponse.json({ error: "Script file missing" }, { status: 404 });
  }

  const creds = (body.credentials || {}) as Record<string, string>;
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    TEST_BASE_URL: request.nextUrl.origin || "http://localhost:3001",
    ...(creds.superAdminEmail ? { TEST_SUPER_ADMIN_EMAIL: creds.superAdminEmail } : {}),
    ...(creds.superAdminPassword
      ? { TEST_SUPER_ADMIN_PASSWORD: creds.superAdminPassword }
      : {}),
    ...(creds.adminEmail ? { TEST_ADMIN_EMAIL: creds.adminEmail } : {}),
    ...(creds.adminPassword ? { TEST_ADMIN_PASSWORD: creds.adminPassword } : {}),
    ...(creds.memberEmail ? { TEST_MEMBER_EMAIL: creds.memberEmail } : {}),
    ...(creds.memberPassword ? { TEST_MEMBER_PASSWORD: creds.memberPassword } : {}),
  };

  let stdout = "";
  let stderr = "";
  try {
    const res = await execFileAsync(process.execPath, [scriptPath], {
      cwd: process.cwd(),
      env,
      timeout: 120_000,
    });
    stdout = res.stdout || "";
    stderr = res.stderr || "";
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message?: string };
    stdout = e.stdout || "";
    stderr = e.stderr || e.message || "";
  }

  const marker = "__RESULT_JSON__";
  const line = stdout
    .split("\n")
    .find((l) => l.startsWith(marker));

  if (line) {
    const result = JSON.parse(line.slice(marker.length));
    return NextResponse.json({ result });
  }

  const latestPath = path.join(REPORT_DIR, `${scenario.id}-latest.json`);
  if (fs.existsSync(latestPath)) {
    const result = JSON.parse(fs.readFileSync(latestPath, "utf8"));
    return NextResponse.json({ result });
  }

  return NextResponse.json(
    { error: stderr || "Test script failed before producing a report." },
    { status: 500 }
  );
}
