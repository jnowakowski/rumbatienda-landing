#!/usr/bin/env node
/**
 * Generate public/llms-full.txt directly from public/index.html + public/llms.txt
 * so Rumba Experience's full Markdown dossier stays permanently in sync with the landing page.
 *
 * Usage:
 *   node scripts/generate-agent-markdown.mjs          # write public/llms-full.txt
 *   node scripts/generate-agent-markdown.mjs --check  # exit 1 if out of sync or contains banned chars
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const INDEX_PATH = path.join(ROOT, "public", "index.html");
const LLMS_PATH = path.join(ROOT, "public", "llms.txt");
const FULL_PATH = path.join(ROOT, "public", "llms-full.txt");

const NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  middot: "·",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
};

function decodeEntities(value) {
  return String(value || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-z]+);/gi, (full, name) => NAMED_ENTITIES[name.toLowerCase()] ?? full);
}

function stripHtmlAndSanitize(value) {
  return decodeEntities(value)
    .replace(/<[^>]+>/g, " ")
    .replace(/\u2014/g, ", ")
    .replace(/\u2013/g, ", ")
    .replace(/\u2197/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:!?)])/g, "$1")
    .trim();
}

function demoteHeadings(markdown) {
  return markdown
    .split("\n")
    .map((line) => (line.startsWith("#") ? `#${line}` : line))
    .join("\n");
}

export function extractTranslations(indexHtml) {
  const start = indexHtml.indexOf("const translations = {");
  if (start === -1) throw new Error("Could not locate translations object in public/index.html");
  const endMarker = "\n  const getValue =";
  const end = indexHtml.indexOf(endMarker, start);
  if (end === -1) throw new Error("Could not locate end of translations object in public/index.html");
  const snippet = indexHtml.slice(start, end);
  const sandbox = {};
  vm.runInNewContext(`${snippet}\nthis.__translations = translations;`, sandbox, { timeout: 1000 });
  if (!sandbox.__translations || !sandbox.__translations.en) {
    throw new Error("English translations missing in public/index.html");
  }
  return sandbox.__translations;
}

export function buildLlmsFull(indexHtml, llmsTxt) {
  const translations = extractTranslations(indexHtml);
  const { en, es, de, fr } = translations;
  const cleanLlms = llmsTxt.replace(/\u2014/g, ", ").replace(/\u2013/g, ", ").replace(/\u2197/g, "").trim();

  const lines = [
    "# Rumba Experience (rumbaexperience.co) | Full Markdown Dossier",
    "",
    `> ${stripHtmlAndSanitize(en.pageDescription)}`,
    "",
    "- Canonical URL: https://rumbaexperience.co/",
    "- Primary overview: https://rumbaexperience.co/llms.txt",
    "- Supported UI languages: English (default), Spanish (`?lang=es`), German (`?lang=de`), French (`?lang=fr`)",
    "",
    "## Hero & Positioning",
    `- Eyebrow: ${stripHtmlAndSanitize(en.hero.eyebrow)}`,
    `- Headline: ${stripHtmlAndSanitize(`${en.hero.line1} ${en.hero.line2} ${en.hero.line3}`)}`,
    `- Intro: ${stripHtmlAndSanitize(en.hero.intro)}`,
    `- Themes: ${[en.signals.night, en.signals.salsa, en.signals.feria, en.signals.dance].map(stripHtmlAndSanitize).join(" | ")}`,
    "",
    "## Three Ways Into Rumba",
    stripHtmlAndSanitize(en.routes.intro),
    "",
    `### 1. ${stripHtmlAndSanitize(en.routes.city.title)} (Weekly Colombia Events Guide)`,
    `- Status: ${stripHtmlAndSanitize(en.routes.city.status)}`,
    `- Description: ${stripHtmlAndSanitize(en.routes.city.description)}`,
    "- URL: https://rumba.rumbaexperience.co/",
    "",
    `### 2. ${stripHtmlAndSanitize(en.routes.trip.title)} (Feria de Cali 2026 Immersion)`,
    `- Status: ${stripHtmlAndSanitize(en.routes.trip.status)}`,
    `- Description: ${stripHtmlAndSanitize(en.routes.trip.description)}`,
    "- Trip overview: https://cali2026.rumbatienda.com/",
    "- Official Feria de Cali 2026 schedule tracker: https://cali2026.rumbatienda.com/program/",
    "",
    `### 3. ${stripHtmlAndSanitize(en.routes.shop.title)} (Rumba Tienda Colombia Shop)`,
    `- Status: ${stripHtmlAndSanitize(en.routes.shop.status)}`,
    `- Description: ${stripHtmlAndSanitize(en.routes.shop.description)}`,
    "- URL: https://tienda.rumbaexperience.co/",
    "",
    "## Manifesto & Colombian Dance Scene",
    `> ${stripHtmlAndSanitize(en.manifesto.quote)}`,
    "",
    stripHtmlAndSanitize(en.manifesto.note),
    "",
    `${stripHtmlAndSanitize(en.scene.intro)}`,
    `- Featured places: ${[en.scene.comuna13, en.scene.caliCenter, en.scene.cartagena, en.scene.santaMarta, en.scene.caliSalsa].map(stripHtmlAndSanitize).join(" | ")}`,
    "",
    "## Multilingual Taglines",
    `- Spanish: ${stripHtmlAndSanitize(es.pageDescription)}`,
    `- German: ${stripHtmlAndSanitize(de.pageDescription)}`,
    `- French: ${stripHtmlAndSanitize(fr.pageDescription)}`,
    "",
    "## Canonical Ecosystem",
    "- Brand Hub: https://rumbaexperience.co/",
    "- Colombia Weekly Dance Guide: https://rumba.rumbaexperience.co/",
    "- Feria de Cali 2026 Trip & Schedule: https://cali2026.rumbatienda.com/",
    "- Colombian Salsa Apparel Shop: https://tienda.rumbaexperience.co/",
    "- Swiss Sister Platform (Tumbao): https://tumbao.ch/",
    "- Swiss Salsa Shop (Tumbao Lade): https://lade.tumbao.ch/",
    "",
    "## Curated Summary (/llms.txt)",
    "",
    demoteHeadings(cleanLlms),
    "",
  ];

  return lines.join("\n").replace(/\u2014/g, ", ").replace(/\u2013/g, ", ").replace(/\u2197/g, "");
}

const isCli =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCli) {
  const indexHtml = fs.readFileSync(INDEX_PATH, "utf8");
  const llmsTxt = fs.readFileSync(LLMS_PATH, "utf8");
  for (const ch of ["\u2014", "\u2013", "\u2197"]) {
    if (llmsTxt.includes(ch)) {
      console.error(`Banned character U+${ch.charCodeAt(0).toString(16).toUpperCase()} found in public/llms.txt`);
      process.exit(1);
    }
  }
  const generated = buildLlmsFull(indexHtml, llmsTxt);
  for (const ch of ["\u2014", "\u2013", "\u2197"]) {
    if (generated.includes(ch)) {
      console.error(`Banned character U+${ch.charCodeAt(0).toString(16).toUpperCase()} found in generated llms-full.txt`);
      process.exit(1);
    }
  }

  if (process.argv.includes("--check")) {
    if (!fs.existsSync(FULL_PATH)) {
      console.error("Missing public/llms-full.txt; run node scripts/generate-agent-markdown.mjs");
      process.exit(1);
    }
    const existing = fs.readFileSync(FULL_PATH, "utf8");
    if (existing !== generated) {
      console.error("public/llms-full.txt is out of date; run node scripts/generate-agent-markdown.mjs");
      process.exit(1);
    }
    console.log("PASS: public/llms-full.txt matches public/index.html and public/llms.txt");
  } else {
    fs.writeFileSync(FULL_PATH, generated, "utf8");
    console.log(`Generated ${FULL_PATH} (${Buffer.byteLength(generated, "utf8")} bytes)`);
  }
}
