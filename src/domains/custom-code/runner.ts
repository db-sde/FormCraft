/**
 * Runs an owner's custom code in the form page (P2 spec 7), as plain
 * browser JavaScript kept in a string so the server can put it in the
 * page and the runtime can reuse it after a submit.
 *
 * The code is parsed as HTML (never written into the page as-is). Each
 * `<script>` is rebuilt so it runs, in order: an inline script gets the
 * page's nonce, which the page's policy allows; a script from another
 * site gets none, so it loads only from a domain the owner allowed.
 * Everything else (noscript, img, iframe, style, link) is added as is.
 */

const RUNNER = `function(html,into,nonce){
var t=document.createElement("template");t.innerHTML=html;
var marks=[];Array.prototype.forEach.call(t.content.querySelectorAll("script"),function(s){var m=document.createComment("hk");s.parentNode.replaceChild(m,s);marks.push([m,s])});
while(t.content.firstChild)into.appendChild(t.content.firstChild);
var i=0;function next(){if(i>=marks.length)return;var m=marks[i][0],s=marks[i][1];i++;
var el=document.createElement("script");
for(var a=0;a<s.attributes.length;a++){var at=s.attributes[a];if(at.name!=="nonce")el.setAttribute(at.name,at.value)}
if(s.src){var wait=!s.async&&!s.defer&&s.type!=="module";el.async=!wait;
if(wait){el.onload=el.onerror=next}
m.parentNode.replaceChild(el,m);if(!wait)next()}
else{el.text=s.text;if(nonce)el.nonce=nonce;m.parentNode.replaceChild(el,m);next()}}
next()}`;

/** For JSON inside an inline script: nothing that ends the script or
 * breaks the line. */
function scriptSafe(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * The page's own inline script (it carries the nonce): head code into
 * the head straight away, body code at the end of the body once the page
 * has been read.
 */
export function pageCodeScript(code: { head: string; bodyEnd: string }): string {
  return `(function(){var run=${RUNNER};var n=document.currentScript&&document.currentScript.nonce;
var c=${scriptSafe(code)};
if(c.head)run(c.head,document.head,n);
function body(){if(c.bodyEnd)run(c.bodyEnd,document.body,n)}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",body);else body();})();`;
}

/**
 * After a response is submitted: `window.haikuform.response` (its id,
 * the form's id and the hidden fields; never answers), then the code,
 * at the end of the body. Runs from a script carrying the page's nonce.
 */
export function runAfterSubmit(
  code: string,
  response: { id: string; formId: string; hiddenFields: Record<string, string> },
  nonce: string | undefined,
): void {
  if (!code.trim() || typeof document === "undefined") return;
  const el = document.createElement("script");
  if (nonce) el.nonce = nonce;
  el.text = `(function(){var run=${RUNNER};
window.haikuform=window.haikuform||{};window.haikuform.response=${scriptSafe(response)};
run(${scriptSafe(code)},document.body,${scriptSafe(nonce ?? "")});})();`;
  document.body.appendChild(el);
}

/** The page's nonce, from a script that carries it (browsers keep it on
 * the element, hidden from the attribute). */
export function pageNonce(): string | undefined {
  if (typeof document === "undefined") return undefined;
  for (const el of Array.from(document.querySelectorAll("script"))) {
    if (el.nonce) return el.nonce;
  }
  return undefined;
}
