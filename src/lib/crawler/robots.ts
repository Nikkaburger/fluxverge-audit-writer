import robotsParser from "robots-parser";
import { fetchPage, FetchError, type FetchOptions } from "./fetcher";

export interface RobotsRules {
  isAllowed(url: string): boolean;
  crawlDelayMs: number;
}

const ALLOW_ALL: RobotsRules = { isAllowed: () => true, crawlDelayMs: 0 };

/**
 * Load robots.txt for a site. Missing robots.txt (404) means everything is allowed.
 * A 401/403 on robots.txt is treated as "disallow all", as Google does.
 */
export async function loadRobots(siteUrl: string, opts: FetchOptions): Promise<RobotsRules> {
  const robotsUrl = new URL("/robots.txt", siteUrl).toString();
  try {
    const page = await fetchPage(robotsUrl, { ...opts, maxBytes: 500_000 }, "text");
    return parseRobots(robotsUrl, page.body, opts.userAgent);
  } catch (e) {
    if (e instanceof FetchError && e.kind === "http" && (e.status === 401 || e.status === 403)) {
      return { isAllowed: () => false, crawlDelayMs: 0 };
    }
    return ALLOW_ALL; // 404, timeouts, etc.
  }
}

export function parseRobots(robotsUrl: string, body: string, userAgent: string): RobotsRules {
  const robots = robotsParser(robotsUrl, body);
  const delay = robots.getCrawlDelay(userAgent);
  return {
    isAllowed: (url) => robots.isAllowed(url, userAgent) !== false,
    crawlDelayMs: Math.min((delay ?? 0) * 1000, 10_000),
  };
}
