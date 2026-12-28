import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { getProviderConfig } from "@/lib/api-keys";
import { logAuditEvent } from "@/lib/audit";
import { validateExcelFileBytes } from "@/lib/excel-member-import";

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can scan import files." },
      { status: 403 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");
  if (!file || !(file instanceof File)) {
    return NextResponse.json(
      { error: "Please attach an Excel (.xlsx / .xls) file." },
      { status: 400 }
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const localCheck = validateExcelFileBytes(file.name, bytes);
  if (!localCheck.ok) {
    return NextResponse.json({ error: localCheck.error }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: settingsRows } = await admin
    .from("app_settings")
    .select("setting_key, setting_value")
    .in("setting_key", [
      "import_av_scan_enabled",
      "import_av_fail_closed",
      "import_av_block_macros",
    ]);

  let avEnabled = false;
  let failClosed = true;
  let blockMacros = true;

  for (const row of settingsRows || []) {
    if (row.setting_key === "import_av_scan_enabled") {
      avEnabled = Boolean(row.setting_value);
    } else if (row.setting_key === "import_av_fail_closed") {
      failClosed = Boolean(row.setting_value);
    } else if (row.setting_key === "import_av_block_macros") {
      blockMacros = Boolean(row.setting_value);
    }
  }

  if (!avEnabled) {
    return NextResponse.json({
      clean: true,
      scanned: false,
      skippedReason: "AV scan disabled",
    });
  }

  const provider = await getProviderConfig("cloudmersive");
  if (!provider?.apiKey) {
    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "excel_import_av_skipped",
      targetType: "member_profiles",
      details: {
        fileName: file.name,
        reason: "Cloudmersive API key not configured",
        failClosed,
      },
    });
    if (failClosed) {
      return NextResponse.json(
        {
          error:
            "Cloudmersive AV scan is enabled, but no API key is configured in Super Admin → API Keys.",
        },
        { status: 400 }
      );
    }
    return NextResponse.json({
      clean: true,
      scanned: false,
      skippedReason: "No Cloudmersive API key configured (fail-open)",
    });
  }

  try {
    const endpoint = blockMacros
      ? "https://api.cloudmersive.com/virus/scan/file/advanced?allowExecutables=false&allowInvalidFiles=false&allowScripts=false&allowMacros=false"
      : "https://api.cloudmersive.com/virus/scan/file";

    const outgoing = new FormData();
    outgoing.append(
      "inputFile",
      new Blob([bytes], { type: file.type || "application/octet-stream" }),
      file.name
    );

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Apikey: provider.apiKey,
      },
      body: outgoing,
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      await logAuditEvent(admin, {
        actorEmail: ctx.user.email || "unknown",
        action: "excel_import_av_error",
        targetType: "member_profiles",
        details: {
          fileName: file.name,
          status: res.status,
          error: errText.slice(0, 300),
          failClosed,
        },
      });
      if (failClosed) {
        return NextResponse.json(
          {
            error: `Cloudmersive AV scan failed (HTTP ${res.status}). Upload blocked.`,
          },
          { status: 503 }
        );
      }
      return NextResponse.json({
        clean: true,
        scanned: false,
        skippedReason: `Cloudmersive HTTP ${res.status} (fail-open)`,
      });
    }

    const scanResult = (await res.json()) as {
      CleanResult?: boolean;
      FoundViruses?: Array<{ FileName?: string; VirusName?: string }> | null;
    };

    if (scanResult.CleanResult !== true) {
      const viruses = (scanResult.FoundViruses || [])
        .map((v) => v.VirusName || "Unknown threat")
        .join(", ");
      await logAuditEvent(admin, {
        actorEmail: ctx.user.email || "unknown",
        action: "excel_import_av_blocked",
        targetType: "member_profiles",
        details: {
          fileName: file.name,
          foundViruses: scanResult.FoundViruses || [],
        },
      });
      return NextResponse.json(
        {
          clean: false,
          error: `File rejected by Cloudmersive AV scan${viruses ? `: ${viruses}` : "."}`,
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      clean: true,
      scanned: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Scan request error";
    await logAuditEvent(admin, {
      actorEmail: ctx.user.email || "unknown",
      action: "excel_import_av_error",
      targetType: "member_profiles",
      details: {
        fileName: file.name,
        error: message,
        failClosed,
      },
    });
    if (failClosed) {
      return NextResponse.json(
        { error: `Cloudmersive AV scan unavailable (${message}). Upload blocked.` },
        { status: 503 }
      );
    }
    return NextResponse.json({
      clean: true,
      scanned: false,
      skippedReason: `Cloudmersive unreachable (fail-open)`,
    });
  }
}
