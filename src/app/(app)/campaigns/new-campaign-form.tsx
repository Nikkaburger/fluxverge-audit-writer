"use client";

import { useActionState, useState } from "react";
import { SERVICES } from "@/lib/constants";
import { SERVICE_LABEL } from "@/lib/services";
import { LENGTHS, TONES } from "@/lib/settings-schema";
import { createCampaignAction, type CampaignState } from "../actions";

const STRATEGIES = [
  ["AUDIT_FIRST", "Audit-first", "Audit every matching lead, then write emails."],
  ["HIGH_INTENT", "High-intent", "Only leads above an opportunity score."],
  ["SERVICE", "Service-specific", "Only leads where one service is recommended."],
] as const;

export function NewCampaignForm({ defaultTone, defaultLength }: { defaultTone: string; defaultLength: string }) {
  const [state, action, pending] = useActionState<CampaignState, FormData>(createCampaignAction, {});
  const [strategy, setStrategy] = useState<string>("AUDIT_FIRST");
  return (
    <form action={action} className="space-y-4">
      <div>
        <label className="label" htmlFor="name">
          Name
        </label>
        <input id="name" name="name" required placeholder="Houston Roofing SEO Campaign" className="input" />
      </div>
      <fieldset>
        <legend className="label">Strategy</legend>
        <div className="space-y-1.5">
          {STRATEGIES.map(([v, label, hint]) => (
            <label key={v} className="flex cursor-pointer items-start gap-2 rounded-lg border border-ink-200 px-3 py-2 text-sm has-[:checked]:border-ink-900">
              <input type="radio" name="strategy" value={v} checked={strategy === v} onChange={() => setStrategy(v)} className="mt-0.5 accent-ink-900" />
              <span>
                <span className="font-medium text-ink-900">{label}</span>
                <span className="block text-xs text-ink-500">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {strategy === "HIGH_INTENT" ? (
        <div>
          <label className="label" htmlFor="minScore">
            Minimum opportunity score
          </label>
          <input id="minScore" name="minScore" type="number" min={0} max={100} defaultValue={70} className="input w-32" />
        </div>
      ) : null}
      <div>
        <label className="label" htmlFor="service">
          Service {strategy === "SERVICE" ? <span className="text-rose-600">*</span> : <span className="font-normal text-ink-400">(optional)</span>}
        </label>
        <select id="service" name="service" className="input" required={strategy === "SERVICE"} defaultValue="">
          <option value="">Use each lead&apos;s recommended service</option>
          {SERVICES.map((s) => (
            <option key={s} value={s}>
              {SERVICE_LABEL[s]}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="locationFilter">
            Location contains
          </label>
          <input id="locationFilter" name="locationFilter" placeholder="Houston" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="industryFilter">
            Industry contains
          </label>
          <input id="industryFilter" name="industryFilter" placeholder="Roofing" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="tone">
            Tone
          </label>
          <select id="tone" name="tone" defaultValue={defaultTone} className="input">
            {TONES.map((t) => (
              <option key={t} value={t}>
                {t.charAt(0) + t.slice(1).toLowerCase()}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="length">
            Length
          </label>
          <select id="length" name="length" defaultValue={defaultLength} className="input">
            {LENGTHS.map((t) => (
              <option key={t} value={t}>
                {t.charAt(0) + t.slice(1).toLowerCase()}
              </option>
            ))}
          </select>
        </div>
      </div>
      {state.error ? (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {state.error}
        </p>
      ) : null}
      <button className="btn-primary" disabled={pending}>
        {pending ? "Creating…" : "Create campaign"}
      </button>
    </form>
  );
}
