import { assertPublicUrl, BlockedUrlError } from "@/lib/url";

export interface FetchOptions {
  userAgent: string;
  timeoutMs: number;
  maxBytes?: number;
  maxRedirects?: number;
  allowHosts?: string[];
}

export interface FetchedPage {
  url: string; // final URL after redirects
  status: number;
  contentType: string;
  body: string;
}

export class FetchError extends Error {
  constructor(
    message: string,
    public readonly kind: "timeout" | "network" | "blocked" | "http" | "too_large" | "not_html",
    public readonly status?: number,
  ) {
    super(message);
    this.name = "FetchError";
  }
}

/**
 * Fetch one page safely: SSRF check on every redirect hop, hard timeout,
 * size cap, and only text/html (or text/plain for robots.txt) accepted.
 */
export async function fetchPage(url: string, opts: FetchOptions, accept: "html" | "text" = "html"): Promise<FetchedPage> {
  const maxBytes = opts.maxBytes ?? 2_000_000;
  const maxRedirects = opts.maxRedirects ?? 5;
  let current = url;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    try {
      await assertPublicUrl(current, opts.allowHosts);
    } catch (e) {
      if (e instanceof BlockedUrlError) throw new FetchError(e.message, "blocked");
      throw new FetchError(`Could not resolve ${new URL(current).hostname}`, "network");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
    let res: Response;
    try {
      res = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": opts.userAgent,
          accept: accept === "html" ? "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5" : "text/plain,*/*;q=0.5",
          "accept-language": "en-US,en;q=0.8",
        },
      });
    } catch (e) {
      clearTimeout(timer);
      if (controller.signal.aborted) throw new FetchError(`Timed out after ${opts.timeoutMs}ms`, "timeout");
      const cause = (e as { cause?: { code?: string } }).cause?.code;
      const msg = cause?.startsWith("CERT") || cause?.includes("SSL") ? "SSL certificate problem" : `Network error${cause ? ` (${cause})` : ""}`;
      throw new FetchError(msg, "network");
    }

    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      clearTimeout(timer);
      current = new URL(res.headers.get("location")!, current).toString();
      continue;
    }

    try {
      if (!res.ok) throw new FetchError(`HTTP ${res.status}`, "http", res.status);
      const contentType = res.headers.get("content-type") ?? "";
      if (accept === "html" && contentType && !/html|xml/i.test(contentType)) {
        throw new FetchError(`Not an HTML page (${contentType})`, "not_html", res.status);
      }
      const declared = Number(res.headers.get("content-length") ?? 0);
      if (declared > maxBytes) throw new FetchError("Page too large", "too_large");
      const body = await readCapped(res, maxBytes);
      return { url: current, status: res.status, contentType, body };
    } catch (e) {
      if (controller.signal.aborted) throw new FetchError(`Timed out after ${opts.timeoutMs}ms`, "timeout");
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new FetchError("Too many redirects", "network");
}

async function readCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      break; // keep what we have; the top of a page is what matters
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks));
}
