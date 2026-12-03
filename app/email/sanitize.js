// Makes HTML typed in the email composer safe to send: only simple formatting tags survive, scripts and event handlers never do,
// links must be http, https, mailto or tel, and only a short list of harmless style settings is kept. No outside packages.
const ALLOWED = new Set(["p", "br", "div", "span", "b", "strong", "i", "em", "u", "s", "strike", "del", "ul", "ol", "li", "a", "h1", "h2", "h3", "h4", "blockquote", "hr", "table", "thead", "tbody", "tr", "td", "th"]);
const VOID = new Set(["br", "hr"]);
const DROP_WITH_CONTENT = new Set(["script", "style", "iframe", "object", "embed", "noscript", "template", "svg", "math", "head", "title"]);
const MAX_HTML = 100 * 1024;

const escapeText = (t) => t.replace(/&(?!#?[A-Za-z0-9]{1,32};)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const decodeAttr = (v) => v.replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">");

const STYLE_RULES = {
  "text-align": /^(left|right|center|justify)$/i,
  "font-weight": /^(bold|normal|[1-9]00)$/i,
  "font-style": /^(italic|normal)$/i,
  "text-decoration": /^(underline|line-through|none)( (underline|line-through))?$/i,
  color: /^(#[0-9a-f]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i,
  "background-color": /^(#[0-9a-f]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i,
  "font-size": /^(\d{1,3}(\.\d{1,2})?(px|pt|em|%)|x-small|small|medium|large|x-large)$/i,
  "margin-left": /^\d{1,3}(px|pt|em)$/i,
};

function cleanStyle(value) {
  const kept = [];
  for (const part of decodeAttr(value).split(";")) {
    const at = part.indexOf(":");
    if (at < 1) continue;
    const prop = part.slice(0, at).trim().toLowerCase();
    const val = part.slice(at + 1).trim();
    if (STYLE_RULES[prop]?.test(val)) kept.push(`${prop}: ${val}`);
  }
  return kept.join("; ");
}

function cleanHref(value) {
  const href = decodeAttr(value).replace(/[\u0000-\u001f\u007f\s]+/g, "").slice(0, 2000);
  if (!/^(https?:\/\/|mailto:|tel:)/i.test(href)) return null;
  return href.replace(/"/g, "%22").replace(/</g, "%3C").replace(/>/g, "%3E").replace(/&/g, "&amp;");
}

function attributesOf(name, raw) {
  const out = [];
  for (const m of raw.matchAll(/([a-zA-Z][a-zA-Z0-9:-]*)\s*(?:=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g)) {
    const key = m[1].toLowerCase();
    const value = (m[2] ?? "").replace(/^["']|["']$/g, "");
    if (key === "href" && name === "a") {
      const href = cleanHref(value);
      if (href) out.push(`href="${href}"`);
    } else if (key === "style") {
      const style = cleanStyle(value);
      if (style) out.push(`style="${style}"`);
    }
  }
  return out.length ? ` ${out.join(" ")}` : "";
}

/** Returns safe HTML. Anything not on the allow-list is removed (scripts and styles with their content), and open tags are closed. */
export function sanitizeEmailHtml(input) {
  const s = String(input ?? "").slice(0, MAX_HTML);
  let out = "";
  let i = 0;
  const open = [];
  while (i < s.length) {
    const lt = s.indexOf("<", i);
    if (lt === -1) { out += escapeText(s.slice(i)); break; }
    out += escapeText(s.slice(i, lt));
    if (s.startsWith("<!--", lt)) {
      const end = s.indexOf("-->", lt + 4);
      i = end === -1 ? s.length : end + 3;
      continue;
    }
    const head = /^<(\/?)([a-zA-Z][a-zA-Z0-9]*)/.exec(s.slice(lt, lt + 40));
    if (!head) { out += "&lt;"; i = lt + 1; continue; }
    let j = lt + head[0].length;
    let quote = null;
    for (; j < s.length; j += 1) {
      const c = s[j];
      if (quote) { if (c === quote) quote = null; } else if (c === '"' || c === "'") quote = c; else if (c === ">") break;
    }
    if (j >= s.length) { out += "&lt;"; i = lt + 1; continue; }
    const closing = head[1] === "/";
    const name = head[2].toLowerCase();
    const raw = s.slice(lt + head[0].length, j);
    i = j + 1;
    if (DROP_WITH_CONTENT.has(name) && !closing) {
      const rest = s.slice(i);
      const end = new RegExp(`</${name}\\s*>`, "i").exec(rest);
      i = end ? i + end.index + end[0].length : s.length;
      continue;
    }
    if (!ALLOWED.has(name)) continue;
    if (VOID.has(name)) { if (!closing) out += `<${name}>`; continue; }
    if (closing) {
      const at = open.lastIndexOf(name);
      if (at === -1) continue;
      while (open.length > at) out += `</${open.pop()}>`;
      continue;
    }
    open.push(name);
    out += `<${name}${attributesOf(name, raw)}>`;
  }
  while (open.length) out += `</${open.pop()}>`;
  return out;
}

/** The words in some HTML, for checking that a message is not empty. */
export const textOf = (html) => String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/\s+/g, " ").trim();
