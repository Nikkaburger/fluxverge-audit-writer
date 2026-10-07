"use client";

import { useState, useTransition } from "react";

/** Button that runs a (bound) server action and shows a short result message. */
export function ActionButton({
  action,
  children,
  className = "btn-secondary",
  confirm,
  done,
}: {
  action: () => Promise<unknown>;
  children: React.ReactNode;
  className?: string;
  confirm?: string;
  done?: string;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        className={className}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          start(async () => {
            try {
              await action();
              setMsg(done ?? null);
            } catch (e) {
              setMsg(e instanceof Error ? e.message : "Failed");
            }
          });
        }}
      >
        {pending ? "Working…" : children}
      </button>
      {msg ? (
        <span className="text-xs text-ink-500" role="status">
          {msg}
        </span>
      ) : null}
    </span>
  );
}
