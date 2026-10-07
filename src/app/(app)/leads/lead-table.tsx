"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import type { Service } from "@/lib/constants";
import { LeadStatusBadge, PriorityBadge, ScorePill, ServiceBadge } from "@/components/badges";
import { deleteLeadsAction, generateEmailsAction, startAuditsAction } from "../actions";

export interface LeadRowView {
  id: string;
  contactName: string | null;
  companyName: string | null;
  email: string;
  website: string | null;
  domain: string | null;
  location: string | null;
  industry: string | null;
  status: string;
  priority: string | null;
  priorityReason: string | null;
  serviceOverride: Service | null;
  issues: string[];
  auditStatus: string | null;
  overallScore: number | null;
  primaryService: Service | null;
  personalization: number | null;
  accuracy: number | null;
  emailStatus: string | null;
  createdAt: string;
}

export function LeadTable({ rows }: { rows: LeadRowView[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const allSelected = rows.length > 0 && selected.size === rows.length;
  const ids = useMemo(() => [...selected], [selected]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const run = (fn: () => Promise<string>) =>
    start(async () => {
      try {
        setMessage(await fn());
        setSelected(new Set());
      } catch (e) {
        setMessage(e instanceof Error ? e.message : "Something went wrong");
      }
    });

  return (
    <>
      <div className="sticky top-0 z-10 mb-3 flex min-h-10 flex-wrap items-center gap-2">
        {selected.size ? (
          <>
            <span className="text-sm font-medium text-ink-900">{selected.size} selected</span>
            <button disabled={pending} className="btn-primary py-1.5" onClick={() => run(async () => `Queued ${(await startAuditsAction(ids, { generateEmail: true })).queued} audits (emails will follow).`)}>
              Audit + write emails
            </button>
            <button disabled={pending} className="btn-secondary py-1.5" onClick={() => run(async () => `Queued ${(await startAuditsAction(ids)).queued} audits.`)}>
              Audit only
            </button>
            <button disabled={pending} className="btn-secondary py-1.5" onClick={() => run(async () => `Queued ${(await startAuditsAction(ids, { force: true })).queued} fresh audits (cache ignored).`)}>
              Re-audit
            </button>
            <button
              disabled={pending}
              className="btn-secondary py-1.5"
              onClick={() =>
                run(async () => {
                  const r = await generateEmailsAction(ids);
                  return `Writing ${r.queued} emails.${r.skipped ? ` ${r.skipped} skipped (not audited yet).` : ""}`;
                })
              }
            >
              Write emails
            </button>
            <button
              disabled={pending}
              className="btn-ghost py-1.5 text-rose-700 hover:bg-rose-50"
              onClick={() => {
                if (window.confirm(`Delete ${selected.size} lead(s)? This can't be undone.`)) run(async () => (await deleteLeadsAction(ids), "Deleted."));
              }}
            >
              Delete
            </button>
          </>
        ) : (
          <span className="text-sm text-ink-500">Select leads to audit, write emails or delete them.</span>
        )}
        {message ? <span className="ml-auto text-sm text-ink-600" role="status">{message}</span> : null}
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[1040px] text-sm">
          <thead>
            <tr className="border-b border-ink-200 text-left text-xs font-medium text-ink-500">
              <th className="w-10 px-3 py-2.5">
                <input type="checkbox" aria-label="Select all" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))} className="h-4 w-4 accent-ink-900" />
              </th>
              <th className="px-3 py-2.5">Priority</th>
              <th className="px-3 py-2.5">Lead</th>
              <th className="px-3 py-2.5">Location</th>
              <th className="px-3 py-2.5">Website</th>
              <th className="px-3 py-2.5 text-center" title="Overall opportunity score (higher = bigger opportunity)">
                Opportunity
              </th>
              <th className="px-3 py-2.5">Recommended</th>
              <th className="px-3 py-2.5 text-center" title="Personalization score of the latest email">
                Personal.
              </th>
              <th className="px-3 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-12 text-center text-ink-500">
                  No leads match. <Link href="/import" className="text-brand-600 hover:underline">Import some</Link>.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className={selected.has(r.id) ? "bg-brand-50/50" : "hover:bg-ink-50/60"}>
                  <td className="px-3 py-2.5">
                    <input type="checkbox" aria-label={`Select ${r.companyName ?? r.email}`} checked={selected.has(r.id)} onChange={() => toggle(r.id)} className="h-4 w-4 accent-ink-900" />
                  </td>
                  <td className="px-3 py-2.5">
                    <PriorityBadge priority={r.priority} reason={r.priorityReason} />
                  </td>
                  <td className="max-w-[260px] px-3 py-2.5">
                    <Link href={`/leads/${r.id}`} className="block truncate font-medium text-ink-900 hover:underline">
                      {r.companyName ?? r.domain ?? r.email}
                    </Link>
                    <div className="truncate text-xs text-ink-500">
                      {r.contactName ?? "No name"} · {r.email}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-ink-700">{r.location ?? "—"}</td>
                  <td className="max-w-[170px] px-3 py-2.5">
                    {r.website ? (
                      <a href={r.website} target="_blank" rel="noopener noreferrer nofollow" className="block truncate text-brand-600 hover:underline">
                        {r.domain}
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    {r.auditStatus === "LIMITED" ? <span className="text-xs text-amber-700">Limited</span> : <ScorePill value={r.overallScore} />}
                  </td>
                  <td className="px-3 py-2.5">
                    <ServiceBadge service={r.serviceOverride ?? r.primaryService} />
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <ScorePill value={r.personalization} invert />
                  </td>
                  <td className="px-3 py-2.5">
                    <LeadStatusBadge status={r.status} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
