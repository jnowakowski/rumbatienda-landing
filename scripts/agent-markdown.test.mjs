import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { CONTENT_SIGNAL, onRequest, wantsMarkdown } from "../functions/_middleware.js";
import { buildLlmsFull } from "./generate-agent-markdown.mjs";

test("wantsMarkdown follows RFC 9110 Accept quality including */* and text/* fallbacks", () => {
  const req = (accept) =>
    new Request("https://rumbaexperience.co/", accept ? { headers: { Accept: accept } } : {});
  assert.equal(wantsMarkdown(req("text/markdown")), true);
  assert.equal(wantsMarkdown(req("text/markdown, text/html")), true);
  assert.equal(wantsMarkdown(req("text/markdown;q=0.9, text/html;q=0.8")), true);
  assert.equal(wantsMarkdown(req("text/markdown, */*;q=0.1")), true);
  assert.equal(wantsMarkdown(req("text/html;q=0, */*;q=1")), true);
  assert.equal(wantsMarkdown(req("application/xhtml+xml, text/markdown;q=0.8, text/html;q=0")), true);
  assert.equal(wantsMarkdown(req("text/markdown;q=0.8, */*")), false);
  assert.equal(wantsMarkdown(req("text/markdown;q=0.1, */*;q=0.9")), false);
  assert.equal(wantsMarkdown(req("text/html, text/markdown;q=0.5")), false);
  assert.equal(wantsMarkdown(req("text/markdown;q=0.2, text/*;q=0.9")), false);
  assert.equal(wantsMarkdown(req("text/markdown;q=0")), false);
  assert.equal(wantsMarkdown(req("text/markdown;q=0.1234")), false);
  assert.equal(wantsMarkdown(req("text/markdownx, */*")), false);
  assert.equal(wantsMarkdown(req("*/*")), false);
});

test("public/llms-full.txt matches public/index.html, has single H1, and contains no banned characters", () => {
  const indexHtml = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const llmsTxt = fs.readFileSync(new URL("../public/llms.txt", import.meta.url), "utf8");
  const llmsFull = fs.readFileSync(new URL("../public/llms-full.txt", import.meta.url), "utf8");
  assert.equal(llmsFull, buildLlmsFull(indexHtml, llmsTxt));
  assert.equal(llmsFull.split("\n").filter((l) => l.startsWith("# ")).length, 1);
  for (const ch of ["\u2014", "\u2013", "\u2197"]) {
    assert.equal(llmsTxt.includes(ch), false);
    assert.equal(llmsFull.includes(ch), false);
  }
  assert.match(llmsFull, /rumba\.rumbaexperience\.co/);
  assert.match(llmsFull, /cali2026\.rumbatienda\.com/);
  assert.match(llmsFull, /tienda\.rumbaexperience\.co/);
});

test("public/index.html has English SSR defaults, valid JSON-LD, owned OG assets, no Matomo, and no banned chars", () => {
  const indexHtml = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  for (const ch of ["\u2014", "\u2013", "\u2197"]) {
    assert.equal(indexHtml.includes(ch), false, `Unexpected banned character ${JSON.stringify(ch)} in public/index.html`);
  }
  assert.match(indexHtml, /<html lang="en">/);
  assert.match(indexHtml, /<link rel="canonical" href="https:\/\/rumbaexperience\.co\/" \/>/);
  assert.match(indexHtml, /property="og:image" content="https:\/\/rumbaexperience\.co\/images\/og-rumba\.jpg"/);
  assert.equal(fs.existsSync(new URL("../public/images/og-rumba.jpg", import.meta.url)), true);
  assert.equal(fs.existsSync(new URL("../public/images/rumba-logo.png", import.meta.url)), true);
  assert.equal(/matomo/i.test(indexHtml), false);
  assert.match(indexHtml, /availableLanguages\.includes\(language\) \? language : 'en'/);

  const jsonLdMatch = indexHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(jsonLdMatch, "JSON-LD script missing");
  const jsonLd = JSON.parse(jsonLdMatch[1]);
  assert.equal(jsonLd["@context"], "https://schema.org");
  const org = jsonLd["@graph"].find((node) => node["@type"] === "Organization");
  const site = jsonLd["@graph"].find((node) => node["@type"] === "WebSite");
  assert.ok(org, "Organization JSON-LD missing");
  assert.ok(site, "WebSite JSON-LD missing");
  assert.deepEqual(org.sameAs, ["https://www.instagram.com/rumbaexperience/"]);
  assert.equal(org.logo, "https://rumbaexperience.co/images/rumba-logo.png");
  assert.equal(org.image, "https://rumbaexperience.co/images/og-rumba.jpg");
});

