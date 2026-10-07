import type { Service } from "@/lib/constants";
import { SERVICE_SHORT } from "@/lib/services";
import { Badge, cx, type Tone } from "./ui";

const LEAD_STATUS: Record<string, [string, Tone]> = {
  IMPORTED: ["Imported", "neutral"],
  PENDING_AUDIT: ["Queued", "neutral"],
  AUDITING: ["Auditing", "blue"],
  AUDITED: ["Audited", "blue"],
  EMAIL_GENERATED: ["Email ready", "blue"],
  AWAITING_APPROVAL: ["Needs review", "amber"],
  APPROVED: ["Approved", "green"],
  EXPORTED: ["Exported", "green"],
  REJECTED: ["Rejected", "red"],
  SKIPPED: ["Skipped", "neutral"],
  FAILED: ["Failed", "red"],
};
export function LeadStatusBadge({ status }: { status: string }) {
  const [label, tone] = LEAD_STATUS[status] ?? [status, "neutral"];
  return <Badge tone={tone}>{label}</Badge>;
}

export function PriorityBadge({ priority, reason }: { priority: string | null; reason?: string | null }) {
  if (!priority) return <span className="text-ink-300">—</span>;
  const map: Record<string, [string, Tone]> = { HOT: ["Hot", "red"], WARM: ["Warm", "amber"], LOW: ["Low", "neutral"] };
  const [label, tone] = map[priority] ?? [priority, "neutral"];
  return (
    <Badge tone={tone} title={reason ?? undefined}>
      <span aria-hidden className={cx("mr-1 inline-block h-1.5 w-1.5 rounded-full", priority === "HOT" ? "bg-rose-500" : priority === "WARM" ? "bg-amber-500" : "bg-ink-400")} />
      {label}
    </Badge>
  );
}

export function ServiceBadge({ service, muted }: { service: Service | null | undefined; muted?: boolean }) {
  if (!service) return <span className="text-ink-300">—</span>;
  return <Badge tone={muted ? "neutral" : "blue"}>{SERVICE_SHORT[service]}</Badge>;
}

export function SeverityBadge({ severity }: { severity: string }) {
  const map: Record<string, [string, Tone]> = { CRITICAL: ["Critical", "red"], HIGH: ["High", "amber"], MEDIUM: ["Medium", "blue"], MINOR: ["Minor", "neutral"] };
  const [label, tone] = map[severity] ?? [severity, "neutral"];
  return <Badge tone={tone}>{label}</Badge>;
}

export function SpamBadge({ risk }: { risk: string | null }) {
  if (!risk) return null;
  const tone: Tone = risk === "LOW" ? "green" : risk === "MEDIUM" ? "amber" : "red";
  return <Badge tone={tone}>Spam risk: {risk.toLowerCase()}</Badge>;
}

/** 0-100 score with a bar. `invert` = higher is better (quality scores). */
export function ScoreBar({ label, value, invert, hint }: { label: string; value: number | null | undefined; invert?: boolean; hint?: string }) {
  const v = value ?? 0;
  const good = invert ? v >= 80 : v < 35;
  const mid = invert ? v >= 60 : v < 65;
  const color = value == null ? "bg-ink-200" : good ? (invert ? "bg-emerald-500" : "bg-ink-300") : mid ? "bg-amber-400" : invert ? "bg-rose-500" : "bg-brand-500";
  return (
    <div title={hint}>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-ink-600">{label}</span>
        <span className="tabular font-medium text-ink-900">{value == null ? "—" : v}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-ink-100">
        <div className={cx("h-full rounded-full", color)} style={{ width: `${value == null ? 0 : Math.max(3, v)}%` }} />
      </div>
    </div>
  );
}

export function ScorePill({ value, invert }: { value: number | null | undefined; invert?: boolean }) {
  if (value == null) return <span className="text-ink-300">—</span>;
  const tone = invert
    ? value >= 80
      ? "text-emerald-700 bg-emerald-50"
      : value >= 60
        ? "text-amber-800 bg-amber-50"
        : "text-rose-700 bg-rose-50"
    : value >= 65
      ? "text-brand-700 bg-brand-50"
      : value >= 35
        ? "text-amber-800 bg-amber-50"
        : "text-ink-600 bg-ink-100";
  return <span className={cx("tabular inline-block min-w-8 rounded-md px-1.5 py-0.5 text-center text-xs font-semibold", tone)}>{value}</span>;
}
