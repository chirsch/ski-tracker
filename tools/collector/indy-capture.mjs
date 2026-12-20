// Read-only capture for the Indy Pass mountains. Loads each resort's conditions
// page the way the collector does (visible Chromium under Xvfb, normal user
// agent, one load per page, no bot-check tricks) and saves what it got so the
// parsers can be written against real pages. Sends nothing to Supabase.
//
// On CT 116, as root:
//   curl -fsSL -o /opt/ski-tracker/tools/collector/indy-capture.mjs \
//     https://raw.githubusercontent.com/chirsch/ski-tracker/claude/project-thread-l7essc/tools/collector/indy-capture.mjs
//   cd /opt/ski-tracker/tools/collector
//   runuser -u ski -- env HOME=/home/ski xvfb-run --auto-servernum node indy-capture.mjs
// Output: /tmp/indy-capture.tgz (pages, the JSON the pages load, a summary).
import { chromium } from "playwright";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";

const sites = {
  "jay-peak": [
    "https://jaypeakresort.com/skiing-riding/snow-report-maps/snow-report",
    "https://digital.jaypeakresort.com/conditions/snow-report/snow-report/",
  ],
  smuggs: ["https://www.smuggs.com/conditions/winter-report/"],
  "bolton-valley": [
    "https://www.boltonvalley.com/winter/trail-maps-snow-reports/snow-reports/",
    "https://www.boltonvalley.com/wp-admin/admin-ajax.php?action=get_prop_conditions",
  ],
  burke: ["https://www.skiburke.com/the-mountain/weather-conditions"],
  magic: ["https://www.magicmtn.com/snow-report"],
  cannon: [
    "https://www.cannonmt.com/trails-lifts",
    "https://www.cannonmt.com/mountain-report",
  ],
  waterville: [
    "https://www.waterville.com/snow-report-maps",
    "https://features.waterville.com/propsnow/",
  ],
  saddleback: [
    "https://saddlebackapi.netlify.app/.netlify/functions/getAll",
    "https://www.saddlebackmaine.com/mountain-report/",
  ],
};
const only = process.argv.slice(2);
const OUT = "/tmp/indy-capture";
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const summary = [];
const browser = await chromium.launch({
  headless: false,
  args: ["--window-size=1200,800"],
});
for (const [slug, urls] of Object.entries(sites)) {
  if (only.length && !only.includes(slug)) continue;
  mkdirSync(`${OUT}/${slug}`, { recursive: true });
  for (const [i, url] of urls.entries()) {
    const page = await browser.newPage();
    const xhr = [];
    page.on("response", async (r) => {
      const type = r.headers()["content-type"] ?? "";
      const kind = r.request().resourceType();
      if (!/json/.test(type) && !["xhr", "fetch"].includes(kind)) return;
      try {
        const body = await r.text();
        if (body.length < 2_000_000)
          xhr.push({
            url: r.url(),
            status: r.status(),
            type,
            method: r.request().method(),
            post: r.request().postData() ?? null,
            body,
          });
      } catch {}
    });
    let status = null,
      err = null;
    try {
      const res = await page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      status = res?.status() ?? null;
      await page
        .waitForLoadState("networkidle", { timeout: 20_000 })
        .catch(() => {});
      await page.waitForTimeout(3000);
    } catch (e) {
      err = String(e?.message ?? e);
    }
    const html = await page.content().catch(() => "");
    const title = await page.title().catch(() => "");
    const links = await page
      .$$eval("a[href]", (as) => [
        ...new Set(
          as
            .map((a) => a.href)
            .filter((h) => /snow|condition|report|lift|trail|terrain/i.test(h)),
        ),
      ])
      .catch(() => []);
    writeFileSync(`${OUT}/${slug}/page${i}.html`, html);
    writeFileSync(
      `${OUT}/${slug}/page${i}.xhr.json`,
      JSON.stringify(xhr, null, 1),
    );
    const line = {
      slug,
      url,
      finalUrl: page.url(),
      status,
      err,
      title,
      bytes: html.length,
      xhr: xhr.map((x) => `${x.status} ${x.method} ${x.url}`),
      links: links.slice(0, 40),
    };
    summary.push(line);
    console.log(
      `${slug} [${i}] http ${status} ${html.length} bytes, ${xhr.length} json/xhr, title: ${title}${err ? " ERROR " + err : ""}`,
    );
    await page.close();
    await new Promise((r) => setTimeout(r, 4000));
  }
}
await browser.close();
writeFileSync(`${OUT}/summary.json`, JSON.stringify(summary, null, 1));
execFileSync("tar", [
  "-czf",
  "/tmp/indy-capture.tgz",
  "-C",
  "/tmp",
  "indy-capture",
]);
console.log("\nWrote /tmp/indy-capture.tgz");