test("middleware serves /llms-full.txt on Accept: text/markdown, falls back on error, and keeps HTML unpoisoned", async () => {
  const llmsFull = "# Rumba Experience\n";
  const env = {
    ASSETS: {
      async fetch(req) {
        const u = new URL(req.url);
        if (u.pathname === "/llms-full.txt") {
          return new Response(llmsFull, { status: 200, headers: { "content-type": "text/markdown" } });
        }
        return new Response("Not found", { status: 404 });
      },
    },
  };

  const mdRes = await onRequest({
    request: new Request("https://rumbaexperience.co/", { headers: { Accept: "text/markdown" } }),
    env,
    next: async () => new Response("<html></html>", { headers: { "content-type": "text/html" } }),
  });
  assert.equal(mdRes.status, 200);
  assert.equal(mdRes.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.equal(mdRes.headers.get("vary"), "Accept");
  assert.equal(mdRes.headers.get("content-signal"), CONTENT_SIGNAL);
  assert.equal(mdRes.headers.get("x-content-type-options"), "nosniff");
  assert.equal(mdRes.headers.get("cache-control"), "private, no-store");
  assert.equal(mdRes.headers.get("cdn-cache-control"), "no-store");
  assert.equal(await mdRes.text(), llmsFull);

  const headRes = await onRequest({
    request: new Request("https://rumbaexperience.co/", { method: "HEAD", headers: { Accept: "text/markdown" } }),
    env,
    next: async () => new Response("<html></html>", { headers: { "content-type": "text/html" } }),
  });
  assert.equal(headRes.status, 200);
  assert.equal(headRes.headers.get("content-length"), String(Buffer.byteLength(llmsFull, "utf8")));
  assert.equal(await headRes.text(), "");

  // Asset fetch throw falls back cleanly to HTML instead of 1101
  const errorFallback = await onRequest({
    request: new Request("https://rumbaexperience.co/", { headers: { Accept: "text/markdown" } }),
    env: { ASSETS: { async fetch() { throw new Error("boom"); } } },
    next: async () => new Response("<html>ok</html>", { status: 200, headers: { "content-type": "text/html" } }),
  });
  assert.equal(errorFallback.status, 200);
  assert.equal(await errorFallback.text(), "<html>ok</html>");

  const htmlRes = await onRequest({
    request: new Request("https://rumbaexperience.co/", { headers: { Accept: "text/html" } }),
    env,
    next: async () => new Response("<html></html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8", vary: "Accept-Encoding" } }),
  });
  assert.equal(htmlRes.status, 200);
  assert.equal(htmlRes.headers.get("vary"), "Accept-Encoding, Accept");
  assert.equal(htmlRes.headers.get("content-signal"), CONTENT_SIGNAL);
  assert.equal(htmlRes.headers.get("cache-control"), "private, no-store");
  assert.equal(htmlRes.headers.get("cdn-cache-control"), "no-store");

  // Unexpected HTML error page from ASSETS fetch falls back safely instead of serving HTML as text/markdown
  const badAssetType = await onRequest({
    request: new Request("https://rumbaexperience.co/", { headers: { Accept: "text/markdown" } }),
    env: { ASSETS: { async fetch() { return new Response("<html>err</html>", { status: 200, headers: { "content-type": "text/html" } }); } } },
    next: async () => new Response("<html>ok</html>", { status: 200, headers: { "content-type": "text/html" } }),
  });
  assert.equal(badAssetType.status, 200);
  assert.equal(badAssetType.headers.get("content-type"), "text/html");
  assert.equal(badAssetType.headers.get("cache-control"), "private, no-store");
});
