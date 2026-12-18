# Batch 3: legal pages, report abuse.
# Text comes from the legal drafts doc (srcdocs/legal.md) and the billing/refunds/copyright/abuse drafts
# (srcdocs/phase23.md), both written 3 Dec 2026 from Haikuform's live legal pages, then reviewed for lawyer sign-off.
# Every legal page carries a "Draft for legal review" banner until a lawyer approves it.
import os, re
from lib import *

HERE = os.path.dirname(__file__)
MAIL = f'<a href="mailto:{EMAIL}">{EMAIL}</a>'

# Order and labels for the legal side menu
LEGAL_NAV = [
 ("Policies", [("Privacy Policy", "/legal/privacy"), ("Terms of Service", "/legal/terms"), ("Data Processing Agreement", "/legal/dpa"),
               ("Cookie Policy", "/legal/cookies"), ("Acceptable Use Policy", "/legal/acceptable-use")]),
 ("Your data", [("Subprocessors", "/legal/subprocessors"), ("Data retention", "/legal/data-retention"), ("GDPR", "/legal/gdpr"),
                ("California privacy", "/legal/california-privacy"), ("India privacy (DPDP)", "/legal/india-privacy")]),
 ("Billing", [("Billing policy", "/legal/billing"), ("Refunds and cancellation", "/legal/refunds")]),
 ("Rights and abuse", [("Copyright and IP", "/legal/copyright"), ("Report abuse", "/report-abuse")]),
]

# Doc section title -> site path
SECTIONS = {
 "Privacy Policy": "/legal/privacy", "Terms of Service": "/legal/terms", "Data Processing Agreement": "/legal/dpa",
 "Cookie Policy": "/legal/cookies", "Acceptable Use Policy": "/legal/acceptable-use", "Subprocessors": "/legal/subprocessors",
 "Data Retention and Deletion": "/legal/data-retention", "GDPR": "/legal/gdpr", "California Privacy": "/legal/california-privacy",
 "India Privacy (DPDP)": "/legal/india-privacy", "Billing policy": "/legal/billing", "Refunds and cancellation": "/legal/refunds",
 "Copyright and IP": "/legal/copyright",
}

# Placeholders we can now fill from what Swanand gave us (entity, contact email)
FILL = [
 (r"\[legal entity name and registered address\]", f"{ENTITY}, [registered address]"),
 (r"\[Legal entity name\]|\[legal entity name\]", ENTITY),
 (r"\[(?:privacy@|legal@|abuse@) address\]|\[(?:abuse|billing|security|legal|support) contact address\]|\[support address\]|\[grievance email\]", "@@MAIL@@"),
 (r"\[Terms of Service\]", "Terms of Service"), (r"\[monthly or yearly\]", "monthly or yearly"),
 (r"\[Data Retention policy\]", "Data retention policy"),
 (r"\[embed a Haikuform form\] ", ""),
 (r"Paid plans \(Starter, Pro and Business\)", "Paid plans (Starter, Pro, Business and Agency)"),
 (r"Paid plans are Starter, Pro and Business\.", "Paid plans are Starter, Pro, Business and Agency."),
 (r"through your own Stripe or Razorpay account", "through your own Stripe, Razorpay or PayPal account"),
]

# Names of other pages, linked the first time they appear on a page
LINKS = [("Acceptable Use Policy", "/legal/acceptable-use"), ("Privacy Policy", "/legal/privacy"), ("Data Processing Agreement", "/legal/dpa"),
         ("Subprocessors page", "/legal/subprocessors"), ("Refund Policy", "/legal/refunds"), ("Cookie Settings", "/legal/cookies#settings"),
         ("Report Abuse page", "/report-abuse"), ("Data Retention and Deletion page", "/legal/data-retention"),
         ("Data retention policy", "/legal/data-retention"), ("Terms of Service", "/legal/terms"), ("pricing page", "/pricing"),
         ("Status page", "/status"), ("security page", "/security"), ("Cookie Policy", "/legal/cookies")]

def inline(s):
    s = s.replace("\\[", "[").replace("\\]", "]").replace("&#91;", "[").replace("\\_", "_")
    for pat, rep in FILL: s = re.sub(pat, rep, s)
    s = e(s).replace("&#x27;", "'")
    s = s.replace("@@MAIL@@", MAIL)
    s = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", s)
    s = re.sub(r"(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?!\w)", r"<em>\1</em>", s)
    s = re.sub(r"\[([^\[\]]+)\]", r'<mark class="tbd">[\1]</mark>', s)
    return s

