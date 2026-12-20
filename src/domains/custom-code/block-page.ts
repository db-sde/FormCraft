import { BLOCK_MAX_HEIGHT } from "./rules";

/**
 * An HTML block's own page (P2 spec 7), served from the form's address
 * at /b/… and only ever shown in a sandboxed frame.
 *
 * Two sandboxes, so the block never runs with the form's origin: the
 * frame's `sandbox` attribute (no allow-same-origin), and the page's own
 * `Content-Security-Policy: sandbox …`, which holds even when the page is
 * opened on its own. Either way it runs as an opaque origin: no cookies,
 * no storage, no reaching the form or `parent.document`.
 *
 * A small helper goes first: it reports the page's height to the form
 * (`hk:height`), takes the answers the owner chose to pass in
 * (`hk:answers`, as `window.haikuform.answers` and a `haikuform:answers`
 * event), and, for the builder, reports console errors and the scripts
 * that loaded (`hk:log`).
 */

/**
 * In a block's address when it's passed answers (bug list HF-77): its
 * page stays hidden until they come (600ms at most), so it never shows
 * first without them. A fragment, so it never reaches the server.
 */
export const WAIT_FOR_ANSWERS = "#hk-answers";

/** Longest answers fragment sent in the address; past it, the page waits
 * for the message as before. */
const MAX_FRAGMENT = 6000;

/**
 * The block's address with the answers it has when it loads, in the
 * fragment (retest HF-77): the page reads them before the owner's code
 * runs, so `window.haikuform.answers` is never `{}` at first. Later
 * answers still come as messages.
 */
export function blockSrc(base: string, answers: Record<string, string> | null): string {
  if (!answers) return base;
  const encoded = encodeURIComponent(JSON.stringify(answers));
  return encoded.length > MAX_FRAGMENT
    ? `${base}${WAIT_FOR_ANSWERS}`
    : `${base}${WAIT_FOR_ANSWERS}=${encoded}`;
}

const HELPER = `(function(){
var p=window.parent;if(!p||p===window)return;
function send(m){try{p.postMessage(m,"*")}catch(e){}}
var last=-1;
function measure(){var d=document.documentElement,b=document.body;
var h=Math.ceil(Math.max(d?d.scrollHeight:0,b?b.scrollHeight:0,b?b.offsetHeight:0));
if(h>${BLOCK_MAX_HEIGHT})h=${BLOCK_MAX_HEIGHT};
if(h!==last){last=h;send({type:"hk:height",value:h})}}
function watch(){measure();if(typeof ResizeObserver==="function"){var r=new ResizeObserver(measure);
r.observe(document.documentElement);if(document.body)r.observe(document.body)}}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",watch);else watch();
window.addEventListener("load",measure);
window.haikuform={answers:{}};
var root=document.documentElement,hash=location.hash,pre="${WAIT_FOR_ANSWERS}=",wait=hash==="${WAIT_FOR_ANSWERS}";
if(hash.indexOf(pre)===0){try{var first=JSON.parse(decodeURIComponent(hash.slice(pre.length)));
if(first&&typeof first==="object")window.haikuform.answers=first;else wait=true}catch(x){wait=true}}
function show(){wait=false;root.style.visibility=""}
if(wait){root.style.visibility="hidden";setTimeout(show,600)}
window.addEventListener("message",function(e){if(e.source!==p)return;var d=e.data;
if(d&&d.type==="hk:answers"&&d.values&&typeof d.values==="object"){window.haikuform.answers=d.values;if(wait)setTimeout(show,0);
try{window.dispatchEvent(new CustomEvent("haikuform:answers",{detail:d.values}))}catch(x){}}});
function text(a){return Array.prototype.map.call(a,function(v){try{return typeof v==="string"?v:JSON.stringify(v)}catch(x){return String(v)}}).join(" ").slice(0,500)}
["error","warn"].forEach(function(l){var o=console[l];console[l]=function(){send({type:"hk:log",level:l,text:text(arguments)});return o.apply(console,arguments)}});
window.addEventListener("error",function(e){send({type:"hk:log",level:"error",text:String(e.message||"Error").slice(0,500)})});
if(typeof PerformanceObserver==="function"){try{new PerformanceObserver(function(l){l.getEntries().forEach(function(en){
if(en.initiatorType==="script"){try{var u=new URL(en.name);send({type:"hk:log",level:"info",text:"Loaded "+(u.pathname.split("/").pop()||u.pathname)+" from "+u.host})}catch(x){}}})}).observe({type:"resource",buffered:true})}catch(x){}}
})();`;

/** The block's page: our helper, then the owner's code as they wrote it. */
export function blockDocument(code: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<style>html,body{margin:0;padding:0;background:transparent}body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif}</style>
<script>${HELPER}</script>
</head>
<body>
${code}
</body>
</html>`;
}

/** The frame's sandbox: scripts, pop-ups and forms; never same-origin. */
export const BLOCK_SANDBOX = "allow-scripts allow-popups allow-forms";

/**
 * The block page's policy: sandboxed again by the page itself, any
 * script the owner writes (that's the point of a block), and framed only
 * where its form may be (`frameAncestors`: the form's embed sites; null
 * for any).
 */
export function blockCsp(frameAncestors: string[] | null): string {
  return [
    `sandbox ${BLOCK_SANDBOX}`,
    "default-src * data: blob: 'unsafe-inline' 'unsafe-eval'",
    "script-src * data: blob: 'unsafe-inline' 'unsafe-eval'",
    "style-src * data: 'unsafe-inline'",
    "img-src * data: blob:",
    "base-uri 'none'",
    `frame-ancestors ${frameAncestors ? ["'self'", ...frameAncestors].join(" ") : "*"}`,
  ].join("; ");
}

/** Headers for a block page. Published blocks cache for a minute, so a
 * staff switch takes effect quickly; drafts never. */
export function blockHeaders(
  frameAncestors: string[] | null,
  draft: boolean,
): Record<string, string> {
  return {
    "content-type": "text/html; charset=utf-8",
    "content-security-policy": blockCsp(frameAncestors),
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-robots-tag": "noindex, nofollow",
    "cache-control": draft ? "private, no-store" : "public, max-age=60",
    // A copy fetched for a frame is never reused for a page opened on
    // its own (which is refused).
    vary: "Sec-Fetch-Dest",
  };
}

/** Where a block is shown in the builder before it's published. */
export function draftBlockPath(formId: string, blockId: string, query: string) {
  return `/b/draft/${formId}/${blockId}?${query}`;
}

/** Where a published block lives. */
export function publishedBlockPath(versionId: string, blockId: string) {
  return `/b/${versionId}/${blockId}`;
}

/** Where blocks are served from when moved off the form's own address
 * (NEXT_PUBLIC_BLOCKS_ORIGIN); null: the form's own. */
export function blocksOrigin(): string | null {
  const value = process.env.NEXT_PUBLIC_BLOCKS_ORIGIN;
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}
