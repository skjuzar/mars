import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getAuthenticatedContext } from "@/lib/auth-helper";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailSchema, normalizePhone, phoneSchema } from "@/lib/validation";

function cleanStr(val: unknown): string | null {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  if (!s || s === "NaN" || s === "#N/A" || s === "#REF!" || s === "null") {
    return null;
  }
  return s;
}

function cleanUpper(val: unknown): string | null {
  const s = cleanStr(val);
  return s ? s.toUpperCase() : null;
}

function parseBool(val: unknown): boolean {
  const s = cleanUpper(val);
  return s === "Y" || s === "YES" || s === "TRUE" || s === "1";
}

interface ParsedExcelMember {
  its_number: string;
  profilePayload: Record<string, unknown>;
  primaryEmail: string | null;
  secondaryEmails: string[];
  defaultPhone: string | null;
}

function parseExcelBuffer(buf: Buffer): {
  parsed: ParsedExcelMember[];
  skippedRows: number;
} {
  const workbook = XLSX.read(buf, { type: "buffer" });
  const sheetName = workbook.SheetNames.includes("onlinemain")
    ? "onlinemain"
    : workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: null,
  });

  const parsed: ParsedExcelMember[] = [];
  let skippedRows = 0;

  for (const raw of rawRows) {
    const row: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(raw)) {
      if (!key.startsWith("XXXX-")) {
        row[key.trim()] = val;
      }
    }

    const itsNumber = cleanStr(row["ITS Number"] ?? row["ITS#"]);
    const firstName = cleanStr(row["First Name"]);
    const lastName = cleanStr(row["LastName"] ?? row["Last Name"]);

    if (!itsNumber || !firstName || !lastName) {
      skippedRows += 1;
      continue;
    }

    const hofId = cleanStr(row["HOFIDs"] ?? row["HOF ID"]) || itsNumber;
    const yobRaw = Number(row["YOB"]);
    const yob =
      !Number.isNaN(yobRaw) && yobRaw >= 1900 && yobRaw <= 2100 ? yobRaw : 2000;

    const streetName = cleanStr(row["Street Name"]);
    const aptUnitNo = cleanStr(row["Apt/Unit No"]);
    const cityVal = cleanStr(row["City"]);
    const stateVal = cleanStr(row["State"]);
    const zipVal = cleanStr(row["Zip Code"]);

    const profilePayload: Record<string, unknown> = {
      its_number: itsNumber,
      hof_id: hofId,
      title: cleanStr(row["Title"]),
      first_name: firstName,
      middle_name: cleanStr(row["Middle"]),
      last_name: lastName,
      yob,
      guest: parseBool(row["Guest"]),
      ...(streetName ? { street_name: streetName } : {}),
      ...(aptUnitNo ? { apt_unit_no: aptUnitNo } : {}),
      ...(cityVal ? { city: cityVal } : {}),
      ...(stateVal ? { state: stateVal } : {}),
      ...(zipVal ? { zip_code: zipVal } : {}),
      org: cleanStr(row["Org"]),
      mdr_no: cleanStr(row["Mdr#"]),
      mdr_nm: cleanStr(row["MdrNm"]),
      haafiz: cleanUpper(row["Haafiz"]),
      prime: cleanUpper(row["Prime"]),
      chair: parseBool(row["Chair"]),
      momkid: cleanStr(row["Momkid"]),
      moms: cleanStr(row["Moms"]),
      ckng_no: cleanStr(row["Ckng#"]),
      jaman_group: cleanStr(row["Jaman Group"]),
      lead: cleanStr(row["Lead"]),
      masjid_safai: cleanStr(row["Masjid Safai"]),
      moallima: cleanUpper(row["Moallima"]),
      roti_comm: cleanUpper(row["Roti Comm"]),
      riba: cleanStr(row["Riba"]),
      zakeraat: cleanStr(row["Zakeraat"]),
      zakeraat_party: cleanStr(row["Zakeraat Party"]),
      zakeraat_id: cleanStr(row["Zakeraat ID"]),
      muntasebaat: cleanUpper(row["Muntasebaat"]),
    };

    const primaryEmails = (cleanStr(row["Email Address"]) || "")
      .split(/[\n,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => emailSchema.safeParse(e).success);

    const secEmails = (cleanStr(row["Email2"]) || "")
      .split(/[\n,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(
        (e) => emailSchema.safeParse(e).success && !primaryEmails.includes(e)
      );

    const phoneRaw = cleanStr(row["Mobile No"]);
    const defaultPhone =
      phoneRaw && phoneSchema.safeParse(phoneRaw).success
        ? normalizePhone(phoneRaw)
        : null;

    parsed.push({
      its_number: itsNumber,
      profilePayload,
      primaryEmail: primaryEmails[0] || null,
      secondaryEmails: Array.from(
        new Set([...primaryEmails.slice(1), ...secEmails])
      ),
      defaultPhone,
    });
  }

  return { parsed, skippedRows };
}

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

  // JSON action: Purge / Initialize Members (Keep Super Admin)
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

      return NextResponse.json({
        success: true,
        purgedProfiles: purgeItsList.length,
        purgedAuthUsers,
      });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  // Multipart Excel Delta Import (mode = "preview" | "apply")
  const formData = await request.formData();
  const file = formData.get("file");
  const mode = String(formData.get("mode") || "preview");
  if (!file || !(file instanceof File)) {
    return NextResponse.json(
      { error: "Please attach an Excel (.xlsx) file." },
      { status: 400 }
    );
  }

  const arrayBuf = await file.arrayBuffer();
  const { parsed, skippedRows } = parseExcelBuffer(Buffer.from(arrayBuf));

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
      const newV = item.profilePayload[f] ?? "";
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

  return NextResponse.json({
    success: true,
    appliedInserts,
    appliedUpdates,
    unchangedCount,
  });
}