def link_names(html, self_path):
    for name, url in LINKS:
        if url.split("#")[0] == self_path: continue
        i = html.find(name)
        # skip matches inside tags or existing links
        while i != -1 and (html.rfind("<a ", 0, i) > html.rfind("</a>", 0, i) or html.rfind("<", 0, i) > html.rfind(">", 0, i)):
            i = html.find(name, i + 1)
        if i != -1: html = html[:i] + f'<a href="{url}">{name}</a>' + html[i + len(name):]
    return html

def slug(t):
    return re.sub(r"[^a-z0-9]+", "-", re.sub(r"<[^>]+>", "", t).lower()).strip("-")[:60]

def md_body(lines):
    """Small Markdown to HTML for the drafts: ### headings, paragraphs, lists, tables, quotes. Returns (html, toc)."""
    out, toc, i = [], [], 0
    while i < len(lines):
        l = lines[i].rstrip()
        if not l.strip(): i += 1; continue
        if l.startswith("### ") or l.startswith("#### "):
            t = inline(l.lstrip("#").strip()); sid = slug(t)
            out.append(f'<h2 id="{sid}">{t}</h2>'); toc.append((sid, re.sub(r"<[^>]+>", "", t))); i += 1; continue
        if l.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(set(c) <= set("-: ") for c in cells): rows.append(cells)
                i += 1
            head = "".join(f"<th>{inline(c)}</th>" for c in rows[0])
            body = "".join("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>" for r in rows[1:])
            out.append(f'<div class="table-wrap" tabindex="0"><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>'); continue
        if re.match(r"^\s*[-*] ", l):
            items = []
            while i < len(lines) and re.match(r"^\s*[-*] ", lines[i]):
                items.append(inline(re.sub(r"^\s*[-*] ", "", lines[i].rstrip()))); i += 1
            out.append("<ul>" + "".join(f"<li>{x}</li>" for x in items) + "</ul>"); continue
        if re.match(r"^\d+\. ", l):
            items = []
            while i < len(lines) and re.match(r"^\d+\. ", lines[i]):
                items.append(inline(re.sub(r"^\d+\. ", "", lines[i].rstrip()))); i += 1
            out.append("<ol>" + "".join(f"<li>{x}</li>" for x in items) + "</ol>"); continue
        if l.startswith(">"):
            i += 1; continue  # draft banners: the page template shows its own
        para = []
        while i < len(lines) and lines[i].strip() and not re.match(r"^(#|\||\s*[-*] |\d+\. |>)", lines[i]):
            para.append(lines[i].rstrip().rstrip("\\")); i += 1
        txt = " ".join(para)
        m = re.match(r"^\*\*(\d+)\. (.+?)\*\* (.*)$", txt)
        if m:  # "**1. Who bills you.** text" -> numbered heading + paragraph
            t = inline(m.group(2).rstrip(".")); sid = slug(t)
            out.append(f'<h2 id="{sid}">{m.group(1)}. {t}</h2><p>{inline(m.group(3))}</p>'); toc.append((sid, f"{m.group(1)}. " + re.sub(r"<[^>]+>", "", t)))
        else:
            out.append(f"<p>{inline(txt)}</p>")
    return "\n".join(out), toc

FIELD = re.compile(r"\*\*(URL|SEO title|Meta description|H1|Intro|CTA|Primary CTA|Last updated|Recommendation):\*\*\s*")

def parse_sections(md, names):
    """Sections whose heading (## or ###) is in names; a section ends at the next heading of the same or higher level."""
    secs, cur, lvl = {}, None, 0
    for l in md.split("\n"):
        m = re.match(r"^(#{1,3}) (.+)$", l)
        if m:
            n, t = len(m.group(1)), m.group(2).strip()
            if t in names: cur, lvl = t, n; secs[cur] = []; continue
            if cur and n <= lvl: cur = None
        if cur: secs[cur].append(l)
    return secs

def split_fields(lines):
    fields, body = {}, []
    for l in lines:
        s = l.strip()
        if FIELD.match(s):
            parts = re.split(r"\s+·\s+(?=\*\*)", s)
            for p in parts:
                m = FIELD.match(p.strip())
                if m: fields[m.group(1)] = p.strip()[m.end():].rstrip("\\").strip()
            continue
        if s.startswith("*Draft for") or s.startswith("> **Draft"): continue
        body.append(l)
    return fields, body

