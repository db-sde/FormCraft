import { EXIT_MATCH_JS } from "./exit-intent";

/**
 * The embed SDK (master spec F-24): one script, served from this app,
 * that turns `<div data-haikuform="slug">` elements on another site into
 * an inline form, a popup, a slide-in, a side tab, a full-page overlay
 * or a button — opened by a click, after a delay, or on scroll — and
 * exposes `Haikuform.open(slug)` / `Haikuform.close()`.
 *
 * Snippets pasted before the rename (5 Dec 2026) used `data-formcraft`
 * and `window.FormCraft`; both still work, so no customer's site breaks.
 *
 * Safety: the script only ever frames this app's own `/f/<slug>` pages
 * (the slug is checked against the slug pattern, the origin is the
 * script's own), puts its launcher in a shadow root with inline styles
 * so the host page can't restyle it, and adds no globals besides
 * `Haikuform` (and its old name, `FormCraft`). The form page itself
 * keeps its own CSP. Overlays are
 * dialogs: Escape and the close button close them, focus moves in and
 * returns to where it was, and the page behind doesn't scroll.
 *
 * Analytics: one impression per embed per page load and one open per
 * overlay per page load, sent as beacons with a random page-view id the
 * server dedupes on. Automatic opens (delay, scroll) happen at most once
 * per browser session per form, so visitors aren't nagged. `data-source`
 * (the WordPress plugin sends "wordpress", P1 spec 6) tags those events.
 *
 * Exit intent (P3 spec 52): `data-trigger="exit"` opens a popup, slide-in
 * or full-screen overlay as the visitor is about to leave: the pointer
 * leaving through the top on a computer, a quick scroll back up or a
 * time on the page on a phone. Its settings come from the form
 * (`/api/embed/config/<slug>`); `data-exit-mobile`, `data-exit-time`,
 * `data-min-time`, `data-min-scroll`, `data-cap`, `data-consent`,
 * `data-pages` and `data-exclude` override them. How often it showed is
 * kept in this site's own storage (`hk_exit_<slug>`: timestamps, a count
 * and whether this browser answered), and with "Ask for consent first",
 * not even read until the site calls `Haikuform.consent(true)`. One exit
 * popup per page; never while another is open, and never on a closed
 * form or one this browser has answered.
 *
 * Hidden fields: `data-hidden` (a JSON object of name → value) and
 * `data-page-details` (this page's address, title and UTM values) go on
 * the form's link; the form keeps only the hidden fields it declares.
 * `data-launcher="off"` leaves out the button of a popup or slide-in
 * that opens by itself (P3 spec 52).
 * `data-height` fixes an inline form's height in pixels instead of
 * letting it grow.
 */

export const EMBED_MODES = [
  "inline",
  "popup",
  "slide-in",
  "side-tab",
  "full-page",
  "button",
] as const;
export type EmbedSdkMode = (typeof EMBED_MODES)[number];

export const EMBED_MODE_LABEL: Record<EmbedSdkMode, string> = {
  inline: "Inline",
  popup: "Popup",
  "slide-in": "Slide-in",
  "side-tab": "Side tab",
  // Not "Full page": that's the plain iframe tab beside it (QA FC15-55).
  "full-page": "Full-screen overlay",
  button: "Button",
};

/** Modes that open on their own (a delay or scrolling), not only on a click. */
export const AUTO_OPEN_MODES: readonly EmbedSdkMode[] = [
  "popup",
  "slide-in",
  "full-page",
];

export type EmbedTrigger =
  | { kind: "click" }
  | { kind: "delay"; seconds: number }
  | { kind: "scroll"; percent: number }
  /** About to leave (P3 spec 52); the settings are saved on the form. */
  | { kind: "exit" };

export function triggerAttribute(trigger: EmbedTrigger): string {
  if (trigger.kind === "exit") return "exit";
  if (trigger.kind === "delay") return `delay:${trigger.seconds}`;
  if (trigger.kind === "scroll") return `scroll:${trigger.percent}`;
  return "click";
}

