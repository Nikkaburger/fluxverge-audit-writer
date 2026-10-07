import { env, integrations } from "@/lib/env";
import { getSettings } from "@/lib/settings";
import { usageSummary } from "@/lib/usage";
import { Badge, PageHeader, usd } from "@/components/ui";
import { SettingsForm } from "./settings-form";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const s = await getSettings();
  const i = integrations();
  const e = env();
  const usage = await usageSummary();
  return (
    <>
      <PageHeader title="Settings" description="Brand details the AI uses, approval rules, and integrations." />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="card p-5 md:p-6">
          <SettingsForm initial={s} />
        </div>
        <aside className="space-y-4 text-sm">
          <section className="card p-4">
            <h2 className="font-semibold text-ink-900">AI</h2>
            <div className="mt-2 flex items-center gap-2">
              {i.aiMode === "anthropic" ? <Badge tone="green">Claude connected</Badge> : <Badge tone="amber">Mock mode</Badge>}
            </div>
            {i.aiMode === "anthropic" ? (
              <p className="mt-2 text-ink-600">
                Analysis and writing: <code className="text-[12px]">{e.AI_MODEL_SMART}</code>. Extraction and checks: <code className="text-[12px]">{e.AI_MODEL_FAST}</code>.
              </p>
            ) : (
              <p className="mt-2 text-ink-600">
                Set <code className="text-[12px]">ANTHROPIC_API_KEY</code> in <code className="text-[12px]">.env</code> and restart the app and worker. Get a key at console.anthropic.com.
              </p>
            )}
            <p className="mt-3 text-ink-600">
              This month: <strong>{usd(usage.month.cost)}</strong> across {usage.month.calls} calls. Average per audited lead: <strong>{usd(usage.avgPerAudit)}</strong>.
            </p>
            {usage.byModule.length ? (
              <ul className="mt-2 space-y-0.5 text-xs text-ink-500">
                {usage.byModule.map((m) => (
                  <li key={m.module} className="flex justify-between">
                    <span>{m.module.replace("_", " ")}</span>
                    <span className="tabular">
                      {m.calls} · {usd(m.cost)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="mt-2 text-xs text-ink-400">Costs are estimates from token counts and the prices set in .env.</p>
          </section>
          <section className="card p-4">
            <h2 className="font-semibold text-ink-900">Google PageSpeed</h2>
            <div className="mt-2">{i.pagespeed ? <Badge tone="green">Connected</Badge> : <Badge>Off</Badge>}</div>
            <p className="mt-2 text-ink-600">
              {i.pagespeed ? "Mobile performance and Core Web Vitals are measured for each homepage." : "Set PAGESPEED_API_KEY to measure speed. Without it, speed is reported as not measured, never guessed."}
            </p>
          </section>
          <section className="card p-4">
            <h2 className="font-semibold text-ink-900">Sending</h2>
            <p className="mt-2 text-ink-600">
              This version doesn&apos;t send email. Approved emails are exported as CSV for your sending tool. Sending, follow-ups and reply tracking are planned for phase 2.
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}
