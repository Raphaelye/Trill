#!/usr/bin/env node
/**
 * Screenshots each hero-phone scene via the ?t= freeze hook and compares the
 * Accounts-scene end frame with the Figma reference.
 *
 *   npm run dev            # in another terminal (or point --url at a build with NEXT_PUBLIC_HERO_DEVTOOLS=1)
 *   npm run shoot -- --url http://localhost:3000
 *
 * Options
 *   --url <origin>        default http://localhost:3000
 *   --out <dir>           default screenshots
 *   --dir short|long      direction to shoot (default short)
 *   --times a,b,c         extra times in seconds to shoot as t-<time>.png
 *   --only a,b            only these shot names (e.g. 3-review,4-accounts-end)
 *   --static              also shoot the page with JavaScript disabled (server-rendered frame)
 *   --mobile              also shoot a 390 × 844 viewport
 *
 * Uses the locally installed Google Chrome (channel "chrome"), so no browser download.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = parseArgs(process.argv.slice(2));
const origin = args.url ?? "http://localhost:3000";
const outDir = path.resolve(here, "..", args.out ?? "screenshots");
const direction = args.dir ?? "short";
const reference = path.resolve(here, "../../assets/TradesnapUI.png");

/** Scene labels and the moment within each scene that tells its story best. */
const SHOTS = [
  ["0-idle", 0.4],
  ["1-upload-flight", 1.5],
  ["1-upload-impact", 1.95],
  ["2-parse-scan", 3.05],
  ["2-parse-pills", 4.62],
  ["3-review", 6.0],
  ["4-accounts-select", 8.2],
  ["4-accounts-end", 8.8],
  ["5-execute-spin", 9.9],
  ["5-execute-burst", 10.75],
  ["6-success", 11.8],
  ["6-reset-swipe", 12.75],
  ["6-reset-reveal", 13.3],
  ["6-loop-end", 13.98],
];

/** Phone screen box in the 1440 × 1024 reference. */
const PHONE_BOX = { x: 869, y: 134, width: 425, height: 886 };

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const problems = [];

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1024 }, deviceScaleFactor: 1 });

  const extra = (args.times ?? "")
    .split(",")
    .filter(Boolean)
    .map((t) => [`t-${t}`, Number(t)]);
  const only = args.only ? new Set(args.only.split(",")) : null;

  for (const [name, time] of [...SHOTS, ...extra]) {
    if (only && !only.has(name)) continue;
    // A fresh page per shot keeps memory flat on small machines.
    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error" || msg.type() === "warning") problems.push(`[${msg.type()}] ${name}: ${msg.text()}`);
    });
    page.on("pageerror", (err) => problems.push(`[pageerror] ${name}: ${err.message}`));
    await openFrozen(page, `${origin}/?t=${time}&dir=${direction}`);
    const file = path.join(outDir, `${direction}-${name}.png`);
    await page.screenshot({ path: file });
    await page.close();
    console.log(`shot ${path.relative(process.cwd(), file)}`);
  }

  // Compare the Accounts-end frame with the reference, phone region only.
  if (!only || only.has("4-accounts-end")) {
    const shot = PNG.sync.read(await readFile(path.join(outDir, `${direction}-4-accounts-end.png`)));
    const ref = PNG.sync.read(await readFile(reference));
    const a = crop(shot, PHONE_BOX);
    const b = crop(ref, PHONE_BOX);
    const diff = new PNG({ width: PHONE_BOX.width, height: PHONE_BOX.height });
    const mismatched = pixelmatch(a.data, b.data, diff.data, PHONE_BOX.width, PHONE_BOX.height, { threshold: 0.12 });
    await writeFile(path.join(outDir, `${direction}-accounts-end-diff.png`), PNG.sync.write(diff));
    const pct = ((mismatched / (PHONE_BOX.width * PHONE_BOX.height)) * 100).toFixed(2);
    console.log(`accounts-end vs reference (phone region): ${pct}% pixels differ (threshold 0.12)`);
  }

  if (args.static !== undefined) {
    const noJs = await browser.newContext({ viewport: { width: 1440, height: 1024 }, javaScriptEnabled: false });
    const p = await noJs.newPage();
    await p.goto(`${origin}/`, { waitUntil: "networkidle" });
    await p.screenshot({ path: path.join(outDir, "static-no-js.png") });
    console.log("shot static-no-js.png");
    await noJs.close();
  }

  if (args.mobile !== undefined) {
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const p = await mobile.newPage();
    await openFrozen(p, `${origin}/?t=8.8&dir=${direction}`);
    await p.screenshot({ path: path.join(outDir, `${direction}-mobile.png`), fullPage: true });
    console.log(`shot ${direction}-mobile.png`);
    await mobile.close();
  }
} finally {
  await browser.close();
}

if (problems.length) {
  console.log(`\nConsole problems (${problems.length}):`);
  for (const p of problems) console.log(`  ${p}`);
  process.exitCode = 1;
} else {
  console.log("\nNo console errors or warnings.");
}

/** Loads a ?t= URL and waits for the frozen frame (one retry: dev servers compile on demand). */
async function openFrozen(page, url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.goto(url, { waitUntil: "networkidle" });
    try {
      await page.waitForFunction(() => window.__heroPhone?.ready === true, null, { timeout: 30000 });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(150);
      return;
    } catch (error) {
      if (attempt === 1) throw error;
    }
  }
}

function crop(png, box) {
  const out = new PNG({ width: box.width, height: box.height });
  PNG.bitblt(png, out, box.x, box.y, box.width, box.height, 0, 0);
  return out;
}

function parseArgs(list) {
  const out = {};
  for (let i = 0; i < list.length; i++) {
    const key = list[i].replace(/^--/, "");
    const next = list[i + 1];
    if (next && !next.startsWith("--")) {
      out[key] = next;
      i++;
    } else {
      out[key] = "";
    }
  }
  return out;
}
