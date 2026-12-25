/**
 * Idempotent Excel Ingestion Script for `myDocs/FremontMumenaat List-1448.xlsx`
 * - Reads `onlinemain` sheet (or first sheet)
 * - Ignores all columns prefixed with `XXXX-`
 * - Normalizes emails & phones into `member_contacts` (1 default per type)
 * - Upserts `member_profiles` keyed by `its_number`
 *
 * Run: npm run ingest
 */

import * as path from "path";
import * as XLSX from "xlsx";
import { createClient } from "@supabase/supabase-js";
import { emailSchema, normalizePhone, phoneSchema } from "../src/lib/validation";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function cleanStr(val: unknown): string | null {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  if (!s || s === "NaN" || s === "#N/A" || s === "#REF!" || s === "null") return null;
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

async function main() {
  const filePath = path.resolve(process.cwd(), "myDocs/FremontMumenaat List-1448.xlsx");
  console.log("Reading Excel file:", filePath);

  const workbook = XLSX.readFile(filePath);
  const sheetName = workbook.SheetNames.includes("onlinemain")
    ? "onlinemain"
    : workbook.SheetNames[0];

  console.log("Using sheet:", sheetName);
  const sheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });

  let processed = 0;
  let skipped = 0;

  for (const raw of rawRows) {
    // Strip all XXXX- prefixed columns
    const row: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(raw)) {
      if (!key.startsWith("XXXX-")) {
        row[key.trim()] = val;
      }
    }

    const itsNumber = cleanStr(row["ITS Number"] ?? row["ITS#"]);
    const firstName = cleanStr(row["First Name"]);
    const lastName = cleanStr(row["LastName"]);

    if (!itsNumber || !firstName || !lastName) {
      skipped++;
      continue;
    }

    const hofId = cleanStr(row["HOFIDs"]) || itsNumber;
    const yobRaw = Number(row["YOB"]);
    const yob = !Number.isNaN(yobRaw) && yobRaw >= 1900 && yobRaw <= 2100 ? yobRaw : 2000;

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

    const { error: upsertErr } = await supabase
      .from("member_profiles")
      .upsert(profilePayload, { onConflict: "its_number" });

    if (upsertErr) {
      console.error(`Failed upserting ITS ${itsNumber}:`, upsertErr.message);
      skipped++;
      continue;
    }

    // Fetch existing contacts for this member to ensure idempotent default updates
    const { data: existingContacts } = await supabase
      .from("member_contacts")
      .select("id, contact_type, contact_value, is_default")
      .eq("its_number", itsNumber);

    const existingList = existingContacts || [];

    // Primary Email Address -> ALWAYS marked as Default
    const primaryEmails = (cleanStr(row["Email Address"]) || "")
      .split(/[\n,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => emailSchema.safeParse(e).success);

    const secondaryEmails = (cleanStr(row["Email2"]) || "")
      .split(/[\n,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => emailSchema.safeParse(e).success && !primaryEmails.includes(e));

    if (primaryEmails.length > 0) {
      const defaultEmailVal = primaryEmails[0];
      const existingMatch = existingList.find(
        (c) => c.contact_type === "email" && c.contact_value.toLowerCase() === defaultEmailVal
      );

      // Clear any other default email first
      await supabase
        .from("member_contacts")
        .update({ is_default: false })
        .eq("its_number", itsNumber)
        .eq("contact_type", "email");

      if (existingMatch) {
        await supabase
          .from("member_contacts")
          .update({ is_default: true })
          .eq("id", existingMatch.id);
      } else {
        await supabase.from("member_contacts").insert({
          its_number: itsNumber,
          contact_type: "email",
          contact_value: defaultEmailVal,
          is_default: true,
        });
      }
    }

    for (const secEmail of Array.from(new Set([...primaryEmails.slice(1), ...secondaryEmails]))) {
      const exists = existingList.some(
        (c) => c.contact_type === "email" && c.contact_value.toLowerCase() === secEmail
      );
      if (!exists) {
        await supabase.from("member_contacts").insert({
          its_number: itsNumber,
          contact_type: "email",
          contact_value: secEmail,
          is_default: false,
        });
      }
    }

    // Mobile No -> ALWAYS marked as Default
    const phoneRaw = cleanStr(row["Mobile No"]);
    if (phoneRaw && phoneSchema.safeParse(phoneRaw).success) {
      const normalized = normalizePhone(phoneRaw);
      const existingPhone = existingList.find(
        (c) => c.contact_type === "phone" && c.contact_value === normalized
      );

      await supabase
        .from("member_contacts")
        .update({ is_default: false })
        .eq("its_number", itsNumber)
        .eq("contact_type", "phone");

      if (existingPhone) {
        await supabase
          .from("member_contacts")
          .update({ is_default: true })
          .eq("id", existingPhone.id);
      } else {
        await supabase.from("member_contacts").insert({
          its_number: itsNumber,
          contact_type: "phone",
          contact_value: normalized,
          is_default: true,
        });
      }
    }

    processed++;
  }

  console.log(`Ingestion complete. Processed: ${processed}, Skipped: ${skipped}`);
}

main().catch((err) => {
  console.error("Ingestion fatal error:", err);
  process.exit(1);
});
