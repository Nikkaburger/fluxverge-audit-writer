"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { SERVICES, type Service } from "@/lib/constants";
import { SERVICE_LABEL } from "@/lib/services";
import { ScorePill, SpamBadge } from "@/components/badges";
import { cx } from "@/components/ui";
import {
  addNoteAction,
  approveEmailAction,
  changeServiceAction,
  regenerateEmailAction,
  rejectEmailAction,
  saveEmailEditAction,
  selectVariantAction,
  skipEmailAction,
} from "../actions";

interface EmailView {
  id: string;
  leadId: string;
  status: string;
  subject: string;
  body: string;
  selectedVariant: string | null;
  editedByUser: boolean;
  personalizationScore: number | null;
  accuracyScore: number | null;
  spamRisk: string | null;
  issues: string[];
  note: string | null;
  service: Service | null;
}
interface VariantView {
  label: string;
  style: string;
  subject: string;
  personalizationScore: number | null;
  accuracyScore: number | null;
  spamRisk: string | null;
}

export function ReviewEditor({
  email,
  variants,
  finalPreviewSuffix,
  threshold,
  nextId,
}: {
  email: EmailView;
  variants: VariantView[];
  finalPreviewSuffix: string;
  threshold: number;
  nextId: string | null;
}) {
  const router = useRouter();
  const [subject, setSubject] = useState(email.subject);
  const [body, setBody] = useState(email.body);
  const [quality, setQuality] = useState({ p: email.personalizationScore, a: email.accuracyScore, spam: email.spamRisk, issues: email.issues });
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [panel, setPanel] = useState<null | "regenerate" | "reject" | "note" | "service">(null);
  const [text, setText] = useState("");
  const [override, setOverride] = useState(false);
  const dirty = subject !== email.subject || body !== email.body;
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  const locked = email.status !== "AWAITING_APPROVAL";
  const belowThreshold = (quality.a ?? 0) < threshold;

  const go = (fn: () => Promise<void>) =>
    start(async () => {
      setMsg(null);
      try {
        await fn();
      } catch (e) {
        setMsg({ tone: "err", text: e instanceof Error ? e.message : "Something went wrong" });
      }
    });
  const afterDone = (text: string) => {
    setMsg({ tone: "ok", text });
    router.push(nextId ? `/review?email=${nextId}` : "/review");
  };

  const save = async () => {
    const q = await saveEmailEditAction(email.id, { subject, body });
    setQuality({ p: q.personalizationScore, a: q.accuracyScore, spam: q.spamRisk, issues: q.issues });
    setMsg({ tone: "ok", text: "Saved and re-checked." });
    router.refresh();
  };

  return (
    <div className="min-w-0 space-y-4">
      {/* Variant tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Email versions">
        {variants.map((v) => {
          const active = email.selectedVariant === v.label && !email.editedByUser;
          return (
            <button
              key={v.label}
              role="tab"
              aria-selected={active}
              disabled={pending || locked}
              onClick={() => go(async () => (await selectVariantAction(email.id, v.label), router.refresh()))}
              className={cx(
                "min-w-[150px] flex-1 rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                active ? "border-ink-900 bg-white shadow-sm" : "border-ink-200 bg-white/60 hover:border-ink-300",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-ink-900">
                  {v.label} <span className="font-normal text-ink-500 capitalize">· {v.style}</span>
                </span>
                <span className="flex gap-1">
                  <ScorePill value={v.personalizationScore} invert />
                  <ScorePill value={v.accuracyScore} invert />
                </span>
              </div>
              <div className="mt-0.5 truncate text-xs text-ink-500">{v.subject}</div>
            </button>
          );
        })}
      </div>

      <section className="card p-4">
        <label className="label" htmlFor="subject">
          Subject
        </label>
        <input id="subject" className="input" value={subject} disabled={locked} onChange={(e) => setSubject(e.target.value)} maxLength={150} />
        <label className="label mt-4" htmlFor="body">
          Email <span className="font-normal text-ink-400">({words} words)</span>
        </label>
        <textarea id="body" className="input min-h-[260px] font-[inherit] leading-relaxed" value={body} disabled={locked} onChange={(e) => setBody(e.target.value)} />
        <div className="mt-2 rounded-md border border-dashed border-ink-200 px-3 py-2 text-xs whitespace-pre-wrap text-ink-500">
          <span className="font-medium text-ink-600">Added automatically:</span>
          {"\n"}
          {finalPreviewSuffix}
        </div>
      </section>

      <section className="card p-4">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-ink-600">Personalization</span> <ScorePill value={quality.p} invert />
          <span className="text-ink-600">Accuracy</span> <ScorePill value={quality.a} invert />
          <SpamBadge risk={quality.spam} />
          {dirty ? <span className="text-xs text-amber-700">Unsaved edits: save to re-check</span> : null}
        </div>
        {quality.issues.length ? (
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-ink-700">
            {quality.issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-emerald-700">No issues found by the quality check.</p>
        )}
      </section>

      {msg ? (
        <p role={msg.tone === "err" ? "alert" : "status"} className={cx("rounded-lg px-3 py-2 text-sm", msg.tone === "err" ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-800")}>
          {msg.text}
        </p>
      ) : null}

      {locked ? (
        <p className="text-sm text-ink-500">This email is {email.status.toLowerCase().replace("_", " ")}.</p>
      ) : (
        <>
          {belowThreshold && !dirty ? (
            <label className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} className="mt-0.5 h-4 w-4 accent-ink-900" />
              Accuracy is below your threshold ({threshold}). I&apos;ve checked every fact in this email against the evidence.
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {dirty ? (
              <button className="btn-primary" disabled={pending} onClick={() => go(save)}>
                {pending ? "Checking…" : "Save & re-check"}
              </button>
            ) : (
              <button
                className="btn-primary bg-emerald-700 hover:bg-emerald-800"
                disabled={pending || (belowThreshold && !override)}
                onClick={() =>
                  go(async () => {
                    const r = await approveEmailAction(email.id, { override });
                    if (!r.ok) setMsg({ tone: "err", text: r.error });
                    else afterDone("Approved.");
                  })
                }
              >
                Approve
              </button>
            )}
            <button className="btn-secondary" disabled={pending} onClick={() => setPanel(panel === "regenerate" ? null : "regenerate")}>
              Regenerate
            </button>
            <button className="btn-secondary" disabled={pending} onClick={() => setPanel(panel === "service" ? null : "service")}>
              Change service
            </button>
            <button className="btn-secondary" disabled={pending} onClick={() => (setText(email.note ?? ""), setPanel(panel === "note" ? null : "note"))}>
              Note
            </button>
            <button className="btn-ghost" disabled={pending} onClick={() => go(async () => (await skipEmailAction(email.id), afterDone("Skipped.")))}>
              Skip
            </button>
            <button className="btn-ghost text-rose-700 hover:bg-rose-50" disabled={pending} onClick={() => setPanel(panel === "reject" ? null : "reject")}>
              Reject
            </button>
          </div>

          {panel === "regenerate" || panel === "reject" || panel === "note" ? (
            <div className="card space-y-2 p-4">
              <label className="label" htmlFor="panel-text">
                {panel === "regenerate" ? "What should change? (optional)" : panel === "reject" ? "Why reject? (optional)" : "Note for this lead"}
              </label>
              <textarea
                id="panel-text"
                className="input min-h-[80px]"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={panel === "regenerate" ? "e.g. Focus on the missing storm damage page, shorter, friendlier." : ""}
                maxLength={500}
              />
              <button
                className={panel === "reject" ? "btn-primary bg-rose-700 hover:bg-rose-800" : "btn-primary"}
                disabled={pending}
                onClick={() =>
                  go(async () => {
                    if (panel === "regenerate") {
                      await regenerateEmailAction(email.id, text);
                      afterDone("Writing a new version. It'll appear in the queue shortly.");
                    } else if (panel === "reject") {
                      await rejectEmailAction(email.id, text);
                      afterDone("Rejected.");
                    } else {
                      await addNoteAction(email.id, text);
                      setPanel(null);
                      setMsg({ tone: "ok", text: "Note saved." });
                      router.refresh();
                    }
                  })
                }
              >
                {panel === "regenerate" ? "Regenerate" : panel === "reject" ? "Reject email" : "Save note"}
              </button>
            </div>
          ) : null}

          {panel === "service" ? (
            <div className="card p-4">
              <p className="mb-2 text-sm text-ink-700">Pick a different service. A new email will be written around it.</p>
              <div className="flex flex-wrap gap-2">
                {SERVICES.filter((s) => s !== email.service).map((s) => (
                  <button
                    key={s}
                    className="btn-secondary py-1.5 text-xs"
                    disabled={pending}
                    onClick={() => go(async () => (await changeServiceAction(email.leadId, s), afterDone(`Rewriting for ${SERVICE_LABEL[s]}…`)))}
                  >
                    {SERVICE_LABEL[s]}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </>
      )}
      {email.note && panel !== "note" ? <p className="text-xs text-ink-500">Note: {email.note}</p> : null}
    </div>
  );
}
