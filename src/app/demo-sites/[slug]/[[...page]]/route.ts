/**
 * Fictional business websites for local testing (ENABLE_DEMO_SITES). Each one has
 * a different, realistic mix of problems so the audit and recommendation logic
 * can be exercised end to end without touching real businesses.
 */
import { env } from "@/lib/env";

type Page = { title: string; meta?: string; head?: string; body: string };
type Site = { name: string; viewport: boolean; blocked?: boolean; nav: string[]; pages: Record<string, Page> };

const SITES: Record<string, Site> = {
  "lone-star-roofing": {
    name: "Lone Star Roofing Co.",
    viewport: true,
    nav: ["about", "services", "contact"],
    pages: {
      home: {
        title: "Lone Star Roofing Co. | Quality Roofing",
        body: `<header><a href="tel:7135550142">(713) 555-0142</a></header>
<h1>Quality Roofing You Can Trust</h1>
<p>Family owned since 2006. We handle residential roofing, roof repair, gutters and storm damage repair for homeowners across the area.</p>
<a class="btn" href="/demo-sites/lone-star-roofing/about">Learn More</a>
<h2>Why choose us</h2><p>Licensed and insured. Free inspections. We work with your insurance company after hail and wind storms.</p>
<h2>Our work</h2><p>From small leaks to full replacements, our crew does it right the first time.</p>
<a class="btn" href="/demo-sites/lone-star-roofing/services">Read More</a>
<a href="/demo-sites/lone-star-roofing/gallery">Gallery</a>`,
      },
      about: { title: "About | Lone Star Roofing Co.", body: `<h1>About Lone Star Roofing</h1><p>Founded in 2006 by Mike Alvarez, Lone Star Roofing has replaced and repaired roofs on more homes than we can count. We are GAF certified and fully insured.</p>` },
      services: {
        title: "Services | Lone Star Roofing Co.",
        body: `<h1>Our Services</h1><h2>Residential Roofing</h2><p>Shingle, metal and tile roofs.</p><h2>Roof Repair</h2><p>Leaks, missing shingles, flashing.</p><h2>Gutters</h2><p>Seamless gutters and guards.</p>`,
      },
      contact: {
        title: "Contact | Lone Star Roofing Co.",
        body: `<h1>Contact Us</h1><p>Call (713) 555-0142 or send us a message.</p><form><input name="name"><input name="phone"><input name="email"><input name="address"><input name="city"><input name="zip"><select name="service"></select><select name="roof_age"></select><input name="best_time"><textarea name="message"></textarea><button>Submit</button></form>`,
      },
    },
  },
  "bright-smile-dental": {
    name: "Bright Smile Dental",
    viewport: true,
    nav: ["about", "services/implants", "services/cleanings", "faq", "contact"],
    pages: {
      home: {
        title: "Family Dentist in Miami, FL | Bright Smile Dental",
        meta: "Gentle family and cosmetic dentistry in Miami. New patients welcome. Call or request an appointment online.",
        head: `<meta property="og:title" content="Bright Smile Dental Miami"><meta property="og:image" content="/og.jpg"><script type="application/ld+json">{"@context":"https://schema.org","@type":"Dentist","name":"Bright Smile Dental","address":{"@type":"PostalAddress","streetAddress":"220 Brickell Ave","addressLocality":"Miami","addressRegion":"FL"},"telephone":"305-555-0199"}</script><script src="https://www.googletagmanager.com/gtag/js?id=G-XYZ"></script><script>gtag('config','G-XYZ')</script>`,
        body: `<header><a href="tel:3055550199">(305) 555-0199</a></header>
<main><h1>Family &amp; Cosmetic Dentist in Miami</h1>
<p>Gentle, modern dental care for the whole family in Brickell, Miami. Most insurance accepted. Evening and Saturday appointments available.</p>
<a class="btn" href="/demo-sites/bright-smile-dental/contact">Request an Appointment</a>
<h2>Services</h2><p>Cleanings, fillings, crowns, Invisalign, teeth whitening and dental implants.</p>
<h2>What our patients say</h2><p>"Best dentist in Miami, the team is so kind." ★★★★★ Maria G.</p>
<p>To book, fill in the appointment request form and our front desk will call you back within one business day to confirm a time.</p></main>`,
      },
      about: { title: "About Dr. Patel | Bright Smile Dental Miami", meta: "Meet Dr. Anita Patel, DDS, serving Miami families for 12 years.", body: `<h1>Meet Dr. Anita Patel</h1><p>Dr. Patel has served Miami families for 12 years and is a member of the American Dental Association.</p>` },
      "services/implants": { title: "Dental Implants in Miami | Bright Smile Dental", meta: "Permanent dental implants in Miami.", body: `<h1>Dental Implants in Miami</h1><p>Replace missing teeth with natural-looking implants. Free implant consultation for new patients.</p><h2>How long do implants last?</h2><p>With good care, many last decades.</p>` },
      "services/cleanings": { title: "Teeth Cleaning in Miami | Bright Smile Dental", meta: "Routine cleanings and exams.", body: `<h1>Teeth Cleanings &amp; Exams</h1><p>Twice-yearly cleanings keep your smile healthy.</p>` },
      faq: {
        title: "FAQ | Bright Smile Dental Miami",
        meta: "Answers to common questions.",
        body: `<h1>Frequently Asked Questions</h1><h2>Do you accept my insurance?</h2><p>We accept most PPO plans. Call us to check yours.</p><h2>Can I book an appointment online?</h2><p>Please use our request form and we will call you back to confirm.</p><h2>Do you offer emergency appointments?</h2><p>Yes, call our office.</p><h2>How much does whitening cost?</h2><p>Call us for current pricing.</p>`,
      },
      contact: { title: "Request an Appointment | Bright Smile Dental", meta: "Request a dental appointment in Miami.", body: `<h1>Request an Appointment</h1><form id="appointment-form"><input name="name"><input name="phone"><input name="email"><select name="preferred_date"></select><textarea name="reason"></textarea><button>Request Appointment</button></form><p>220 Brickell Ave, Miami, FL</p>` },
    },
  },
  "harbor-kitchen-remodeling": {
    name: "Harbor Kitchen & Bath Remodeling",
    viewport: true,
    nav: ["about", "kitchen-remodeling", "bathroom-remodeling", "contact"],
    pages: {
      home: {
        title: "Kitchen & Bathroom Remodeling in Tampa, FL | Harbor Remodeling",
        meta: "Custom kitchen and bathroom remodels in Tampa Bay. 15 years experience. Free in-home design consultation.",
        head: `<script type="application/ld+json">{"@context":"https://schema.org","@type":"HomeAndConstructionBusiness","name":"Harbor Kitchen & Bath Remodeling","areaServed":"Tampa"}</script>`,
        body: `<header><a href="tel:8135550177">(813) 555-0177</a></header>
<main><h1>Kitchen &amp; Bathroom Remodeling in Tampa</h1>
<p>Custom kitchen and bathroom remodels for Tampa Bay homeowners. Design, permits and build handled by one team. 15 years experience and over 400 five-star projects.</p>
<a class="btn" href="/demo-sites/harbor-kitchen-remodeling/contact">Contact Us</a>
<h2>Free in-home design consultation</h2><p>See your new kitchen in 3D before we start.</p>
<h2>Reviews</h2><p>"Harbor transformed our kitchen. On time and on budget." ★★★★★ The Nguyen family, South Tampa</p>
<h2>How long does a kitchen remodel take?</h2><p>Most projects take 6 to 10 weeks.</p>
<h2>What does a bathroom remodel cost?</h2><p>Every project is different, so we give fixed quotes after the consultation.</p></main>`,
      },
      about: { title: "About Harbor Remodeling | Tampa Remodelers", meta: "Locally owned remodeling company in Tampa since 2010.", body: `<h1>About Harbor</h1><p>Locally owned since 2010. Licensed general contractor in Florida.</p>` },
      "kitchen-remodeling": { title: "Kitchen Remodeling Tampa | Harbor Remodeling", meta: "Custom kitchens in Tampa.", body: `<h1>Kitchen Remodeling in Tampa</h1><p>Cabinets, countertops, islands, lighting and layout changes.</p><a class="btn" href="/demo-sites/harbor-kitchen-remodeling/contact">Contact Us</a>` },
      "bathroom-remodeling": { title: "Bathroom Remodeling Tampa | Harbor Remodeling", meta: "Bathroom remodels in Tampa.", body: `<h1>Bathroom Remodeling in Tampa</h1><p>Walk-in showers, tub conversions and full remodels.</p>` },
      contact: { title: "Contact Harbor Remodeling | Tampa", meta: "Get in touch.", body: `<h1>Contact Us</h1><p>Tell us about your project.</p><form><input name="name"><input name="email"><input name="phone"><textarea name="message"></textarea><button>Send</button></form><p>4100 W Kennedy Blvd, Tampa, FL</p>` },
    },
  },
  "old-town-bakery": {
    name: "Old Town Bakery",
    viewport: false,
    nav: ["menu", "catering", "contact"],
    pages: {
      home: {
        title: "Welcome",
        body: `<table><tr><td><font size="5">Old Town Bakery</font></td></tr>
<tr><td>Fresh bread, pastries and custom cakes baked daily. Visit us on Main Street! Open Tue-Sun 7am-3pm. Wedding cakes and catering available, call 555-0123.</td></tr>
<tr><td><a href="/demo-sites/old-town-bakery/menu">Menu</a> | <a href="/demo-sites/old-town-bakery/catering">Catering</a> | <a href="/demo-sites/old-town-bakery/specials">Specials</a> | <a href="/demo-sites/old-town-bakery/contact">Contact</a></td></tr>
<tr><td><img src="/a.jpg"><img src="/b.jpg"><img src="/c.jpg"><img src="/d.jpg"><img src="/e.jpg"><img src="/f.jpg"></td></tr></table>`,
      },
      menu: { title: "Welcome", body: `<p>Sourdough, baguettes, croissants, cinnamon rolls, cookies, pies.</p>` },
      catering: { title: "Welcome", body: `<p>We cater office breakfasts, weddings and parties. Call 555-0123 to order.</p>` },
      contact: { title: "Welcome", body: `<p>Call 555-0123. 12 Main Street.</p>` },
    },
  },
  "blocked-plumbing": { name: "Blocked Plumbing", viewport: true, blocked: true, nav: [], pages: {} },
};

