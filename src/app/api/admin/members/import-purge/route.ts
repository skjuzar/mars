import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit";
import {
  importRowsRequestSchema,
  parseExcelBytes,
  validateExcelFileBytes,
  type ParsedExcelMember,
} from "@/lib/excel-member-import";

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx || ctx.role !== "super_admin") {
    return NextResponse.json(
      { error: "Only Super Admin can import or purge members." },
      { status: 403 }
    );
  }

  const admin = createAdminClient();
  const contentType = request.headers.get("content-type") || "";

  let mode = "preview";
  let parsed: ParsedExcelMember[] = [];
  let skippedRows = 0;

  // JSON action: Purge / Initialize Members OR Client-side parsed Excel Import
  if (contentType.includes("application/json")) {
    const body = await request.json();
    if (body.action === "purge_initialize") {
      if (String(body.confirmation || "").trim() !== "PURGE") {
        return NextResponse.json(
          { error: 'Please type "PURGE" to confirm.' },
          { status: 400 }
        );
      }

      const { data: superAdmins } = await admin
        .from("member_profiles")
        .select("its_number, auth_user_id")
        .eq("role", "super_admin");

      const protectedAuthIds = new Set<string>([ctx.user.id]);
      for (const sa of superAdmins || []) {
        if (sa.auth_user_id) protectedAuthIds.add(sa.auth_user_id);
      }

      const { data: toPurge } = await admin
        .from("member_profiles")
        .select("its_number, auth_user_id")
        .neq("role", "super_admin");

      const purgeItsList = (toPurge || []).map((m) => m.its_number);
      const authIdsToDelete = Array.from(
        new Set(
          (toPurge || [])
            .map((m) => m.auth_user_id)
            .filter(
              (uid): uid is string => Boolean(uid) && !protectedAuthIds.has(uid)
            )
        )
      );

      if (purgeItsList.length > 0) {
        for (let i = 0; i < purgeItsList.length; i += 200) {
          await admin
            .from("member_profiles")
            .delete()
            .in("its_number", purgeItsList.slice(i, i + 200));
        }
      }

      await admin.from("pending_signups").delete().neq("status", "___none___");

      let purgedAuthUsers = 0;
      for (const uid of authIdsToDelete) {
        const { error: delAuthErr } = await admin.auth.admin.deleteUser(uid);
        if (!delAuthErr) purgedAuthUsers += 1;
      }

      await logAuditEvent(admin, {
        actorEmail: ctx.user.email || "unknown",
        action: "purge_members",
        targetType: "member_profiles",
        details: {
          purgedProfiles: purgeItsList.length,
          purgedAuthUsers,
        },
      });

      return NextResponse.json({
        success: true,
        purgedProfiles: purgeItsList.length,
        purgedAuthUsers,
      });
    }

    if (body.action === "excel_import") {
      const validated = importRowsRequestSchema.safeParse(body);
      if (!validated.success) {
        return NextResponse.json(
          {
            error: `Invalid import payload: ${validated.error.errors[0]?.message || "Schema validation failed"}`,
          },
          { status: 400 }
        );
      }
      mode = validated.data.mode;
      parsed = validated.data.rows;
      skippedRows = validated.data.skippedRows;
    } else {
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
  } else {
    // Fallback Multipart Excel Delta Import (with strict byte/macro validation)
    const formData = await request.formData();
    const file = formData.get("file");
    mode = String(formData.get("mode") || "preview");
    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Please attach an Excel (.xlsx / .xls) file." },
        { status: 400 }
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const fileCheck = validateExcelFileBytes(file.name, bytes);
    if (!fileCheck.ok) {
      return NextResponse.json({ error: fileCheck.error }, { status: 400 });
    }
    const res = parseExcelBytes(bytes);
    parsed = res.parsed;
    skippedRows = res.skippedRows;
  }

  const [{ data: existingProfiles }, { data: existingContacts }] =
    await Promise.all([
      admin.from("member_profiles").select("*"),
      admin
        .from("member_contacts")
        .select("id, its_number, contact_type, contact_value, is_default"),
    ]);

  const profileMap = new Map(
    (existingProfiles || []).map((p) => [p.its_number, p])
  );
  const contactsByIts = new Map<
    string,
    Array<{
      id: string;
      contact_type: string;
      contact_value: string;
      is_default: boolean;
    }>
  >();
  for (const c of existingContacts || []) {
    if (!contactsByIts.has(c.its_number)) contactsByIts.set(c.its_number, []);
    contactsByIts.get(c.its_number)!.push(c);
  }

  const inserts: Array<{ its_number: string; name: string; hof_id: string }> = [];
  const updates: Array<{
    its_number: string;
    name: string;
    changes: Array<{ field: string; oldVal: string; newVal: string }>;
  }> = [];
  let unchangedCount = 0;

  const toApply: Array<{ item: ParsedExcelMember; isNew: boolean }> = [];
  const excelItsSet = new Set<string>();

  for (const item of parsed) {
    excelItsSet.add(item.its_number);
    const existing = profileMap.get(item.its_number);
    const fullName = `${item.profilePayload.first_name} ${item.profilePayload.last_name}`;

    if (!existing) {
      inserts.push({
        its_number: item.its_number,
        name: fullName,
        hof_id: String(item.profilePayload.hof_id),
      });
      toApply.push({ item, isNew: true });
      continue;
    }

    const changes: Array<{ field: string; oldVal: string; newVal: string }> = [];
    const compareFields = [
      "hof_id",
      "first_name",
      "last_name",
      "title",
      "yob",
      "city",
      "org",
      "chair",
      "guest",
      "riba",
    ];

    for (const f of compareFields) {
      const oldV = existing[f] ?? "";
      const newV = (item.profilePayload as Record<string, unknown>)[f] ?? "";
      if (String(oldV) !== String(newV)) {
        changes.push({
          field: f,
          oldVal: String(oldV || "—"),
          newVal: String(newV || "—"),
        });
      }
    }

    const cList = contactsByIts.get(item.its_number) || [];
    const oldEmail =
      cList.find((c) => c.contact_type === "email" && c.is_default)
        ?.contact_value ||
      cList.find((c) => c.contact_type === "email")?.contact_value ||
      "";
    if (item.primaryEmail && item.primaryEmail !== oldEmail.toLowerCase()) {
      changes.push({
        field: "default_email",
        oldVal: oldEmail || "—",
        newVal: item.primaryEmail,
      });
    }

    const oldPhone =
      cList.find((c) => c.contact_type === "phone" && c.is_default)
        ?.contact_value ||
      cList.find((c) => c.contact_type === "phone")?.contact_value ||
      "";
    if (item.defaultPhone && item.defaultPhone !== oldPhone) {
      changes.push({
        field: "default_phone",
        oldVal: oldPhone || "—",
        newVal: item.defaultPhone,
      });
    }

    if (changes.length > 0) {
      updates.push({ its_number: item.its_number, name: fullName, changes });
      toApply.push({ item, isNew: false });
    } else {
      unchangedCount += 1;
    }
  }

  const missingFromExcel = (existingProfiles || [])
    .filter((p) => !excelItsSet.has(p.its_number))
    .map((p) => ({
      its_number: p.its_number,
      name: `${p.first_name} ${p.last_name}`.trim(),
      role: p.role,
    }));

  if (mode === "preview") {
    return NextResponse.json({
      preview: {
        totalRows: parsed.length,
        skippedRows,
        inserts,
        updates,
        unchangedCount,
        missingFromExcel,
      },
    });
  }

  // Apply Delta Changes (only inserts & changed rows; preserves auth_user_id & role)
  let appliedInserts = 0;
  let appliedUpdates = 0;

  for (const { item, isNew } of toApply) {
    if (isNew) {
      const { error } = await admin.from("member_profiles").insert({
        ...item.profilePayload,
        role: "member",
      });
      if (!error) appliedInserts += 1;
    } else {
      const { error } = await admin
        .from("member_profiles")
        .update({
          ...item.profilePayload,
          updated_at: new Date().toISOString(),
        })
        .eq("its_number", item.its_number);
      if (!error) appliedUpdates += 1;
    }

    const existingList = contactsByIts.get(item.its_number) || [];
    if (item.primaryEmail) {
      const match = existingList.find(
        (c) =>
          c.contact_type === "email" &&
          c.contact_value.toLowerCase() === item.primaryEmail
      );
      await admin
        .from("member_contacts")
        .update({ is_default: false })
        .eq("its_number", item.its_number)
        .eq("contact_type", "email");
      if (match) {
        await admin
          .from("member_contacts")
          .update({ is_default: true })
          .eq("id", match.id);
      } else {
        await admin.from("member_contacts").insert({
          its_number: item.its_number,
          contact_type: "email",
          contact_value: item.primaryEmail,
          is_default: true,
        });
      }
    }

    for (const sec of item.secondaryEmails) {
      const exists = existingList.some(
        (c) =>
          c.contact_type === "email" && c.contact_value.toLowerCase() === sec
      );
      if (!exists) {
        await admin.from("member_contacts").insert({
          its_number: item.its_number,
          contact_type: "email",
          contact_value: sec,
          is_default: false,
        });
      }
    }

    if (item.defaultPhone) {
      const match = existingList.find(
        (c) =>
          c.contact_type === "phone" && c.contact_value === item.defaultPhone
      );
      await admin
        .from("member_contacts")
        .update({ is_default: false })
        .eq("its_number", item.its_number)
        .eq("contact_type", "phone");
      if (match) {
        await admin
          .from("member_contacts")
          .update({ is_default: true })
          .eq("id", match.id);
      } else {
        await admin.from("member_contacts").insert({
          its_number: item.its_number,
          contact_type: "phone",
          contact_value: item.defaultPhone,
          is_default: true,
        });
      }
    }
  }

  await logAuditEvent(admin, {
    actorEmail: ctx.user.email || "unknown",
    action: "delta_import_members",
    targetType: "member_profiles",
    details: { appliedInserts, appliedUpdates, unchangedCount },
  });

  return NextResponse.json({
    success: true,
    appliedInserts,
    appliedUpdates,
    unchangedCount,
  });
}
