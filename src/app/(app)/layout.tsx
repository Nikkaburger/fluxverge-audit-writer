import Link from "next/link";
import { eq, sql } from "drizzle-orm";
import { requireUser } from "@/lib/auth/server";
import { db, schema } from "@/lib/db";
import { integrations } from "@/lib/env";
import { logoutAction } from "../login/actions";
import { NavLink } from "./nav-link";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const { aiMode } = integrations();
  const [pending] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.emails)
    .where(eq(schema.emails.status, "AWAITING_APPROVAL"));
  const review = pending?.n ?? 0;

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="border-b border-ink-200 bg-white md:sticky md:top-0 md:flex md:h-screen md:w-56 md:shrink-0 md:flex-col md:border-r md:border-b-0">
        <div className="flex items-center gap-2.5 px-4 py-4 md:px-5 md:py-5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-ink-900 text-xs font-bold text-white">F</div>
          <div className="leading-tight">
            <div className="text-sm font-semibold text-ink-900">Audit Writer</div>
            <div className="text-[11px] text-ink-500">Fluxverge prospecting</div>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:pb-0">
          <NavLink href="/">Dashboard</NavLink>
          <NavLink href="/import">Import</NavLink>
          <NavLink href="/leads">Leads</NavLink>
          <NavLink href="/audits">Audits</NavLink>
          <NavLink href="/review" count={review}>
            Review
          </NavLink>
          <NavLink href="/campaigns">Campaigns</NavLink>
          <NavLink href="/settings">Settings</NavLink>
          <form action={logoutAction} className="md:hidden">
            <button className="rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap text-ink-500 hover:bg-ink-50">Sign out</button>
          </form>
        </nav>
        <div className="hidden px-5 pb-5 md:block">
          <div className="truncate text-xs text-ink-500" title={user.email}>
            {user.email}
          </div>
          <form action={logoutAction}>
            <button className="mt-1 text-xs font-medium text-ink-700 hover:text-ink-900">Sign out</button>
          </form>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        {aiMode === "mock" ? (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 md:px-8">
            <strong className="font-semibold">Mock AI mode.</strong> No Anthropic API key is set, so analysis and emails come from simple built-in templates, not Claude.{" "}
            <Link href="/settings" className="underline underline-offset-2">
              Connect the AI
            </Link>
          </div>
        ) : null}
        <main className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  );
}