function render(site: Site, slug: string, page: Page): string {
  const nav = ["", ...site.nav].map((p) => `<a href="/demo-sites/${slug}${p ? `/${p}` : ""}">${p ? p.split("/").pop()!.replace(/-/g, " ") : "Home"}</a>`).join(" · ");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${site.viewport ? '<meta name="viewport" content="width=device-width, initial-scale=1">' : ""}
<title>${page.title}</title>${page.meta ? `<meta name="description" content="${page.meta}">` : ""}${page.head ?? ""}
<style>body{font-family:system-ui;max-width:760px;margin:32px auto;padding:0 16px;color:#222}.demo{background:#fff4d6;border:1px solid #f0d58a;padding:6px 10px;border-radius:6px;font-size:12px}</style></head>
<body><p class="demo">Demo website generated by Fluxverge Audit Writer for testing. Not a real business.</p><nav>${nav}</nav>${page.body}<footer><p>© ${site.name}</p></footer></body></html>`;
}

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string; page?: string[] }> }) {
  if (!env().ENABLE_DEMO_SITES) return new Response("Not found", { status: 404 });
  const { slug, page } = await ctx.params;
  const site = SITES[slug];
  if (!site) return new Response("Not found", { status: 404 });
  if (site.blocked) return new Response("Access denied", { status: 403 });
  const key = page?.join("/") || "home";
  const p = site.pages[key];
  if (!p) return new Response("<h1>404 Page not found</h1>", { status: 404, headers: { "content-type": "text/html" } });
  return new Response(render(site, slug, p), { headers: { "content-type": "text/html; charset=utf-8" } });
}
