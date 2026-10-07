/**
 * Deterministic email quality checks. These run on every variant and every
 * human edit, with or without an AI key, and cap the AI's scores.
 */
export interface EmailCheckInput {
  subject: string;
  body: string; // without signature
  contactName: string | null;
  companyName: string | null;
  location: string | null;
  length: "SHORT" | "MEDIUM" | "LONG";
  includePricing: boolean;
  agencyName: string; // "Fluxverge"
  evidenceText: string; // all facts the email may rely on (lowercased ok)
}

export interface EmailCheckResult {
  issues: string[];
  spamRisk: "LOW" | "MEDIUM" | "HIGH";
  accuracyCap: number; // max accuracy the AI is allowed to give
  personalizationHints: number; // count of concrete, lead-specific references
  wordCount: number;
}

export const WORD_LIMITS = { SHORT: 130, MEDIUM: 190, LONG: 280 } as const;

const BUZZWORDS = /\b(leverage|seamless(ly)?|robust|empower|unlock|synergy|cutting[- ]edge|game[- ]chang\w*|revolutioni[sz]e|world[- ]class|elevate|supercharge|delve|best[- ]in[- ]class|next[- ]level|skyrocket)\b/i;
const CLICHES = /(i hope (this|you('re| are)) (email )?(finds you|doing) well|dear (business owner|sir|madam|valued)|we are a leading|to whom it may concern|i came across your (business|company) and|quick question for you)/i;
const SPAM = /\b(act now|limited time|risk[- ]free|100% (free|guaranteed)|guarantee[sd]?|click here|buy now|urgent|winner|no obligation|cash bonus|double your|earn \$|instant(ly)? results|#1|first page of google|rank (you )?#?1)\b/i;
const FEAR = /\b(losing (thousands|customers every day)|you('re| are) (failing|losing)|disaster|terrible|awful|embarrassing|outdated garbage)\b/i;
const CLAIM_NUMBERS = /(\d+(\.\d+)?\s?%|\$\s?\d[\d,]*|\b\d+x\b|\b\d{2,}\s+(leads|customers|clients|visitors|calls)\b|\branks?\s+#?\d+)/gi;

export function checkEmail(i: EmailCheckInput): EmailCheckResult {
  const issues: string[] = [];
  let spamPoints = 0;
  let cap = 100;
  const text = `${i.subject}\n${i.body}`;
  const lower = text.toLowerCase();
  const words = i.body.trim().split(/\s+/).filter(Boolean).length;
  const evidence = i.evidenceText.toLowerCase();

  if (words > WORD_LIMITS[i.length]) issues.push(`Too long: ${words} words (aim for under ${WORD_LIMITS[i.length]}).`);
  if (words < 40) issues.push(`Very short: ${words} words. Make sure the observation and CTA are clear.`);
  if (i.subject.length > 60) issues.push("Subject line is long; keep it under 60 characters.");
  if (/[!]{1}/.test(i.subject) || /\b[A-Z]{4,}\b/.test(i.subject)) {
    issues.push("Subject uses exclamation marks or ALL CAPS.");
    spamPoints += 2;
  }

  const greeting = i.body.split("\n").find((l) => l.trim())?.trim() ?? "";
  const first = i.contactName?.trim().split(/\s+/)[0];
  if (first && !greeting.toLowerCase().includes(first.toLowerCase())) {
    issues.push(`Greeting doesn't use the contact's first name (${first}).`);
    cap = Math.min(cap, 85);
  }
  if (!first && /^(?:[Hh]i|[Hh]ello|[Hh]ey|[Dd]ear)\s+[A-Z][a-z]+[,!]/.test(greeting) && !/team|there|folks/i.test(greeting)) {
    issues.push("Greeting uses a name, but this lead has no contact name. Check it isn't invented.");
    cap = Math.min(cap, 50);
  }
  if (i.companyName && !lower.includes(i.companyName.toLowerCase()) && !lower.includes(i.companyName.toLowerCase().replace(/,?\s+(llc|inc\.?|ltd|co\.?|corp\.?)$/i, ""))) {
    issues.push("Doesn't mention the company by name.");
  }
  const agency = (lower.match(new RegExp(i.agencyName.toLowerCase(), "g")) ?? []).length;
  if (agency === 0) issues.push(`Doesn't mention ${i.agencyName}.`);
  if (agency > 2) issues.push(`Mentions ${i.agencyName} ${agency} times; once is enough.`);

  if (text.includes("—")) issues.push("Contains an em dash (house style: use commas or full stops).");
  const buzz = text.match(BUZZWORDS);
  if (buzz) issues.push(`Uses a buzzword: "${buzz[0]}".`);
  const cliche = text.match(CLICHES);
  if (cliche) {
    issues.push(`Generic opener or cliché: "${cliche[0]}".`);
    spamPoints += 1;
  }
  const spam = text.match(SPAM);
  if (spam) {
    issues.push(`Spam-trigger or overpromising phrase: "${spam[0]}".`);
    spamPoints += 3;
    cap = Math.min(cap, 70);
  }
  const fear = text.match(FEAR);
  if (fear) issues.push(`Fear-based wording: "${fear[0]}".`);

  const links = (text.match(/https?:\/\/|www\./g) ?? []).length;
  if (links > 1) {
    issues.push(`${links} links in the email; cold emails with links land in spam more often.`);
    spamPoints += links;
  }
  if ((text.match(/!/g) ?? []).length > 2) {
    issues.push("Too many exclamation marks.");
    spamPoints += 1;
  }

  for (const m of text.matchAll(CLAIM_NUMBERS)) {
    const claim = m[0].toLowerCase();
    if (claim.startsWith("$") && !i.includePricing) {
      issues.push(`Mentions a price ("${m[0]}") but pricing in emails is turned off.`);
      cap = Math.min(cap, 60);
    } else if (!evidence.includes(claim.replace(/\s+/g, " "))) {
      issues.push(`Number "${m[0]}" isn't in the audit evidence. Remove it unless you can verify it.`);
      cap = Math.min(cap, 55);
    }
  }

  const lastPara = i.body.trim().split(/\n\s*\n/).pop() ?? "";
  if (!/\?/.test(lastPara) && !/\?/.test(i.body.slice(-300))) issues.push("No clear question-style call to action near the end.");

  // Personalisation: concrete references to this lead
  let hints = 0;
  if (i.companyName && lower.includes(i.companyName.toLowerCase())) hints++;
  const city = i.location?.split(",")[0]?.trim().toLowerCase();
  if (city && lower.includes(city)) hints++;
  const quoted = i.body.match(/["“]([^"”]{6,80})["”]/g) ?? [];
  hints += quoted.filter((q) => evidence.includes(q.replace(/["“”]/g, "").toLowerCase())).length;
  if (/\b(your|the|on) (homepage|home page|contact page|services? page|about page|site|website)\b/i.test(i.body)) hints++;
  // shares a concrete 3-word phrase with the audit evidence
  const ev = evidence.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const bodyNorm = ` ${lower.replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ")} `;
  const STOP = /^(the|a|an|and|or|of|to|on|in|for|is|it|your|you|but|no|not|with|this|that)$/;
  for (let k = 0; k + 2 < ev.length; k++) {
    const tri = ev.slice(k, k + 3);
    if (tri.filter((w) => !STOP.test(w)).length >= 2 && bodyNorm.includes(` ${tri.join(" ")} `)) {
      hints++;
      break;
    }
  }

  const spamRisk = spamPoints >= 4 ? "HIGH" : spamPoints >= 2 ? "MEDIUM" : "LOW";
  return { issues, spamRisk, accuracyCap: cap, personalizationHints: hints, wordCount: words };
}