def nav_html(path):
    out = []
    for h, links in LEGAL_NAV:
        out.append(f"<h5>{h}</h5>" + "".join(f'<a href="{u}"{" class=on aria-current=page" if u == path else ""}>{e(t)}</a>' for t, u in links))
    return f'<nav class="docs-nav" aria-label="Legal pages"><a href="/legal" style="font-weight:700">All legal pages</a>{"".join(out)}</nav>'

def toc_html(toc):
    if len(toc) < 3: return '<aside class="docs-toc"></aside>'
    return '<aside class="docs-toc" aria-label="On this page"><h5>On this page</h5>' + "".join(f'<a href="#{i}">{e(t)}</a>' for i, t in toc) + "</aside>"

DRAFT = '<div class="callout red"><b>Draft for legal review. Not yet in force.</b>A lawyer must review this page before Haikuform launches. Text in highlighted square brackets still needs a fact or a decision.</div>'

def legal_page(path, title, desc, h1, intro, body, toc, label, extra_top="", draft=True, faq=None, schema=None):
    crumbs = [("Legal", "/legal"), (label, path)]
    lu = '<p class="updated">Last updated: <mark class="tbd">[date of publication]</mark></p>' if draft else ""
    main = f'''<section class="page-hero"><div class="wrap">{crumbs_html(crumbs)}<span class="eyebrow">Legal</span><br><h1>{h1}</h1>{f'<p class="lede">{intro}</p>' if intro else ''}</div></section>
<div class="docs legal">{nav_html(path)}<article class="doc">{DRAFT if draft else ''}{lu}{extra_top}{body}
<p class="small muted" style="margin-top:40px">Questions about this page? Email {MAIL}.</p></article>{toc_html(toc)}</div>'''
    page(path, title, desc, main, crumbs=crumbs, faq=faq, schema=schema, priority=0.3)

COOKIE_PANEL = '''<h2 id="settings">Cookie settings</h2>
<p>Choose which cookies Haikuform may use on this website. Rejecting is as easy as accepting, and you can change your mind here at any time.</p>
<form class="cookie-panel" id="cookie-panel">
<label class="ck"><input type="checkbox" checked disabled><span><b>Strictly necessary</b>Keep you signed in, remember these choices and run spam checks. Always on.</span></label>
<label class="ck"><input type="checkbox" name="analytics"><span><b>Analytics</b>Helps us see which pages and features are used, so we can improve them.</span></label>
<div class="btns" style="margin-top:16px"><button class="btn btn-red btn-sm" type="submit">Save choices</button><button class="btn btn-line btn-sm" type="button" data-all>Accept all</button><button class="btn btn-line btn-sm" type="button" data-none>Reject non-essential</button></div>
<p class="small muted" id="cookie-msg" role="status" style="margin-top:12px"></p>
</form>
<script>(function(){var f=document.getElementById('cookie-panel'),m=document.getElementById('cookie-msg'),a=f.analytics,k='hf_consent';
try{var c=JSON.parse(localStorage.getItem(k)||'null');if(c)a.checked=!!c.analytics}catch(x){}
function save(v){a.checked=v;localStorage.setItem(k,JSON.stringify({analytics:v,date:new Date().toISOString(),version:1}));m.textContent='Your cookie choices are saved.'}
f.addEventListener('submit',function(e){e.preventDefault();save(a.checked)});f.querySelector('[data-all]').onclick=function(){save(true)};f.querySelector('[data-none]').onclick=function(){save(false)}})();</script>'''

