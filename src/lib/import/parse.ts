import ExcelJS from "exceljs";
import Papa from "papaparse";
import { domainOf, normalizeWebsite } from "@/lib/url";

export const LEAD_FIELDS = [
  { key: "contactName", label: "Name", required: false, recommended: true },
  { key: "email", label: "Email", required: true, recommended: true },
  { key: "website", label: "Website URL", required: true, recommended: true },
  { key: "location", label: "Location", required: false, recommended: true },
  { key: "companyName", label: "Company Name", required: false, recommended: false },
  { key: "industry", label: "Industry", required: false, recommended: false },
  { key: "phone", label: "Phone", required: false, recommended: false },
  { key: "linkedinUrl", label: "LinkedIn URL", required: false, recommended: false },
  { key: "notes", label: "Notes", required: false, recommended: false },
] as const;
export type LeadField = (typeof LEAD_FIELDS)[number]["key"];
export type Mapping = Partial<Record<LeadField, string | null>>;

export interface ParsedSheet {
  headers: string[];
  rows: Record<string, string>[];
}

export class ImportError extends Error {}

/** Read a CSV or XLSX upload into header + string rows. */
export async function parseUpload(fileName: string, buf: Buffer, maxRows: number): Promise<ParsedSheet> {
  const lower = fileName.toLowerCase();
  let sheet: ParsedSheet;
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) sheet = parseCsv(buf.toString("utf8"));
  else if (lower.endsWith(".xlsx")) sheet = await parseXlsx(buf);
  else throw new ImportError("Upload a .csv or .xlsx file.");

  sheet.rows = sheet.rows.filter((r) => Object.values(r).some((v) => v.trim() !== ""));
  if (!sheet.headers.length) throw new ImportError("The file has no header row.");
  if (!sheet.rows.length) throw new ImportError("The file has no data rows.");
  if (sheet.rows.length > maxRows) throw new ImportError(`The file has ${sheet.rows.length} rows. The limit is ${maxRows} per import.`);
  return sheet;
}

export function parseCsv(text: string): ParsedSheet {
  const res = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  const headers = (res.meta.fields ?? []).filter((h) => h !== "");
  const rows = res.data.map((r) => Object.fromEntries(headers.map((h) => [h, String(r[h] ?? "").trim()])));
  return { headers, rows };
}

async function parseXlsx(buf: Buffer): Promise<ParsedSheet> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    throw new ImportError("This .xlsx file could not be read. Try saving it again, or export it as CSV.");
  }
  const ws = wb.worksheets[0];
  if (!ws) throw new ImportError("The workbook has no sheets.");
  const cellText = (v: ExcelJS.CellValue): string => {
    if (v === null || v === undefined) return "";
    if (typeof v === "object") {
      if ("text" in v && typeof v.text === "string") return v.text; // hyperlink
      if ("hyperlink" in v && typeof v.hyperlink === "string") return v.hyperlink;
      if ("richText" in v) return v.richText.map((t) => t.text).join("");
      if ("result" in v) return String(v.result ?? "");
      if (v instanceof Date) return v.toISOString().slice(0, 10);
    }
    return String(v);
  };
  const headerRow = ws.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: true }, (c, col) => (headers[col - 1] = cellText(c.value).trim()));
  const rows: Record<string, string>[] = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const rec: Record<string, string> = {};
    headers.forEach((h, i) => h && (rec[h] = cellText(row.getCell(i + 1).value).trim()));
    rows.push(rec);
  });
  return { headers: headers.filter(Boolean), rows };
}

const SYNONYMS: Record<LeadField, RegExp> = {
  contactName: /^(name|full ?name|contact( ?name)?|first ?name|owner|person)$/i,
  email: /^(e-?mail( ?address)?|contact ?email|email ?1)$/i,
  website: /^(website( ?url)?|url|site|web ?site|domain|homepage|web)$/i,
  location: /^(location|city|address|city,? ?state|area|region|town)$/i,
  companyName: /^(company( ?name)?|business( ?name)?|organi[sz]ation|account( ?name)?)$/i,
  industry: /^(industry|niche|category|vertical|sector|business ?type)$/i,
  phone: /^(phone( ?number)?|tel(ephone)?|mobile)$/i,
  linkedinUrl: /^(linked ?in( ?url)?|linkedin ?profile)$/i,
  notes: /^(notes?|comments?|remarks?)$/i,
};

/** Guess which spreadsheet column feeds each field. */
export function detectMapping(headers: string[]): Mapping {
  const used = new Set<string>();
  const mapping: Mapping = {};
  for (const f of LEAD_FIELDS) {
    const hit = headers.find((h) => !used.has(h) && SYNONYMS[f.key].test(h.trim()));
    mapping[f.key] = hit ?? null;
    if (hit) used.add(hit);
  }
  return mapping;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,24}$/i;

export interface PreviewRow {
  index: number;
  values: Record<LeadField, string>;
  website: string | null;
  domain: string | null;
  errors: string[]; // row will be skipped
  warnings: string[]; // row imported, flagged
}

/** Normalise and validate every row. `existingEmails` = emails already in the database. */
export function validateRows(rows: Record<string, string>[], mapping: Mapping, existingEmails: Set<string>): PreviewRow[] {
  const seenEmails = new Set<string>();
  const seenDomains = new Map<string, number>();
  const out: PreviewRow[] = [];
  rows.forEach((raw, index) => {
    const values = Object.fromEntries(
      LEAD_FIELDS.map((f) => {
        const col = mapping[f.key];
        return [f.key, col ? (raw[col] ?? "").trim() : ""];
      }),
    ) as Record<LeadField, string>;
    values.email = values.email.toLowerCase().replace(/^mailto:/, "");
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!values.email) errors.push("Missing email");
    else if (!EMAIL_RE.test(values.email)) errors.push("Invalid email");
    else if (existingEmails.has(values.email)) errors.push("Already in your leads");
    else if (seenEmails.has(values.email)) errors.push("Duplicate email in this file");

    const website = normalizeWebsite(values.website);
    const domain = domainOf(website);
    if (!values.website) errors.push("Missing website");
    else if (!website) errors.push("Invalid website URL");

    if (!values.contactName) warnings.push("No contact name — email will use a neutral greeting");
    if (!values.location) warnings.push("No location");
    if (domain && website) {
      const path = new URL(website).pathname.replace(/\/+$/, "");
      const siteKey = `${domain}${path}`;
      const prev = seenDomains.get(siteKey);
      if (prev !== undefined) warnings.push(`Same website as row ${prev + 2}`);
      else seenDomains.set(siteKey, index);
      const emailDomain = values.email.split("@")[1];
      if (emailDomain && !emailDomain.endsWith(domain) && !domain.endsWith(emailDomain) && !/gmail|yahoo|hotmail|outlook|icloud|aol/.test(emailDomain)) {
        warnings.push("Email domain differs from website");
      }
    }
    if (!errors.length) seenEmails.add(values.email);
    out.push({ index, values, website, domain, errors, warnings });
  });
  return out;
}