/** Reads `data-trigger`; anything malformed is a click. */
export function parseTrigger(raw: string | null | undefined): EmbedTrigger {
  if (raw === "exit") return { kind: "exit" };
  const m = /^(delay|scroll):(\d{1,3})$/.exec(raw ?? "");
  if (!m) return { kind: "click" };
  const n = Number(m[2]);
  if (m[1] === "delay") return { kind: "delay", seconds: Math.min(Math.max(n, 0), 120) };
  return { kind: "scroll", percent: Math.min(Math.max(n, 1), 100) };
}

const escapeAttribute = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/** Names the SDK never passes as hidden fields: the form page's own. */
export const RESERVED_HIDDEN_NAMES = ["embed", "theme", "preview", "lang", "v"];

/** Hidden-field values for `data-hidden`: well-formed names only (as a
 * form's hidden fields are), strings up to 500 characters, at most 20. */
export function hiddenAttribute(values: Record<string, string>): string | null {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(values)) {
    if (Object.keys(out).length >= 20) break;
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(name)) continue;
    if (RESERVED_HIDDEN_NAMES.includes(name) || name.startsWith("fc_")) continue;
    if (typeof value !== "string") continue;
    out[name] = value.slice(0, 500);
  }
  return Object.keys(out).length > 0 ? JSON.stringify(out) : null;
}

/** The HTML a creator pastes for an SDK embed. */
export function buildSdkSnippet(options: {
  origin: string;
  slug: string;
  mode: EmbedSdkMode;
  trigger?: EmbedTrigger;
  label?: string;
  color?: string;
  /** A link theme's id (F-66). */
  theme?: string;
  /** Where the embed lives, for embed analytics ("wordpress"). */
  source?: string;
  /** White-label (P1 spec 3): `data-form` and `/embed.js`, no brand. */
  neutral?: boolean;
}): string {
  const attrs = [
    `${options.neutral ? "data-form" : "data-haikuform"}="${escapeAttribute(options.slug)}"`,
    `data-mode="${options.mode}"`,
  ];
  if (AUTO_OPEN_MODES.includes(options.mode) && options.trigger) {
    attrs.push(`data-trigger="${triggerAttribute(options.trigger)}"`);
  }
  if (options.mode !== "inline" && options.label) {
    attrs.push(`data-label="${escapeAttribute(options.label.slice(0, 40))}"`);
  }
  if (options.color && /^#[0-9a-fA-F]{6}$/.test(options.color)) {
    attrs.push(`data-color="${options.color}"`);
  }
  if (options.theme && /^[a-z0-9][a-z0-9-]{0,39}$/.test(options.theme)) {
    attrs.push(`data-theme="${options.theme}"`);
  }
  if (options.source && /^[a-z]{1,20}$/.test(options.source)) {
    attrs.push(`data-source="${options.source}"`);
  }
  return [
    `<div ${attrs.join(" ")}></div>`,
    `<script src="${escapeAttribute(options.origin)}${options.neutral ? "/embed.js" : "/api/embed/sdk.js"}" async></script>`,
  ].join("\n");
}

/** The SDK itself, as served at /api/embed/sdk.js. Plain ES5 so it runs
 * on any site. */
