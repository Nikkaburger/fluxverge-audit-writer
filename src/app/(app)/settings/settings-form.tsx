"use client";

import { useActionState } from "react";
import { LENGTHS, TONES, type BrandSettings } from "@/lib/settings-schema";
import { saveSettingsAction, type SettingsState } from "../actions";

export function SettingsForm({ initial }: { initial: BrandSettings }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveSettingsAction, {});
  return (
    <form action={action} className="space-y-6">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-ink-900">Agency</legend>
        <Field name="companyName" label="Company name" defaultValue={initial.companyName} required />
        <Field name="website" label="Website" defaultValue={initial.website} required type="url" />
        <Field name="senderName" label="Sender name" defaultValue={initial.senderName} placeholder="e.g. Oluwaseun" hint="Used in the signature." />
        <Field name="senderTitle" label="Sender title" defaultValue={initial.senderTitle} />
        <Area name="services" label="Services (one per line)" defaultValue={initial.services.join("\n")} rows={6} />
        <Area
          name="proofPoints"
          label="Proof points the AI may mention (one per line)"
          defaultValue={initial.proofPoints.join("\n")}
          rows={6}
          hint="Real results only, e.g. “Rebuilt a Houston HVAC site that now gets 2x more quote requests”. If empty, emails make no claims about results."
        />
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-ink-900">Email defaults</legend>
        <Select name="defaultTone" label="Default tone" defaultValue={initial.defaultTone} options={TONES} />
        <Select name="defaultLength" label="Default length" defaultValue={initial.defaultLength} options={LENGTHS} />
        <Area name="signature" label="Signature" defaultValue={initial.signature} rows={5} hint="{senderName} is replaced with the sender name." />
        <div className="space-y-4">
          <Field name="optOutLine" label="Opt-out line" defaultValue={initial.optOutLine} hint="Added after every email body." />
          <Field name="physicalAddress" label="Business postal address" defaultValue={initial.physicalAddress} hint="Required in commercial email under US CAN-SPAM. Added below the signature." />
        </div>
        <Field name="pricingStatement" label="Pricing statement" defaultValue={initial.pricingStatement} />
        <label className="flex items-center gap-2 self-end pb-2 text-sm text-ink-700">
          <input type="checkbox" name="includePricing" defaultChecked={initial.includePricing} className="h-4 w-4 accent-ink-900" /> Allow the pricing statement in emails
        </label>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-2 text-sm font-semibold text-ink-900">Rules</legend>
        <Field name="minAccuracyToApprove" label="Min. accuracy to approve" type="number" min={0} max={100} defaultValue={String(initial.minAccuracyToApprove)} hint="Lower scores need an explicit fact-check." />
        <Field name="auditCacheDays" label="Reuse audits for (days)" type="number" min={0} max={365} defaultValue={String(initial.auditCacheDays)} hint="0 = always re-audit." />
        <Field name="maxPagesPerSite" label="Pages per website" type="number" min={1} max={20} defaultValue={String(initial.maxPagesPerSite)} />
      </fieldset>

      {state.error ? (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {state.error}
        </p>
      ) : state.ok ? (
        <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Saved.
        </p>
      ) : null}
      <button className="btn-primary" disabled={pending}>
        {pending ? "Saving…" : "Save settings"}
      </button>
    </form>
  );
}

function Field(p: { name: string; label: string; defaultValue: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const { name, label, hint, ...rest } = p;
  return (
    <div>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <input id={name} name={name} className="input" {...rest} />
      {hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}
function Area({ name, label, defaultValue, rows, hint }: { name: string; label: string; defaultValue: string; rows: number; hint?: string }) {
  return (
    <div>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <textarea id={name} name={name} className="input" defaultValue={defaultValue} rows={rows} />
      {hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}
function Select({ name, label, defaultValue, options }: { name: string; label: string; defaultValue: string; options: readonly string[] }) {
  return (
    <div>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <select id={name} name={name} defaultValue={defaultValue} className="input">
        {options.map((o) => (
          <option key={o} value={o}>
            {o.charAt(0) + o.slice(1).toLowerCase()}
          </option>
        ))}
      </select>
    </div>
  );
}
