/** Tiny structured logger (JSON lines in production, readable in dev). No dependency needed. */
type Fields = Record<string, unknown>;
type Level = "debug" | "info" | "warn" | "error";

function make(base: Fields) {
  const out = (level: Level, fields: Fields | string, msg?: string) => {
    const [f, m] = typeof fields === "string" ? [{}, fields] : [fields, msg ?? ""];
    const entry = { time: new Date().toISOString(), level, msg: m, ...base, ...f };
    if (level === "debug" && process.env.LOG_LEVEL !== "debug") return;
    const line = process.env.NODE_ENV === "production" ? JSON.stringify(entry) : `[${level}] ${m} ${JSON.stringify({ ...base, ...f })}`;
    (level === "error" ? console.error : level === "warn" ? console.warn : console.log)(line);
  };
  return {
    debug: (f: Fields | string, m?: string) => out("debug", f, m),
    info: (f: Fields | string, m?: string) => out("info", f, m),
    warn: (f: Fields | string, m?: string) => out("warn", f, m),
    error: (f: Fields | string, m?: string) => out("error", f, m),
    child: (extra: Fields) => make({ ...base, ...extra }),
  };
}

export const logger = make({});