export const EMBED_SDK_SOURCE = String.raw`(function () {
  if ((window.Haikuform && window.Haikuform.__v) || (window.FormCraft && window.FormCraft.__v)) return;
  var script = document.currentScript;
  var origin = script ? new URL(script.src).origin : "";
  var SLUG = /^[a-z0-9][a-z0-9-]{0,80}$/;
  var COLOR = /^#[0-9a-fA-F]{6}$/;
  var THEME = /^[a-z0-9][a-z0-9-]{0,39}$/;
  var SOURCE = /^[a-z]{1,20}$/;
  var HIDDEN_NAME = /^[a-z][a-z0-9_]{0,39}$/;
  var RESERVED = { embed: 1, theme: 1, preview: 1, lang: 1, v: 1 };
  var UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];
  // A link theme per form (data-theme, F-66); only a well-formed id is
  // passed on, and the form decides whether it's one of its own.
  var themes = {};
  // Per form: where the embed came from (data-source) and the hidden
  // values its link carries (data-hidden, data-page-details).
  var sources = {};
  var extras = {};
  var pageview = Math.random().toString(36).slice(2) + Date.now().toString(36);
  var sent = {};
  var open = null;

  function beacon(slug, event, mode, trigger, device) {
    var key = slug + ":" + event + ":" + mode;
    if (sent[key]) return;
    sent[key] = true;
    var data = { slug: slug, event: event, mode: mode, trigger: trigger, pageview: pageview };
    if (device) data.device = device;
    if (sources[slug]) data.source = sources[slug];
    var body = JSON.stringify(data);
    try {
      if (navigator.sendBeacon) navigator.sendBeacon(origin + "/api/embed/events", body);
      else fetch(origin + "/api/embed/events", { method: "POST", body: body, keepalive: true, mode: "no-cors" });
    } catch (e) {}
  }

  // Meta's browser and click ids on this page, for the form's server
  // events (Formflow features, stage 3): the frame can't read this
  // site's cookies. Used only when the form sends to Meta.
  function metaIds() {
    try {
      var out = "", m, c = document.cookie;
      m = c.match(/(?:^|; )_fbp=([^;]+)/);
      if (m) out += "&fc_fbp=" + encodeURIComponent(decodeURIComponent(m[1]));
      m = c.match(/(?:^|; )_fbc=([^;]+)/);
      if (m) out += "&fc_fbc=" + encodeURIComponent(decodeURIComponent(m[1]));
      m = location.search.match(/[?&]fbclid=([^&#]+)/);
      if (m) out += "&fc_fbclid=" + encodeURIComponent(decodeURIComponent(m[1]));
      return out;
    } catch (e) {
      return "";
    }
  }

  // The query string for an embed's hidden values: data-hidden's pairs,
  // then (data-page-details) this page's address, title and UTM values.
  function hiddenQuery(el) {
    var out = "", seen = {}, n = 0;
    function add(name, value) {
      if (n >= 20 || seen[name] || !HIDDEN_NAME.test(name) || RESERVED[name] || name.indexOf("fc_") === 0) return;
      if (typeof value !== "string" || value === "") return;
      seen[name] = true;
      n++;
      out += "&" + name + "=" + encodeURIComponent(value.slice(0, 500));
    }
    try {
      var given = JSON.parse(el.getAttribute("data-hidden") || "{}");
      if (given && typeof given === "object") for (var k in given) if (Object.prototype.hasOwnProperty.call(given, k)) add(k, given[k]);
    } catch (e) {}
    if (el.getAttribute("data-page-details") === "1") {
      add("page_url", location.href.split("#")[0]);
      add("page_title", document.title);
      try {
        var params = new URLSearchParams(location.search);
        for (var i = 0; i < UTM.length; i++) add(UTM[i], params.get(UTM[i]) || "");
      } catch (e) {}
    }
    return out;
  }

  function frame(slug, title) {
    var f = document.createElement("iframe");
    f.src = origin + "/f/" + slug + "?embed=1" + (themes[slug] ? "&theme=" + themes[slug] : "") + (extras[slug] || "") + metaIds();
    f.title = title || "Form";
    // Video and audio answers (roadmap #21) record inside the frame.
    f.setAttribute("allow", "clipboard-write; microphone; camera");
    f.setAttribute("data-haikuform-frame", slug);
    return f;
  }

  // Inline embeds grow with the form (it reports its height).
  window.addEventListener("message", function (e) {
    var d = e.data;
    var type = d && typeof d.type === "string" ? d.type.replace(/^formcraft:/, "haikuform:") : "";
    if (type === "haikuform:escape" && open && open.frame.contentWindow === e.source) {
      close();
      return;
    }
    // A response sent from one of this script's frames: that form's exit
    // popup won't open on this page (or, after "Stop after they submit",
    // in this browser), and an exit popup's response is counted.
    if (type === "haikuform:submitted" && e.origin === origin) {
      var from = frameSlug(e.source);
      if (!from) return;
      submitted[from] = true;
      if (from === exitSlug && exitConfig) writeExit(from, { submitted: true });
      if (open && open.frame.contentWindow === e.source && open.trigger === "exit") beacon(from, "submit", open.mode, "exit", open.device);
      return;
    }
    // An ending's redirect (P1 spec 17): the form asks, the page goes.
    // Only from a frame this script made, only to an http(s) address;
    // a popup closes first.
    if (type === "haikuform:redirect" && e.origin === origin && typeof d.url === "string" && /^https?:\/\//i.test(d.url)) {
      var ours = open && open.frame.contentWindow === e.source;
      var inline = document.querySelectorAll("iframe[data-haikuform-inline]");
      for (var j = 0; !ours && j < inline.length; j++) if (inline[j].contentWindow === e.source) ours = true;
      if (!ours) return;
      if (open) close();
      window.location.href = d.url;
      return;
    }
    if (type !== "haikuform:height" || typeof d.height !== "number" || !isFinite(d.height)) return;
    var frames = document.querySelectorAll("iframe[data-haikuform-inline]:not([data-haikuform-fixed])");
    for (var i = 0; i < frames.length; i++) {
      if (frames[i].contentWindow === e.source) {
        frames[i].style.height = Math.min(Math.max(d.height, 200), 20000) + "px";
      }
    }
  });

  function close() {
    if (!open) return;
    open.host.remove();
    document.documentElement.style.overflow = open.overflow;
    document.removeEventListener("keydown", onKey, true);
    if (open.last && open.last.focus) open.last.focus();
    open = null;
  }
  function onKey(e) {
    if (e.key === "Escape") close();
    if (e.key === "Tab" && open) {
      // Keep focus inside the dialog: the close button and the form.
      var items = [open.closeButton, open.frame];
      var active = open.root.activeElement || document.activeElement;
      var i = items.indexOf(active);
      if (e.shiftKey && i <= 0) { e.preventDefault(); items[items.length - 1].focus(); }
      else if (!e.shiftKey && i === items.length - 1) { e.preventDefault(); items[0].focus(); }
    }
  }

  function openForm(slug, options) {
    options = options || {};
    if (!SLUG.test(slug || "")) return;
    var mode = options.mode === "slide-in" || options.mode === "full-page" ? options.mode : "popup";
    if (open) close();
    var host = document.createElement("div");
    host.setAttribute("data-haikuform-overlay", slug);
    var root = host.attachShadow({ mode: "open" });
    var overflow = document.documentElement.style.overflow;
    var full = mode === "full-page";
    var slide = mode === "slide-in";
    var shade = document.createElement("div");
    shade.setAttribute("style", slide
      ? "position:fixed;right:16px;bottom:16px;z-index:2147483001;width:min(400px,calc(100vw - 32px));height:min(620px,calc(100vh - 32px));"
      : "position:fixed;inset:0;z-index:2147483001;background:" + (full ? "#fff" : "rgba(20,16,12,.55)") + ";display:flex;align-items:center;justify-content:center;padding:" + (full ? "0" : "16px") + ";");
    if (!slide) document.documentElement.style.overflow = "hidden";
    var box = document.createElement("div");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", slide ? "false" : "true");
    box.setAttribute("aria-label", options.title || "Form");
    box.setAttribute("style", "position:relative;background:#fff;overflow:hidden;" + (full ? "width:100%;height:100%;" : slide ? "width:100%;height:100%;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.25);" : "width:100%;max-width:720px;height:min(90vh,760px);border-radius:14px;"));
    var x = document.createElement("button");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    x.textContent = "×";
    // 44px: big enough to tap on a phone (P1 spec 6, wp-m1).
    x.setAttribute("style", "position:absolute;top:6px;right:8px;z-index:1;width:44px;height:44px;border:0;border-radius:999px;background:rgba(0,0,0,.06);font:26px/1 system-ui,sans-serif;cursor:pointer;");
    x.addEventListener("click", close);
    var f = frame(slug, options.title);
    f.setAttribute("style", "width:100%;height:100%;border:0;");
    box.appendChild(x);
    box.appendChild(f);
    shade.appendChild(box);
    if (!slide && !full) shade.addEventListener("click", function (e) { if (e.target === shade) close(); });
    root.appendChild(shade);
    document.body.appendChild(host);
    open = { host: host, root: root, overflow: overflow, last: document.activeElement, closeButton: x, frame: f, slug: slug, mode: mode, trigger: options.trigger || "api", device: options.device };
    document.addEventListener("keydown", onKey, true);
    x.focus();
    beacon(slug, "open", mode, options.trigger || "api", options.device);
  }

  function launcher(el, slug, mode, label, color, opensAs) {
    var host = document.createElement("div");
    var root = host.attachShadow({ mode: "open" });
    var b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    var tab = mode === "side-tab";
    var floating = mode === "popup" || mode === "slide-in";
    b.setAttribute("style",
      (tab ? "position:fixed;right:0;top:50%;transform:translateY(-50%) rotate(-90deg);transform-origin:bottom right;border-radius:8px 8px 0 0;padding:10px 16px;z-index:2147483000;"
        : floating ? "position:fixed;right:20px;bottom:20px;border-radius:999px;padding:14px 22px;z-index:2147483000;box-shadow:0 6px 20px rgba(0,0,0,.2);"
        : "border-radius:8px;padding:12px 20px;") +
      "background:" + color + ";color:#fff;border:0;font:600 15px system-ui,sans-serif;cursor:pointer;");
    b.addEventListener("click", function () {
      openForm(slug, { mode: opensAs, title: label, trigger: "click" });
    });
    root.appendChild(b);
    if (tab || floating) document.body.appendChild(host);
    else el.appendChild(host);
  }

  function autoOpen(slug, mode, trigger, title) {
    var key = "haikuform:auto:" + slug;
    try { if (sessionStorage.getItem(key) || sessionStorage.getItem("formcraft:auto:" + slug)) return; } catch (e) {}
    function go(kind) {
      try { sessionStorage.setItem(key, "1"); } catch (e) {}
      openForm(slug, { mode: mode, title: title, trigger: kind });
    }
    var m = /^(delay|scroll):(\d{1,3})$/.exec(trigger || "");
    if (!m) return;
    var n = Number(m[2]);
    if (m[1] === "delay") { setTimeout(function () { go("delay"); }, Math.min(n, 120) * 1000); return; }
    var target = Math.min(Math.max(n, 1), 100) / 100;
    function onScroll() {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      if (max <= 0 || window.scrollY / max >= target) {
        window.removeEventListener("scroll", onScroll);
        go("scroll");
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  // Exit intent (P3 spec 52).
  var EXIT_KEY = "hk_exit_";
  var EXIT_CAP_DAYS = { "1d": 1, "7d": 7, "30d": 30 };
  var EXIT_RULE = /^[\/*][^\s?#,]{0,199}$/;
  var exitSlug = null;
  var exitConfig = null;
  var consented = false;
  var waitingConsent = null;
  var submitted = {};
  var shownThisView = false;
  // "Wait before it can show" counts time on the page, from here.
  var pageStart = Date.now();
${EXIT_MATCH_JS}
  // The frame a message came from: an inline form, or the open overlay.
  function frameSlug(source) {
    var frames = document.querySelectorAll("iframe[data-haikuform-frame]");
    for (var i = 0; i < frames.length; i++) if (frames[i].contentWindow === source) return frames[i].getAttribute("data-haikuform-frame");
    return open && open.frame.contentWindow === source ? open.slug : null;
  }
  function storageAllowed() {
    return !!exitConfig && (!exitConfig.consent_required || consented);
  }
  // This browser's record for a form: {} when there's none, null when
  // storage can't be used (some private modes).
  function readExit(slug) {
    try {
      var v = JSON.parse(localStorage.getItem(EXIT_KEY + slug) || "{}");
      return v && typeof v === "object" ? v : {};
    } catch (e) {
      return null;
    }
  }
  function writeExit(slug, change) {
    if (!storageAllowed()) return;
    try {
      var v = readExit(slug) || {};
      for (var k in change) v[k] = change[k];
      localStorage.setItem(EXIT_KEY + slug, JSON.stringify(v));
    } catch (e) {}
  }
  function capAllows(slug, c) {
    var v = readExit(slug);
    if (v === null) return !shownThisView;
    if (c.stop_after_submit && v.submitted) return false;
    if (c.cap === "always") return true;
    if (c.cap === "visit") {
      try { return !sessionStorage.getItem(EXIT_KEY + slug); } catch (e) { return !shownThisView; }
    }
    if (c.cap === "once") return !v.count;
    var days = EXIT_CAP_DAYS[c.cap] || 7;
    return !(typeof v.last === "number" && Date.now() - v.last < days * 86400000);
  }
  function noteShown(slug, c) {
    shownThisView = true;
    var v = readExit(slug) || {};
    writeExit(slug, { last: Date.now(), count: (typeof v.count === "number" ? v.count : 0) + 1 });
    if (c.cap === "visit" && storageAllowed()) {
      try { sessionStorage.setItem(EXIT_KEY + slug, "1"); } catch (e) {}
    }
  }
  function exitRules(value) {
    var out = [], parts = String(value).split(",");
    for (var i = 0; i < parts.length && out.length < 20; i++) {
      var r = parts[i].replace(/^\s+|\s+$/g, "");
      if (EXIT_RULE.test(r)) out.push(r);
    }
    return out;
  }
  // The embed's own attributes, over the form's saved settings.
  function exitAttrs(el) {
    var o = {}, v;
    v = el.getAttribute("data-exit-mobile") || "";
    if (/^(scroll-up|time|both|off)$/.test(v)) o.mobile = v;
    v = el.getAttribute("data-exit-time") || "";
    if (/^\d{1,3}$/.test(v)) o.mobile_time_s = Math.min(Math.max(Number(v), 10), 300);
    v = el.getAttribute("data-min-time") || "";
    if (/^\d{1,2}$/.test(v)) o.min_time_s = Math.min(Number(v), 60);
    v = el.getAttribute("data-min-scroll") || "";
    if (/^\d{1,2}$/.test(v)) o.min_scroll_pct = Math.min(Number(v), 90);
    v = el.getAttribute("data-cap") || "";
    if (/^(visit|1d|7d|30d|once|always)$/.test(v)) o.cap = v;
    v = el.getAttribute("data-consent");
    if (v === "1" || v === "0") o.consent_required = v === "1";
    v = el.getAttribute("data-pages");
    if (v !== null) o.include = exitRules(v);
    v = el.getAttribute("data-exclude");
    if (v !== null) o.exclude = exitRules(v);
    return o;
  }

  function exitIntent(el, slug, mode, label, color, quiet) {
    if (exitSlug) {
      if (window.console && console.warn) console.warn("Only one exit-intent popup opens per page: " + slug + " won't.");
      return;
    }
    exitSlug = slug;
    var attrs = exitAttrs(el);
    fetch(origin + "/api/embed/config/" + slug, { credentials: "omit" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (cfg) {
        if (!cfg || typeof cfg !== "object") return;
        // Not on the plan: a button that opens on a click instead.
        if (!cfg.exit) {
          if (mode === "full-page" && !quiet) launcher(el, slug, "button", label, color, "full-page");
          return;
        }
        if (cfg.status !== "live") return;
        var c = {}, k;
        for (k in cfg.exit) c[k] = cfg.exit[k];
        for (k in attrs) c[k] = attrs[k];
        exitConfig = c;
        var begin = function () { watchExit(slug, mode, label, c); };
        if (c.consent_required && !consented) waitingConsent = begin;
        else begin();
      })
      .catch(function () {});
  }

  function watchExit(slug, mode, title, c) {
    var fired = false, coarse = false, deepest = 0;
    try { coarse = window.matchMedia("(pointer: coarse)").matches; } catch (e) {}
    var device = coarse ? "phone" : "computer";
    function depth() {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var d = max > 0 ? window.scrollY / max : 1;
      if (d > deepest) deepest = d;
      return deepest;
    }
    function fire() {
      if (fired || open || submitted[slug]) return;
      if (Date.now() - pageStart < c.min_time_s * 1000 || depth() * 100 < c.min_scroll_pct) return;
      // Checked as it happens, so a single-page app's new route counts.
      if (!exitPageAllowed(c, location.pathname)) return;
      fired = true;
      if (!capAllows(slug, c)) return;
      noteShown(slug, c);
      openForm(slug, { mode: mode, title: title, trigger: "exit", device: device });
    }
    if (!coarse) {
      // Leaving the window through the top edge: the tabs, the address
      // bar, the close button. Sides and bottom are scrollbars and docks.
      document.addEventListener("mouseout", function (e) {
        if (e.relatedTarget || e.toElement || e.clientY > 0) return;
        fire();
      });
      return;
    }
    if (c.mobile === "scroll-up" || c.mobile === "both") {
      var samples = [];
      window.addEventListener("scroll", function () {
        var y = window.scrollY, now = Date.now();
        samples.push({ t: now, y: y });
        while (samples.length && now - samples[0].t > 400) samples.shift();
        if (depth() < 0.3) return;
        var top = y;
        for (var i = 0; i < samples.length; i++) if (samples[i].y > top) top = samples[i].y;
        if (top - y >= window.innerHeight * 0.25) fire();
      }, { passive: true });
    }
    if (c.mobile === "time" || c.mobile === "both") {
      var seen = 0;
      var timer = setInterval(function () {
        if (fired) { clearInterval(timer); return; }
        if (document.visibilityState !== "hidden") seen++;
        if (seen >= c.mobile_time_s) fire();
      }, 1000);
    }
  }

  function mount(el) {
    if (el.getAttribute("data-haikuform-mounted") || el.getAttribute("data-formcraft-mounted")) return;
    var slug = el.getAttribute("data-haikuform") || el.getAttribute("data-formcraft") || "";
    if (!SLUG.test(slug)) return;
    el.setAttribute("data-haikuform-mounted", "1");
    var theme = el.getAttribute("data-theme") || "";
    if (THEME.test(theme)) themes[slug] = theme;
    var source = el.getAttribute("data-source") || "";
    if (SOURCE.test(source)) sources[slug] = source;
    extras[slug] = hiddenQuery(el);
    var mode = el.getAttribute("data-mode") || "inline";
    var label = (el.getAttribute("data-label") || "Open form").slice(0, 40);
    var color = el.getAttribute("data-color");
    if (!COLOR.test(color || "")) color = "#1f1f1f";
    var trigger = el.getAttribute("data-trigger") || "click";
    // No button of its own, for a form that only opens by itself (the
    // WordPress plugin's site-wide exit popup, P3 spec 52).
    var quiet = el.getAttribute("data-launcher") === "off" && trigger !== "click";
    if (mode === "inline") {
      var f = frame(slug, label);
      f.setAttribute("data-haikuform-inline", "1");
      var fixed = /^\d{3,4}$/.test(el.getAttribute("data-height") || "") ? Math.min(Math.max(Number(el.getAttribute("data-height")), 200), 4000) : 0;
      if (fixed) f.setAttribute("data-haikuform-fixed", "1");
      f.setAttribute("style", "width:100%;max-width:100%;height:" + (fixed || 600) + "px;border:0;border-radius:12px;display:block;");
      el.appendChild(f);
    } else if (mode === "full-page" && trigger === "click") {
      launcher(el, slug, "button", label, color, "full-page");
    } else if (mode === "popup" || mode === "slide-in" || mode === "side-tab" || mode === "button" || mode === "full-page") {
      if (mode !== "full-page" && !(quiet && (mode === "popup" || mode === "slide-in"))) launcher(el, slug, mode, label, color, mode === "side-tab" ? "slide-in" : mode === "button" ? "popup" : mode);
      if (mode === "popup" || mode === "slide-in" || mode === "full-page") {
        if (trigger === "exit") exitIntent(el, slug, mode, label, color, quiet);
        else autoOpen(slug, mode, trigger, label);
      }
    } else return;
    beacon(slug, "impression", mode, trigger);
  }

  function scan() {
    var els = document.querySelectorAll("[data-haikuform], [data-formcraft]");
    for (var i = 0; i < els.length; i++) mount(els[i]);
  }

  window.Haikuform = {
    __v: 1,
    open: openForm,
    close: close,
    scan: scan,
    // For a site's cookie banner (P3 spec 52, "Ask for consent first").
    consent: function (yes) {
      consented = !!yes;
      if (consented && waitingConsent) {
        var go = waitingConsent;
        waitingConsent = null;
        go();
      }
    },
    // For testing: show the exit popup again in this browser.
    resetExitCap: function (slug) {
      try {
        localStorage.removeItem(EXIT_KEY + slug);
        sessionStorage.removeItem(EXIT_KEY + slug);
      } catch (e) {}
      shownThisView = false;
    }
  };
  window.FormCraft = window.Haikuform;
  window.haikuform = window.Haikuform;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan);
  else scan();
})();
`;

