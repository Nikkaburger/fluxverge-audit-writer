import { describe, expect, it } from "vitest";
import { detectMapping, parseCsv, validateRows } from "./parse";

describe("CSV import", () => {
  const csv = `﻿Full Name,E-mail,Website,City,Business Name,Niche
John Smith,John@Example.com,example.com,"Houston, Texas",ABC Roofing,Roofing
Sarah Jones,sarah@example2.com,https://example2.com,"Miami, Florida",,Dental
,bad-email,example3.com,,,
Dup,john@example.com,dup.com,,,
No Site,nosite@x.com,,,,
Twin,twin@other.com,https://www.example.com/,"Austin, TX",,`;

  it("parses headers and rows (BOM, quoted commas)", () => {
    const s = parseCsv(csv);
    expect(s.headers).toEqual(["Full Name", "E-mail", "Website", "City", "Business Name", "Niche"]);
    expect(s.rows[0]!.City).toBe("Houston, Texas");
    expect(s.rows).toHaveLength(6);
  });

  it("auto-detects the column mapping", () => {
    expect(detectMapping(parseCsv(csv).headers)).toMatchObject({
      contactName: "Full Name",
      email: "E-mail",
      website: "Website",
      location: "City",
      companyName: "Business Name",
      industry: "Niche",
    });
  });

  it("validates emails, URLs, duplicates and missing data", () => {
    const s = parseCsv(csv);
    const rows = validateRows(s.rows, detectMapping(s.headers), new Set(["sarah@example2.com"]));
    expect(rows[0]!.errors).toEqual([]);
    expect(rows[0]!.values.email).toBe("john@example.com");
    expect(rows[0]!.website).toBe("https://example.com/");
    expect(rows[1]!.errors).toContain("Already in your leads");
    expect(rows[2]!.errors).toContain("Invalid email");
    expect(rows[3]!.errors).toContain("Duplicate email in this file");
    expect(rows[4]!.errors).toContain("Missing website");
    expect(rows[5]!.warnings.join(" ")).toContain("Same website as row 2");
    expect(rows[2]!.warnings.join(" ")).toContain("No contact name");
  });
});

describe("Lead Finder compatibility", () => {
  it("maps the Lead Finder CSV export columns automatically", () => {
    const headers = ["Name", "Email", "Website URL", "Location", "Company Name", "Industry", "Phone", "LinkedIn URL", "Notes", "Email Source", "Google Rating"];
    expect(detectMapping(headers)).toEqual({
      contactName: "Name",
      email: "Email",
      website: "Website URL",
      location: "Location",
      companyName: "Company Name",
      industry: "Industry",
      phone: "Phone",
      linkedinUrl: "LinkedIn URL",
      notes: "Notes",
    });
  });
});