def report_abuse(fields_src):
    fields, body = split_fields(fields_src)
    form = f'''<h2 id="report">Report a form</h2>
<form class="card form-card" action="/api/report-abuse" method="post">
<label>Link to the form<input type="url" name="form_url" required placeholder="https://"></label>
<label>What's wrong with it?<select name="reason" required><option value="">Choose one</option><option>Phishing: asks for passwords, bank details or codes</option><option>Scam, fraud or fake giveaway</option><option>Harassment, hate or illegal content</option><option>Copyright or trademark</option><option>Something else</option></select></label>
<label>Details<textarea name="details" rows="4" placeholder="What you saw, and anything that helps us find it"></textarea></label>
<label>Your email (optional)<input type="email" name="email" autocomplete="email" placeholder="So we can confirm we got your report"></label>
<button class="btn btn-red" type="submit">Send report</button>
<p class="small muted" style="margin:12px 0 0">Or email {MAIL} with the form's link.</p>
</form>'''
    html, toc = md_body([l for l in body if not l.strip().startswith("**How to report:**")])
    html = html.replace("<p><b>What to report:</b></p>", '<h2 id="what-to-report">What to report</h2>')
    html = re.sub(r"<p><b>What happens next:</b> ", '<h2 id="what-happens-next">What happens next</h2><p>', html)
    html = re.sub(r"<p><b>If you entered your details into a fake form:</b> ", '<h2 id="if-you-entered-your-details">If you entered your details into a fake form</h2><p>', html)
    html = re.sub(r"<p><b>For form owners:</b>.*?</p>", "", html)
    toc = [("report", "Report a form"), ("what-to-report", "What to report"), ("what-happens-next", "What happens next"), ("if-you-entered-your-details", "If you entered your details")]
    html = link_names(form + html, "/report-abuse")
    crumbs = [("Report abuse", "/report-abuse")]
    main = f'''<section class="page-hero"><div class="wrap">{crumbs_html(crumbs)}<span class="eyebrow">Trust and safety</span><br><h1>Report a form</h1><p class="lede">{inline(fields.get("Intro", ""))}</p></div></section>
<div class="docs legal">{nav_html("/report-abuse")}<article class="doc">{html}</article>{toc_html(toc)}</div>'''
    page("/report-abuse", "Report a form | Haikuform", "Seen a Haikuform form used for phishing, scams or harassment? Report it here and we'll review it quickly.", main, crumbs=crumbs, priority=0.3)

def hub():
    groups = []
    blurbs = {"/legal/privacy": "What we collect, why, and your rights.", "/legal/terms": "The agreement for using Haikuform.",
              "/legal/dpa": "Our terms as your data processor.", "/legal/cookies": "Cookies we use, and your settings.",
              "/legal/acceptable-use": "What you can't use Haikuform for.", "/legal/subprocessors": "Companies that process data for us.",
              "/legal/data-retention": "How long we keep data, and deleting it.", "/legal/gdpr": "Roles, transfers and requests under GDPR.",
              "/legal/california-privacy": "Notice for California residents.", "/legal/india-privacy": "Notice under India's DPDP Act.",
              "/legal/billing": "Renewals, upgrades, taxes and invoices.", "/legal/refunds": "Cancelling and when refunds apply.",
              "/legal/copyright": "Reporting content that infringes your rights.", "/report-abuse": "Flag a form used for phishing or scams."}
    for h, links in LEGAL_NAV:
        cards_ = "".join(f'<a class="card card-link" href="{u}"><h3>{e(t)}</h3><p>{blurbs[u]}</p></a>' for t, u in links)
        groups.append(f'<h2 style="font-size:1.3rem;margin:40px 0 16px">{h}</h2><div class="grid g3">{cards_}</div>')
    body = f'''{hero("Legal", "Legal and privacy", f"The policies that govern Haikuform, run by {ENTITY}. Questions? Email {EMAIL}.", ("Read the Privacy Policy", "/legal/privacy"), ("Trust centre", "/trust"), "", crumbs=[("Legal", "/legal")])}
<section style="padding-top:24px"><div class="wrap">{"".join(groups)}</div></section>'''
    page("/legal", "Legal and privacy | Haikuform", f"Haikuform's privacy policy, terms, DPA, cookie policy, subprocessors and other legal pages, from {ENTITY}.", body, crumbs=[("Legal", "/legal")], priority=0.3)

def build():
    legal = open(os.path.join(HERE, "srcdocs", "legal.md")).read()
    p23 = open(os.path.join(HERE, "srcdocs", "phase23.md")).read()
    secs = parse_sections(legal, SECTIONS)
    secs.update(parse_sections(p23, set(SECTIONS) | {"Report abuse"}))
    labels = {u: t for _, links in LEGAL_NAV for t, u in links}
    for name, path in SECTIONS.items():
        fields, body = split_fields(secs[name])
        html, toc = md_body(body)
        intro = inline(fields["Intro"]) if "Intro" in fields else ""
        if path == "/legal/cookies":
            html += "\n" + COOKIE_PANEL; toc.append(("settings", "Cookie settings"))
        html = link_names(html, path)
        title = fields.get("SEO title", name + " | Haikuform").replace("\\", "")
        legal_page(path, title, fields.get("Meta description", ""), inline(fields.get("H1", name)), intro, html, toc, labels[path])
    report_abuse(secs["Report abuse"])
    hub()