/** The same script with no brand in it (P1 spec 3), served at /embed.js
 * for white-label forms: `<div data-form="slug">`, `window.__forms`, and
 * "form:" messages and storage keys. */
export const NEUTRAL_EMBED_SDK_SOURCE = (() => {
  let src = EMBED_SDK_SOURCE;
  const swaps: [string, string][] = [
    [
      "(window.Haikuform && window.Haikuform.__v) || (window.FormCraft && window.FormCraft.__v)",
      "window.__forms && window.__forms.__v",
    ],
    ['d.type.replace(/^formcraft:/, "haikuform:")', "d.type"],
    [
      'el.getAttribute("data-haikuform-mounted") || el.getAttribute("data-formcraft-mounted")',
      'el.getAttribute("data-form-mounted")',
    ],
    [
      'el.getAttribute("data-haikuform") || el.getAttribute("data-formcraft") || ""',
      'el.getAttribute("data-form") || ""',
    ],
    ['"[data-haikuform], [data-formcraft]"', '"[data-form]"'],
    [' || sessionStorage.getItem("formcraft:auto:" + slug)', ""],
    ["  window.FormCraft = window.Haikuform;\n", ""],
    ["  window.haikuform = window.Haikuform;\n", ""],
    ['var EXIT_KEY = "hk_exit_";', 'var EXIT_KEY = "fm_exit_";'],
    ["window.Haikuform =", "window.__forms ="],
  ];
  for (const [from, to] of swaps) {
    if (!src.includes(from)) throw new Error(`embed SDK changed: ${from}`);
    src = src.replace(from, to);
  }
  return src.replaceAll("data-haikuform", "data-form").replaceAll("haikuform:", "form:");
})();
