"use client";

import { useActionState, useRef, useState } from "react";
import { uploadAction, type UploadState } from "./actions";

export function UploadForm({ maxMb }: { maxMb: number }) {
  const [state, action, pending] = useActionState<UploadState, FormData>(uploadAction, {});
  const [fileName, setFileName] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  return (
    <form action={action} className="space-y-4">
      <label
        htmlFor="file"
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files[0];
          if (f && input.current) {
            const dt = new DataTransfer();
            dt.items.add(f);
            input.current.files = dt.files;
            setFileName(f.name);
          }
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
          drag ? "border-brand-500 bg-brand-50" : "border-ink-200 hover:border-ink-300 hover:bg-ink-50"
        }`}
      >
        <svg aria-hidden width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="text-ink-400">
          <path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="mt-3 text-sm font-medium text-ink-900">{fileName ?? "Drag and drop a CSV or XLSX file"}</span>
        <span className="mt-1 text-xs text-ink-500">{fileName ? "Ready to upload" : `or click to choose · max ${maxMb} MB`}</span>
        <input
          ref={input}
          id="file"
          name="file"
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
        />
      </label>
      {state.error ? (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending || !fileName} className="btn-primary">
        {pending ? "Reading file…" : "Continue"}
      </button>
    </form>
  );
}
