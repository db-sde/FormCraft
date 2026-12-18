# Templates hub, 22 category pages and every template page, from the template JSON files.
import json, os, re
from lib import *
from pages_core import TEMPLATES, CATEGORIES, TPL_DIR, tpl_card

TYPE_LABEL = {"short_text": "Short text", "long_text": "Long text", "email": "Email", "phone": "Phone", "number": "Number", "url": "Website",
  "multiple_choice": "Multiple choice", "checkboxes": "Checkboxes", "dropdown": "Dropdown", "yes_no": "Yes / no", "consent": "Consent",
  "opinion_scale": "Opinion scale", "rating": "Rating", "nps": "Net Promoter Score", "file_upload": "File upload", "date": "Date", "time": "Time",
  "address": "Address", "payment": "Payment", "booking": "Booking", "statement": "Statement", "date_range": "Date range", "audio": "Audio answer",
  "video": "Video answer", "signature": "Signature", "ranking": "Ranking", "matrix": "Matrix", "picture_choice": "Picture choice", "contact_info": "Contact info"}
REQ = {"logic": "Logic", "recall": "Answer piping", "hidden_fields": "Hidden fields", "payments": "Payments", "payment": "Payments", "booking": "Bookings",
       "scoring": "Quiz scoring", "calculations": "Calculations", "file_upload": "File uploads", "signature": "Signature"}
CATMAP = {c["id"]: c for c in CATEGORIES}
BYCAT = {}
for t in TEMPLATES: BYCAT.setdefault(t["category"], []).append(t)

def clean(s):
    return re.sub(r"\{\{(\w+)\}\}", "[answer]", s or "")

def cat_name(cid):
    return CATMAP[cid]["name"]

def hub():
    chips = "".join(f'<a class="chip" href="/templates/{c["id"]}">{e(c["name"])}<small>{len(BYCAT.get(c["id"], []))}</small></a>' for c in CATEGORIES)
    sections = []
    for c in CATEGORIES:
        ts = BYCAT.get(c["id"], [])
        feat = ([t for t in ts if t.get("featured")] + [t for t in ts if not t.get("featured")])[:3]
        sections.append(f'''<div style="margin-top:56px"><div style="display:flex;justify-content:space-between;align-items:end;gap:16px;flex-wrap:wrap;margin-bottom:18px">
<h2 style="font-size:1.6rem;margin:0">{e(c["name"])} templates</h2><a class="arrow-link" href="/templates/{c["id"]}">All {len(ts)}</a></div>
<div class="grid g3">{"".join(tpl_card(t) for t in feat)}</div></div>''')
    allcards = "".join(f'<li data-tpl="{e((t["title"]+" "+" ".join(t.get("tags",[]))).lower())}"><a href="/templates/{t["category"]}/{t["slug"]}">{e(t["title"])}</a></li>' for t in TEMPLATES)
    faq = [
     ("Are Haikuform templates free?", "Yes. Every template is free on every plan, including Free. Pick one, change anything and publish."),
     ("Can I try a template before I sign up?", "Yes. Every template page has a live preview. Answer it as your respondents would; nothing you type is saved or sent."),
     ("Can I change a template after I pick it?", "Yes. Every question, option, rule, theme and ending is editable. Templates are a starting point, not a lock-in."),
     ("Which templates use logic or payments?", "Templates marked Logic skip or branch questions based on answers. Order, booking and event templates include payment or booking questions you connect to your own Stripe, Razorpay or PayPal account."),
    ]
    body = f'''
{hero("Templates", "900+ free form templates for any use", f"Pick from {len(TEMPLATES)} free form templates for lead capture, feedback, events, HR, education, quizzes and more. Every one is ready to publish and fully editable.", ("Start free", SIGNUP), ("Build with AI instead", "/ai-form-builder"), crumbs=[("Templates", "/templates")])}
<section style="padding-top:0"><div class="wrap">
<label class="search"><span aria-hidden="true">⌕</span><span class="sr">Search templates</span><input id="tpl-q" type="search" placeholder="Search {len(TEMPLATES)} templates, e.g. NPS, intake, quote"></label>
<div class="filters" style="justify-content:center">{chips}</div>
<details id="tpl-all" style="margin-top:8px"><summary class="arrow-link" style="cursor:pointer;list-style:none;text-align:center">A to Z: all <span id="tpl-count">{len(TEMPLATES)}</span> templates</summary><ul class="az">{allcards}</ul></details>
{"".join(sections)}</div></section>
{faq_html(faq)}
{cta("Can't find the right template?", "Describe the form and the AI form builder writes it for you.", ("Build with AI", "/ai-form-builder"), ("Start blank", SIGNUP))}'''
    page("/templates", "900+ Free Form Templates for Any Use | Haikuform",
         f"Browse {len(TEMPLATES)} free form templates: lead capture, NPS surveys, event registration, job applications, quizzes, order forms and more. Edit and publish free.",
         body, crumbs=[("Templates", "/templates")], faq=faq,
         schema=[{"@type": "CollectionPage", "name": "Haikuform form templates", "url": SITE + "/templates"}], priority=0.9)

