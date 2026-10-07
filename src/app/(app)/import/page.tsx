import Link from "next/link";
import { desc } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { env } from "@/lib/env";
import { PageHeader, timeAgo } from "@/components/ui";
import { UploadForm } from "./upload-form";

export const metadata = { title: "Import" };

export default async function ImportPage() {
  const recent = await db
    .select({ id: schema.imports.id, fileName: schema.imports.fileName, status: schema.imports.status, importedCount: schema.imports.importedCount, skippedCount: schema.imports.skippedCount, createdAt: schema.imports.createdAt })
    .from(schema.imports)
    .orderBy(desc(schema.imports.createdAt))
    .limit(10);
  return (
    <>
      <PageHeader title="Upload your prospects" description="A CSV or Excel file with one business per row. You'll map the columns next." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="card p-5 md:p-6">
          <UploadForm maxMb={env().MAX_UPLOAD_MB} />
        </div>
        <aside className="space-y-3 text-sm text-ink-600">
          <div className="card p-4">
            <h2 className="font-semibold text-ink-900">Columns</h2>
            <p className="mt-1">
              Needed: <strong>Email</strong> and <strong>Website URL</strong>. Recommended: <strong>Name</strong> and <strong>Location</strong>.
            </p>
            <p className="mt-1">Optional: Company Name, Industry, Phone, LinkedIn URL, Notes.</p>
            <p className="mt-2">CSV exports from the Fluxverge Lead Finder import as-is.</p>
            {env().ENABLE_DEMO_SITES ? (
              <p className="mt-2">
                <a href="/sample-leads.csv" className="font-medium text-brand-600 hover:underline" download>
                  Download a sample file
                </a>{" "}
                (points at built-in demo websites).
              </p>
            ) : null}
          </div>
          {recent.length ? (
            <div className="card p-4">
              <h2 className="font-semibold text-ink-900">Recent imports</h2>
              <ul className="mt-2 space-y-2">
                {recent.map((r) => (
                  <li key={r.id} className="flex justify-between gap-2">
                    <Link href={r.status === "PENDING" ? `/import/${r.id}` : `/leads?import=${r.id}`} className="truncate text-ink-800 hover:underline">
                      {r.fileName}
                    </Link>
                    <span className="shrink-0 text-xs text-ink-500">
                      {r.status === "PENDING" ? "not finished" : `${r.importedCount} leads`} · {timeAgo(r.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </aside>
      </div>
    </>
  );
}
