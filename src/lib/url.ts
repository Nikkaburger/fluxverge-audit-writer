import { lookup } from "node:dns/promises";
import net from "node:net";

/** Turn "example.com", "http://www.example.com/" etc. into a canonical absolute URL, or null. */
export function normalizeWebsite(input: string | null | undefined): string | null {
  if (!input) return null;
  let raw = input.trim();
  if (!raw) return null;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
    u.hash = "";
    // Google often appends tracking params to websiteUri
    for (const p of [...u.searchParams.keys()]) {
      if (/^utm_|^gclid$|^fbclid$|^y_source$/i.test(p)) u.searchParams.delete(p);
    }
    return u.toString();
  } catch {
    return null;
  }
}

/** Hostname without "www.", lowercased. */
export function domainOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** True when emailDomain is the site's domain or a subdomain of it (and vice-versa for www/mail splits). */
export function domainsMatch(emailDomain: string, siteDomain: string | null | undefined): boolean {
  if (!siteDomain) return false;
  const a = emailDomain.toLowerCase().replace(/^www\./, "");
  const b = siteDomain.toLowerCase().replace(/^www\./, "");
  return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number) as [number, number, number, number];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6 === "::1" || v6 === "::") return true;
  if (v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80")) return true;
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped?.[1]) return isPrivateIp(mapped[1]);
  return false;
}

/**
 * SSRF guard: refuse to crawl internal/private addresses.
 * `allowHosts` lets demo mode crawl the app's own fixture sites on localhost.
 */
export async function assertPublicUrl(url: string, allowHosts: string[] = []): Promise<void> {
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new BlockedUrlError(`Unsupported protocol ${u.protocol}`);
  if (allowHosts.includes(u.host)) return;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new BlockedUrlError("Refusing to crawl a local/internal host");
  }
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addrs.length === 0) throw new BlockedUrlError("Host did not resolve");
  for (const a of addrs) {
    if (isPrivateIp(a.address)) throw new BlockedUrlError("Refusing to crawl a private IP address");
  }
}

export class BlockedUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BlockedUrlError";
  }
}

export const __test = { isPrivateIp };