def category(c):
    ts = BYCAT.get(c["id"], [])
    name = c["name"]
    subs = sorted({t["subcategory"] for t in ts})
    chips = "".join(f'<a class="chip" href="/templates/{x["id"]}"{" aria-current=page" if x["id"] == c["id"] else ""} style="{"background:var(--ink);color:#fff" if x["id"]==c["id"] else ""}">{e(x["name"])}</a>' for x in CATEGORIES)
    lname = name.lower()
    faq = [
     (f"Are these {lname} templates free?", f"Yes. All {len(ts)} {lname} templates are free on every Haikuform plan, with unlimited responses within fair use."),
     (f"What do the {lname} templates cover?", f"They cover {e(c['focus'])}."),
     ("Can I connect these forms to my other tools?", "Yes. Send responses to Google Sheets, Slack, your CRM or any app through webhooks, n8n or the API."),
    ]
    crumbs = [("Templates", "/templates"), (name, f"/templates/{c['id']}")]
    body = f'''
{hero("Templates", f"Free {e(lname)} templates", f"{len(ts)} free {e(lname)} form templates covering {e(c['focus'])}. Pick one, edit anything and publish.", ("Start free", SIGNUP), ("All templates", "/templates"), crumbs=crumbs)}
<section style="padding-top:0"><div class="wrap">
<div class="filters">{chips}</div>
<p class="muted small">Includes: {e(", ".join(subs))}</p>
<div class="grid g3" style="margin-top:20px">{"".join(tpl_card(t) for t in ts)}</div></div></section>
{faq_html(faq)}
{cta()}'''
    page(f"/templates/{c['id']}", f"Free {name} Templates ({len(ts)}) | Haikuform",
         f"{len(ts)} free {lname} form templates from Haikuform: {c['focus'][:90]}. Edit and publish free, with unlimited responses.",
         body, crumbs=crumbs, faq=faq, priority=0.7)

