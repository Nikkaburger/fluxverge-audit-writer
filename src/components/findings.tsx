import type { AuditFinding, Category } from "@/db/schema";
import { CATEGORIES } from "@/db/schema";
import { CATEGORY_LABEL } from "@/lib/services";
import { Badge } from "./ui";
import { SeverityBadge } from "./badges";

/** One audit finding with its evidence — the "why" behind every recommendation. */
export function FindingCard({ f, compact }: { f: AuditFinding; compact?: boolean }) {
  return (
    <div className="rounded-lg border border-ink-200 bg-white p-3.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <SeverityBadge severity={f.severity} />
        <Badge tone={f.kind === "OBSERVED" ? "neutral" : "blue"}>{f.kind === "OBSERVED" ? "Observed" : "Opportunity"}</Badge>
        {f.source === "ai" ? <Badge tone="neutral">{f.verified ? "AI · quote verified" : "AI suggestion"}</Badge> : f.source === "pagespeed" ? <Badge tone="neutral">Measured</Badge> : null}
      </div>
      <h4 className="mt-1.5 text-sm font-semibold text-ink-900">{f.title}</h4>
      {f.ownerImpact ? <p className="mt-1 text-sm text-ink-700">{f.ownerImpact}</p> : null}
      <div className="mt-2 rounded-md bg-ink-50 px-3 py-2 text-[13px] text-ink-700">
        <span className="font-medium text-ink-900">Evidence: </span>
        {f.evidence}
        {f.evidenceLocation || f.evidenceUrl ? (
          <div className="mt-1 text-xs text-ink-500">
            {f.evidenceLocation}
            {f.evidenceUrl ? (
              <>
                {f.evidenceLocation ? " · " : ""}
                <a href={f.evidenceUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-600 hover:underline">
                  {safePath(f.evidenceUrl)}
                </a>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
      {!compact && f.recommendation ? (
        <p className="mt-2 text-[13px] text-ink-700">
          <span className="font-medium text-ink-900">Recommended: </span>
          {f.recommendation}
        </p>
      ) : null}
    </div>
  );
}

function safePath(u: string) {
  try {
    const x = new URL(u);
    return x.pathname === "/" ? x.host : x.pathname;
  } catch {
    return u;
  }
}

export function FindingsByCategory({ findings }: { findings: AuditFinding[] }) {
  const groups = CATEGORIES.map((c) => [c, findings.filter((f) => f.category === c)] as [Category, AuditFinding[]]).filter(([, fs]) => fs.length);
  if (!groups.length) return <p className="text-sm text-ink-500">No issues found.</p>;
  return (
    <div className="space-y-6">
      {groups.map(([cat, fs]) => (
        <section key={cat}>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-ink-500 uppercase">
            {CATEGORY_LABEL[cat]} <span className="font-normal text-ink-400">({fs.length})</span>
          </h3>
          <div className="grid gap-2 lg:grid-cols-2">
            {fs.map((f) => (
              <FindingCard key={f.id} f={f} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
