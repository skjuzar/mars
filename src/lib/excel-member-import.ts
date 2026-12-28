import * as XLSX from "xlsx";
import { z } from "zod";
import { emailSchema, normalizePhone, phoneSchema } from "@/lib/validation";

export const MAX_IMPORT_FILE_MB = 3.5;
export const MAX_IMPORT_FILE_BYTES = Math.floor(MAX_IMPORT_FILE_MB * 1024 * 1024);

export const parsedProfilePayloadSchema = z.object({
  its_number: z.string().min(1).max(32),
  hof_id: z.string().min(1).max(32),
  title: z.string().max(32).nullable(),
  first_name: z.string().min(1).max(120),
  middle_name: z.string().max(120).nullable(),
  last_name: z.string().min(1).max(120),
  yob: z.number().int().min(1900).max(2100),
  guest: z.boolean(),
  street_name: z.string().max(250).optional(),
  apt_unit_no: z.string().max(64).optional(),
  city: z.string().max(120).optional(),
  state: z.string().max(64).optional(),
  zip_code: z.string().max(32).optional(),
  org: z.string().max(120).nullable(),
  mdr_no: z.string().max(32).nullable(),
  mdr_nm: z.string().max(120).nullable(),
  haafiz: z.string().max(16).nullable(),
  prime: z.string().max(16).nullable(),
  chair: z.boolean(),
  momkid: z.string().max(32).nullable(),
  moms: z.string().max(32).nullable(),
  ckng_no: z.string().max(32).nullable(),
  jaman_group: z.string().max(64).nullable(),
  lead: z.string().max(32).nullable(),
  masjid_safai: z.string().max(32).nullable(),
  moallima: z.string().max(16).nullable(),
  roti_comm: z.string().max(16).nullable(),
  riba: z.string().max(16).nullable(),
  zakeraat: z.string().max(32).nullable(),
  zakeraat_party: z.string().max(64).nullable(),
  zakeraat_id: z.string().max(32).nullable(),
  muntasebaat: z.string().max(16).nullable(),
});

export const parsedExcelMemberSchema = z.object({
  its_number: z.string().min(1).max(32),
  profilePayload: parsedProfilePayloadSchema,
  primaryEmail: z.string().email().nullable(),
  secondaryEmails: z.array(z.string().email()).max(20),
  defaultPhone: z.string().max(32).nullable(),
});

export const importRowsRequestSchema = z.object({
  action: z.literal("excel_import"),
  mode: z.enum(["preview", "apply"]),
  skippedRows: z.number().int().min(0).max(50000),
  rows: z.array(parsedExcelMemberSchema).min(1).max(10000),
});

export type ParsedExcelMember = z.infer<typeof parsedExcelMemberSchema>;

function hasAsciiSequence(bytes: Uint8Array, needle: string): boolean {
  const target = needle.toLowerCase();
  const len = target.length;
  for (let i = 0; i <= bytes.length - len; i++) {
    let match = true;
    for (let j = 0; j < len; j++) {
      const ch = String.fromCharCode(bytes[i + j]).toLowerCase();
      if (ch !== target[j]) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

/**
 * Validates extension, file size (<= 3.5 MB), magic bytes, and macro absence
 * before SheetJS touches the file.
 */
export function validateExcelFileBytes(
  fileName: string,
  bytes: Uint8Array,
  maxBytes: number = MAX_IMPORT_FILE_BYTES
): { ok: true; ext: "xlsx" | "xls" } | { ok: false; error: string } {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith(".xlsm") || lower.endsWith(".xlsb")) {
    return {
      ok: false,
      error: "Macro-enabled workbooks (.xlsm / .xlsb) are not allowed. Please save as .xlsx.",
    };
  }
  const ext = lower.endsWith(".xlsx") ? "xlsx" : lower.endsWith(".xls") ? "xls" : null;
  if (!ext) {
    return {
      ok: false,
      error: "Invalid file type. Only .xlsx and .xls Excel files are allowed.",
    };
  }

  if (bytes.byteLength === 0) {
    return { ok: false, error: "The selected file is empty." };
  }
  if (bytes.byteLength > maxBytes) {
    return {
      ok: false,
      error: `File exceeds the ${MAX_IMPORT_FILE_MB} MB limit (${(bytes.byteLength / (1024 * 1024)).toFixed(2)} MB).`,
    };
  }

  if (ext === "xlsx") {
    const isZip =
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      bytes[2] === 0x03 &&
      bytes[3] === 0x04;
    if (!isZip) {
      return {
        ok: false,
        error: "Invalid .xlsx file signature (magic bytes mismatch).",
      };
    }
    if (hasAsciiSequence(bytes, "vbaProject.bin")) {
      return {
        ok: false,
        error: "Embedded VBA macros (vbaProject.bin) detected and blocked.",
      };
    }
  } else {
    const isOle2 =
      bytes.length >= 4 &&
      bytes[0] === 0xd0 &&
      bytes[1] === 0xcf &&
      bytes[2] === 0x11 &&
      bytes[3] === 0xe0;
    if (!isOle2) {
      return {
        ok: false,
        error: "Invalid .xls file signature (magic bytes mismatch).",
      };
    }
  }

  return { ok: true, ext };
}

function cleanStr(val: unknown): string | null {
  if (val === undefined || val === null) return null;
  let s = String(val).trim();
  // Neutralize formula-injection prefixes
  while (s.startsWith("=") || s.startsWith("@")) {
    s = s.slice(1).trim();
  }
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

export function parseExcelBytes(bytes: Uint8Array): {
  parsed: ParsedExcelMember[];
  skippedRows: number;
} {
  const workbook = XLSX.read(bytes, {
    type: "array",
    cellFormula: false,
    cellHTML: false,
    cellStyles: false,
  });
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
      !Number.isNaN(yobRaw) && yobRaw >= 1900 && yobRaw <= 2100 ? Math.floor(yobRaw) : 2000;

    const streetName = cleanStr(row["Street Name"]);
    const aptUnitNo = cleanStr(row["Apt/Unit No"]);
    const cityVal = cleanStr(row["City"]);
    const stateVal = cleanStr(row["State"]);
    const zipVal = cleanStr(row["Zip Code"]);

    const profilePayload: ParsedExcelMember["profilePayload"] = {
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

export async function parseExcelFileClient(file: File): Promise<{
  parsed: ParsedExcelMember[];
  skippedRows: number;
}> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const check = validateExcelFileBytes(file.name, bytes);
  if (!check.ok) {
    throw new Error(check.error);
  }
  const result = parseExcelBytes(bytes);
  if (result.parsed.length === 0) {
    throw new Error("No valid member rows found in the Excel file.");
  }
  return result;
}