def detail(t):
    d = json.load(open(os.path.join(TPL_DIR, t["file"])))
    seo = d.get("seo", {})
    name = t["title"]
    cname = cat_name(t["category"])
    qs = d.get("questions", [])
    qhtml = []
    for q in qs:
        lab = TYPE_LABEL.get(q.get("type"), q.get("type", "").replace("_", " ").title())
        meta = lab + (" · required" if q.get("required") else " · optional")
        opts = q.get("options") or []
        oh = f'<div class="qo">{e(" · ".join(clean(o.get("label", "")) for o in opts[:8]))}{" · …" if len(opts) > 8 else ""}</div>' if opts else ""
        desc = f'<div class="qm">{e(clean(q.get("description", "")))}</div>' if q.get("description") else ""
        qhtml.append(f'<li><div class="qt">{e(clean(q.get("title", "")))}</div><div class="qm">{e(meta)}</div>{desc}{oh}</li>')
    feats = [REQ.get(r, r.replace("_", " ").title()) for r in d.get("requires", [])]
    kind = t["kind"]
    intro = seo.get("intro") or t["description"]
    # Bring the intro to 100–150 words with facts from the template itself.
    extra = (f" The {name.lower()} has {len(qs)} questions and takes about {t['estimated_minutes']} minute{'s' if t['estimated_minutes'] != 1 else ''} to fill in. "
             f"{'It uses ' + ', '.join(feats).lower() + ', so people only see what applies to them. ' if feats else ''}"
             f"Every question, option and ending is editable, and you can send each response to Google Sheets, Slack or your CRM. "
             f"Haikuform shows one question at a time on phones and computers, so more people finish.")
    related = [x for x in BYCAT[t["category"]] if x["slug"] != t["slug"]][:6]
    rel = "".join(f'<li><a href="/templates/{x["category"]}/{x["slug"]}">{e(x["title"])} template</a></li>' for x in related)
    faq = [
     (f"Is the {name.lower()} template free?", f"Yes. The {name.lower()} template is free on every Haikuform plan, including Free, with unlimited responses within fair use."),
     (f"Can I edit the {name.lower()} template?", "Yes. Change any question, option, logic rule, theme, ending or email. Add your logo and publish on your own domain from Starter."),
     (f"How long does the {name.lower()} take to fill in?", f"About {t['estimated_minutes']} minute{'s' if t['estimated_minutes'] != 1 else ''}. It has {len(qs)} questions" + (", and logic skips the ones that don't apply." if t.get("has_logic") else ".")),
    ]
    crumbs = [("Templates", "/templates"), (cname, f"/templates/{t['category']}"), (name, f"/templates/{t['category']}/{t['slug']}")]
    welcome = d.get("welcome", {})
    use = f"/templates/{t['slug']}/use"
    # The template itself, inline, for the live preview (assets/try.js). "</" is escaped so it can't close the script tag.
    data = json.dumps({k: d.get(k) for k in ("kind", "title", "settings", "hidden_fields", "welcome", "questions", "logic", "scoring", "poll", "endings")},
                      ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    contact_note = ("This template asks for contact details first on purpose, because the form can't work without knowing who is filling it in."
                    if d.get("contact_first") else "")
    rel_cards = "".join(tpl_card(x) for x in related[:3])
    body = f'''
<section class="page-hero"><div class="wrap">{crumbs_html(crumbs)}
<div class="tp-wrap"><div>
<span class="eyebrow">{e(cname)} · {e(t["subcategory"])}</span>
<h1>Free {e(name.lower())} template</h1>
<p class="lede">{e(intro)}{e(extra)}</p>
<p class="tp-meta">{kind.title()} · {len(qs)} questions · about {t['estimated_minutes']} min{" · " + e(", ".join(feats)) if feats else ""}</p>
<div class="btns"><a class="btn btn-red" href="{use}?src=hero">Use this template</a><a class="btn btn-line" href="#questions">See all questions</a></div>
<p class="tp-reassure">Free to start. Sign up or log in, and your copy opens ready to edit.</p>
</div>
<div class="tp-frame" data-try data-use="{use}?src=hero" aria-label="Live preview of the {e(name.lower())} template">
<div class="tp-strip"><span class="pv">Preview</span><span class="hint">Try it as your respondents would. Nothing you type is saved or sent.</span>
<span class="seg"><button type="button" class="on" data-act="dev" data-v="desktop" aria-pressed="true">Desktop</button> <button type="button" data-act="dev" data-v="phone" aria-pressed="false">Phone</button></span>
<button type="button" data-act="restart">Restart</button><button type="button" data-act="full" aria-pressed="false">Full screen</button></div>
<div class="tp-prog"><i></i></div>
<div class="tp-body" aria-live="polite"><p class="tp-qt">{e(clean(welcome.get("title") or name))}</p><p class="tp-qh">The preview needs JavaScript. The full list of questions is below.</p></div>
<script type="application/json" id="tp-data">{data}</script>
</div>
</div></div></section>
<section style="padding-top:0"><div class="wrap"><div class="tpl-layout"><div>
<h2 id="questions" style="font-size:1.6rem">What questions are in this {e(name.lower())}?</h2>
{f'<p class="muted">Welcome screen: <b>{e(clean(welcome.get("title","")))}</b>. {e(clean(welcome.get("description","")))}</p>' if welcome else ''}
<ol class="qlist">{"".join(qhtml)}</ol>
<p class="small muted">Text in [square brackets] is a placeholder for your own details.{(" " + contact_note) if contact_note else ""}</p>
</div>
<aside class="sticky-side"><div class="card"><h3>More {e(cname.lower())} templates</h3><ul style="padding-left:1.1em;margin:0">{rel}</ul>
<p style="margin:14px 0 0"><a class="arrow-link" href="/templates/{t['category']}">All {e(cname.lower())} templates</a></p></div></aside>
</div>
<h2 style="font-size:1.6rem;margin-top:56px">Similar templates</h2>
<div class="grid g3" style="margin-top:18px">{rel_cards}</div>
</div></section>
{faq_html(faq, "Questions about this template")}
{cta(f"Publish your {name.lower()} in minutes.", btn=("Use this template", f"{use}?src=cta"), alt=("Browse templates", "/templates"))}
<a class="btn btn-red tp-sticky" href="{use}?src=sticky">Use this template</a>'''
    title = f"Free {name} Template | Haikuform"
    if len(title) > 62: title = f"{name} Template (Free) | Haikuform"
    desc = seo.get("meta_description") or t["description"]
    page(f"/templates/{t['category']}/{t['slug']}", title, desc, body, crumbs=crumbs, faq=faq, priority=0.5)

def build():
    hub()
    for c in CATEGORIES: category(c)
    for t in TEMPLATES: detail(t)
