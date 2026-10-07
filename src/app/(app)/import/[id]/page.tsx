import { eq, inArray } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { db, schema } from "@/lib/db";
import { LEAD_FIELDS, validateRows, type Mapping } from "@/lib/import/parse";
import { Badge, PageHeader } from "@/components/ui";
import { confirmImportAction, updateMappingAction } from "../actions";

export const metadata = { title: "Map columns" };

export default async function MapImport({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const imp = await db.query.imports.findFirst({ where: eq(schema.imports.id, id) });
  if (!imp) notFound();
  if (imp.status !== "PENDING") redirect(`/leads?import=${id}`);

  const mapping = (imp.mapping ?? {}) as Mapping;
  const emailCol = mapping.email;
  const emails = emailCol ? imp.rows.map((r) => (r[emailCol] ?? "").trim().toLowerCase()).filter(Boolean) : [];
  const existing = emails.length ? await db.select({ email: schema.leads.email }).from(schema.leads).where(inArray(schema.leads.email, emails)) : [];
  const preview = validateRows(imp.rows, mapping, new Set(existing.map((e) => e.email)));
  const ok = preview.filter((p) => !p.errors.length).length;
  const warn = preview.filter((p) => !p.errors.length && p.warnings.length).length;
  const bad = preview.length - ok;
  const canImport = Boolean(mapping.email && mapping.website) && ok > 0;

  return (
    <>
      <PageHeader title="Map columns" description={`${imp.fileName} · ${imp.rows.length} rows`} />

      {error === "mapping" || !mapping.email || !mapping.website ? (
        <p role="alert" className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Choose which columns hold the <strong>Email</strong> and <strong>Website URL</strong> to continue.
        </p>
      ) : null}

      <form action={updateMappingAction.bind(null, id)} className="card mb-6 p-5">
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          {LEAD_FIELDS.map((f) => (
            <label key={f.key} className="block">
              <span className="label">
                {f.label}
                {f.required ? <span className="text-rose-600"> *</span> : f.recommended ? <span className="font-normal text-ink-400"> (recommended)</span> : null}
              </span>
              <select name={f.key} defaultValue={mapping[f.key] ?? ""} className="input">
                <option value="">— Not in file —</option>
                {imp.headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <button className="btn-secondary mt-4">Update preview</button>
      </form>

      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <Badge tone="green">{ok} ready</Badge>
        {warn ? <Badge tone="amber">{warn} with warnings</Badge> : null}
        {bad ? <Badge tone="red">{bad} will be skipped</Badge> : null}
      </div>

      <div className="card mb-6 max-h-[480px] overflow-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="sticky top-0 bg-white">
            <tr className="border-b border-ink-200 text-left text-xs font-medium text-ink-500">
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Email</th>
              <th className="px-3 py-2">Website</th>
              <th className="px-3 py-2">Location</th>
              <th className="px-3 py-2">Company</th>
              <th className="px-3 py-2">Check</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {preview.slice(0, 300).map((p) => (
              <tr key={p.index} className={p.errors.length ? "bg-rose-50/50 text-ink-500" : ""}>
                <td className="tabular px-3 py-1.5 text-ink-400">{p.index + 2}</td>
                <td className="px-3 py-1.5">{p.values.contactName || <span className="text-ink-300">—</span>}</td>
                <td className="px-3 py-1.5 font-mono text-[12px]">{p.values.email}</td>
                <td className="max-w-[200px] truncate px-3 py-1.5">{p.domain ?? p.values.website}</td>
                <td className="px-3 py-1.5">{p.values.location || <span className="text-ink-300">—</span>}</td>
                <td className="px-3 py-1.5">{p.values.companyName || <span className="text-ink-300">—</span>}</td>
                <td className="px-3 py-1.5 text-xs">
                  {p.errors.map((e) => (
                    <div key={e} className="text-rose-700">
                      ✕ {e}
                    </div>
                  ))}
                  {p.warnings.map((w) => (
                    <div key={w} className="text-amber-700">
                      ! {w}
                    </div>
                  ))}
                  {!p.errors.length && !p.warnings.length ? <span className="text-emerald-700">✓</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {preview.length > 300 ? <p className="px-3 py-2 text-xs text-ink-500">Showing the first 300 rows.</p> : null}
      </div>

      <form action={confirmImportAction.bind(null, id)} className="card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="space-y-2 text-sm text-ink-700">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="startAudit" defaultChecked className="h-4 w-4 accent-ink-900" /> Start website audits right away
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="generateEmail" defaultChecked className="h-4 w-4 accent-ink-900" /> Write emails when each audit finishes
          </label>
        </div>
        <button className="btn-primary" disabled={!canImport}>
          Import {ok} lead{ok === 1 ? "" : "s"}
        </button>
      </form>
    </>
  );
}
