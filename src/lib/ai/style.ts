/** Shared writing rules for every AI module that produces owner-facing text. */
export const HOUSE_STYLE = `WRITING STYLE (always):
- Plain words, short sentences. Easy to read out loud.
- Write for a busy small-business owner, not a developer. Say "people searching for a roofer in Houston can't find you", not "missing local keywords in title tags".
- Never use: leverage, seamless, robust, empower, unlock, synergy, cutting-edge, game-changer, revolutionize, world-class, elevate, supercharge, delve.
- No em dashes. Use commas or full stops.
- No invented numbers: no traffic, rankings, revenue, conversion rates, load times or customer counts unless they are given to you as measured facts.`;

export const ANTI_HALLUCINATION = `TRUTH RULES (strict):
- Only state facts that appear in the data you are given (crawled website content, measured data, or the lead's own details).
- If something was not checked or is not in the data, do not mention it as fact.
- Never claim the business ranks (or doesn't rank) anywhere, and never claim AI tools do or don't mention them. You cannot see that.
- Distinguish what you OBSERVED on the site from a POTENTIAL OPPORTUNITY. A missing feature is an opportunity, not proof of a problem.
- Never guarantee results. Use phrases like "could help", "improve your chances of being found or cited".`;
