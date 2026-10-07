import type { ReactNode } from "react";

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

const TONES = {
  neutral: "bg-ink-100 text-ink-700 ring-ink-200",
  blue: "bg-brand-50 text-brand-700 ring-brand-100",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-rose-50 text-rose-700 ring-rose-200",
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ tone = "neutral", children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={cx("inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset", TONES[tone])}>
      {children}
    </span>
  );
}

const SEARCH_STATUS: Record<string, [string, Tone]> = {
  QUEUED: ["Queued", "neutral"],
  SEARCHING: ["Searching Google", "blue"],
  ENRICHING: ["Finding emails", "blue"],
  COMPLETED: ["Completed", "green"],
  FAILED: ["Failed", "red"],
};
export function SearchStatusBadge({ status }: { status: string }) {
  const [label, tone] = SEARCH_STATUS[status] ?? [status, "neutral"];
  return <Badge tone={tone}>{label}</Badge>;
}

const ENRICH_STATUS: Record<string, [string, Tone]> = {
  PENDING: ["Waiting", "neutral"],
  CRAWLING: ["Checking site", "blue"],
  DONE: ["Checked", "green"],
  NO_WEBSITE: ["No website", "amber"],
  LIMITED: ["Limited", "amber"],
  FAILED: ["Failed", "red"],
};
export function EnrichBadge({ status, note }: { status: string; note?: string | null }) {
  const [label, tone] = ENRICH_STATUS[status] ?? [status, "neutral"];
  return (
    <Badge tone={tone} title={note ?? undefined}>
      {label}
    </Badge>
  );
}

const VERIFY: Record<string, [string, Tone]> = {
  VALID: ["Verified", "green"],
  INVALID: ["Invalid", "red"],
  CATCHALL: ["Catch-all", "amber"],
  DISPOSABLE: ["Disposable", "red"],
  UNKNOWN: ["Unknown", "amber"],
};
export function VerifyBadge({ status }: { status: string | null }) {
  if (!status || status === "UNVERIFIED") return null;
  const [label, tone] = VERIFY[status] ?? [status, "neutral"];
  return <Badge tone={tone}>{label}</Badge>;
}

export function Progress({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-ink-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-brand-500 transition-[width] duration-500" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-medium text-ink-500">{label}</div>
      <div className="tabular mt-1 text-2xl font-semibold tracking-tight text-ink-900">{value}</div>
      {sub ? <div className="mt-0.5 text-xs text-ink-500">{sub}</div> : null}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink-900">{title}</h1>
        {description ? <p className="mt-1 text-sm text-ink-500">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export const usd = (n: number) => (n < 0.01 && n > 0 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
export const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");

export function timeAgo(d: Date | null | undefined): string {
  if (!d) return "—";
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
