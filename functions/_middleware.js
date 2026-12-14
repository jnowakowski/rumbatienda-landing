export const CONTENT_SIGNAL = "search=yes, ai-train=yes, ai-input=yes";

const Q_RE = /^q\s*=\s*(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/i;

export function wantsMarkdown(request) {
  const accept = request.headers.get("accept");
  if (!accept) return false;

  let mdQ = -1;
  let htmlQ = -1;
  let textWildcardQ = -1;
  let starQ = -1;

  for (const rawPart of accept.split(",")) {
    const part = rawPart.trim();
    if (!part) continue;
    const segments = part.split(";").map((s) => s.trim());
    const type = segments[0].toLowerCase();
    let q = 1;
    let invalidQ = false;
    for (let i = 1; i < segments.length; i++) {
      if (/^q\s*=/i.test(segments[i])) {
        if (!Q_RE.test(segments[i])) {
          invalidQ = true;
        } else {
          q = Number(segments[i].split("=")[1].trim());
        }
      }
    }
    if (invalidQ) continue;

    if (type === "text/markdown") mdQ = Math.max(mdQ, q);
    else if (type === "text/html") htmlQ = Math.max(htmlQ, q);
    else if (type === "text/*") textWildcardQ = Math.max(textWildcardQ, q);
    else if (type === "*/*") starQ = Math.max(starQ, q);
  }

  const effectiveHtmlQ = htmlQ >= 0 ? htmlQ : textWildcardQ >= 0 ? textWildcardQ : starQ;
  const wildcardFallback = textWildcardQ >= 0 ? textWildcardQ : starQ;
  const effectiveMdQ = mdQ >= 0 ? mdQ : htmlQ === 0 && wildcardFallback > 0 ? wildcardFallback : -1;
  if (effectiveMdQ <= 0) return false;
  return effectiveMdQ >= effectiveHtmlQ;
}

export function appendVaryAccept(headers) {
  const existing = headers.get("vary");
  if (!existing) {
    headers.set("vary", "Accept");
    return;
  }
  const tokens = existing.split(",").map((v) => v.trim().toLowerCase());
  if (!tokens.includes("accept")) {
    headers.set("vary", `${existing}, Accept`);
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  const method = request.method.toUpperCase();
  const url = new URL(request.url);

  if ((method === "GET" || method === "HEAD") && url.pathname === "/" && wantsMarkdown(request) && env?.ASSETS) {
    try {
      const mdUrl = new URL("/llms-full.txt", url.origin);
      const mdRes = await env.ASSETS.fetch(new Request(mdUrl.toString(), { method: "GET" }));
      const mdType = (mdRes.headers.get("content-type") || "").toLowerCase();
      if (mdRes.status === 200 && !mdType.startsWith("text/html")) {
        const bodyText = await mdRes.text();
        const headers = new Headers();
        headers.set("content-type", "text/markdown; charset=utf-8");
        if (method === "HEAD") {
          headers.set("content-length", String(new TextEncoder().encode(bodyText).byteLength));
        }
        headers.set("vary", "Accept");
        headers.set("content-signal", CONTENT_SIGNAL);
        headers.set("x-content-type-options", "nosniff");
        headers.set("cache-control", "private, no-store");
        headers.set("cdn-cache-control", "no-store");
        return new Response(method === "HEAD" ? null : bodyText, { status: 200, headers });
      }
    } catch {
      // Never break the landing page if Markdown asset fetch fails; fall through to HTML.
    }
  }

  const res = await context.next();
  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  const isHtml = contentType.startsWith("text/html") || (res.status === 304 && url.pathname === "/");
  if ((res.status === 200 || res.status === 304) && isHtml) {
    const headers = new Headers(res.headers);
    appendVaryAccept(headers);
    headers.set("content-signal", CONTENT_SIGNAL);
    headers.set("cache-control", "private, no-store");
    headers.set("cdn-cache-control", "no-store");
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  }
  return res;
}
