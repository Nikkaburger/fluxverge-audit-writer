import Link from "next/link";
import { LEAD_STATUSES, SERVICES } from "@/db/schema";
import { listLeads, parseLeadFilters } from "@/lib/leads-query";
import { SERVICE_LABEL } from "@/lib/services";
import { PageHeader } from "@/components/ui";
import { AutoRefresh } from "@/components/auto-refresh";
import { LeadTable } from "./lead-table";

export const metadata = { title: "Leads" };

const STATUS_LABEL: Record<string, string> = {
  IMPORTED: "Imported",
  PENDING_AUDIT: "Queued for audit",
  AUDITING: "Auditing",
  AUDITED: "Audited",
  EMAIL_GENERATED: "Email ready",
  AWAITING_APPROVAL: "Needs review",
  APPROVED: "Approved",
  EXPORTED: "Exported",
  REJECTED: "Rejected",
  SKIPPED: "Skipped",
  FAILED: "Failed",
};

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const filters = parseLeadFilters(sp);
  const rows = await listLeads(filters);
  const running = rows.some((r) => r.status === "AUDITING" || r.status === "PENDING_AUDIT");

  return (
    <>
      <AutoRefresh active={running} intervalMs={4000} />
      <PageHeader
        title="Leads"
        description={`${rows.length}${rows.length === 500 ? "+" : ""} lead${rows.length === 1 ? "" : "s"}${filters.importId ? " from this import" : ""}. Hot leads first.`}
        actions={
          <Link href="/import" className="btn-primary">
            Import leads
          </Link>
        }
      />

      <form className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        {filters.importId ? <input type="hidden" name="import" value={filters.importId} /> : null}
        <input name="q" defaultValue={filters.q} placeholder="Search name, company, email…" className="input lg:col-span-2" aria-label="Search" />
        <select name="status" defaultValue={filters.status ?? ""} className="input" aria-label="Status">
          <option value="">Any status</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s] ?? s}
            </option>
          ))}
        </select>
        <select name="service" defaultValue={filters.service ?? ""} className="input" aria-label="Recommended service">
          <option value="">Any service</option>
          {SERVICES.map((s) => (
            <option key={s} value={s}>
              {SERVICE_LABEL[s]}
            </option>
          ))}
        </select>
        <select name="priority" defaultValue={filters.priority ?? ""} className="input" aria-label="Priority">
          <option value="">Any priority</option>
          <option value="HOT">Hot</option>
          <option value="WARM">Warm</option>
          <option value="LOW">Low</option>
        </select>
        <div className="flex gap-2">
          <input name="minScore" type="number" min={0} max={100} defaultValue={filters.minScore} placeholder="Min score" className="input" aria-label="Minimum opportunity score" />
          <button className="btn-secondary">Filter</button>
        </div>
        <input name="location" defaultValue={filters.location} placeholder="Location contains…" className="input lg:col-span-2" aria-label="Location" />
        <input name="industry" defaultValue={filters.industry} placeholder="Industry contains…" className="input lg:col-span-2" aria-label="Industry" />
        <div className="flex items-center lg:col-span-2">
          {Object.values(filters).some(Boolean) ? (
            <Link href="/leads" className="text-sm text-ink-500 hover:text-ink-900">
              Clear filters
            </Link>
          ) : null}
        </div>
      </form>

      <LeadTable rows={rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))} />
    </>
  );
}
