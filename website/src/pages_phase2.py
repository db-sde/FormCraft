# Batch 4: compare pages, developers, guides, glossary, free tools.
# Copy from the Phase 2/3 doc (srcdocs/phase23.md), with competitor facts rechecked on their own pricing pages on 11 Dec 2026.
import re, json
from lib import *

CHECKED = "11 December 2026"
def tbd(t): return f'<mark class="tbd">[{e(t)}]</mark>'

def table(head, rows, hl=1, caption=""):
    th = "".join(f'<th{" class=hl" if i == hl else ""}>{h}</th>' for i, h in enumerate(head))
    tr = "".join("<tr>" + "".join(f'<td{" class=hl" if i == hl else ""}>{c}</td>' for i, c in enumerate(r)) + "</tr>" for r in rows)
    cap = f"<caption>{caption}</caption>" if caption else ""
    return f'<div class="table-wrap" tabindex="0"><table>{cap}<thead><tr>{th}</tr></thead><tbody>{tr}</tbody></table></div>'

def wins(them, theirs, ours):
    return f'''<div class="grid g2" style="margin-top:28px"><div class="card"><span class="eyebrow" style="color:var(--muted)">Where {them} wins</span><p style="margin-top:8px">{theirs}</p></div>
<div class="card" style="border-color:var(--red)"><span class="eyebrow">Where Haikuform wins</span><p style="margin-top:8px">{ours}</p></div></div>'''

def section(inner, cls="sec-tight"): return f'<section class="{cls}"><div class="wrap narrow-wrap">{inner}</div></section>'

# ---------------------------------------------------------------- compare
COMP = [
 dict(slug="typeform", name="Typeform", url="https://www.typeform.com/pricing/",
  title="Haikuform vs Typeform: a Typeform alternative from $15",
  desc="Love Typeform's style but not the response caps? Haikuform gives you conversational forms with unlimited responses from $15 a month.",
  h1="The Typeform experience, without the response caps",
  card="The same one-question-at-a-time feel, without response caps on paid plans.",
  intro="Typeform made one-question-at-a-time forms popular, and people who use it love how they look. The catch for many teams is the price once responses grow. Haikuform gives you the same conversational feel, with unlimited responses on every plan and payments built in.",
  rows=[("Entry paid plan, billed yearly", "$15/mo (Starter)", "$28/mo (Basic)"),
        ("Responses on the entry plan", "Unlimited, fair use 10,000 a month", "100 a month"),
        ("Users on the entry plan", "3", "1"),
        ("Mid plan, billed yearly", "$39/mo (Pro), 10 users", "$56/mo (Plus), 1,000 responses, 3 users"),
        ("Top self-serve plan, billed yearly", "$69/mo (Business), unlimited users", "$91/mo (Business), 10,000 responses, 5 users"),
        ("Remove the tool's branding", "From Starter", "Not on Basic")],
  theirs="A long track record, a large template library and a big ecosystem of integrations. If you rely on a specific Typeform integration, check that Haikuform has it before you switch.",
  ours="You don't count responses, you don't pay a Haikuform fee on payments, every plan includes bookings, and teams in India can pay with Razorpay and UPI.",
  switch="Most forms take a few minutes to rebuild. Paste your questions into the <a href=\"/ai-form-builder\">AI form builder</a> and Haikuform builds the form, then adjust the theme to match your brand.",
  faq=[("Is Haikuform a Typeform clone?", "No. It shares the one-question-at-a-time style, but it's built separately, with its own builder, pricing and features."),
       ("Will my respondents notice a difference?", "They'll see the same calm, one-question flow, with your colours, fonts and logo."),
       ("What happens if I go over 10,000 responses on Starter?", "Nothing breaks. Fair use is reviewed above each plan's level, and we'll talk to you before anything changes."),
       ("Can I switch back later?", "Yes. Export your responses to CSV or Excel at any time.")]),
 dict(slug="jotform", name="Jotform", url="https://www.jotform.com/pricing/",
  title="Haikuform vs Jotform: simpler, conversational forms",
  desc="Compare Haikuform and Jotform on price, ease of use, payments and limits. Conversational forms with unlimited responses from $15 a month.",
  h1="Jotform does everything. Haikuform does forms people enjoy.",
  card="Fewer menus, more conversational forms, and payments with no Haikuform fee.",
  intro="Jotform is a huge toolkit, with thousands of templates and widgets. That breadth is its strength, and also why many people find it slow to learn. Haikuform is focused: conversational forms that are quick to build and pleasant to fill in.",
  rows=[("Free plan", "Unlimited forms, fair use 5,000 responses a month", "5 forms, 100 submissions a month"),
        ("Entry paid plan, billed yearly", "$15/mo (Starter), unlimited forms", "$34/mo (Bronze), 25 forms, 1,000 submissions"),
        ("Mid plan, billed yearly", "$39/mo (Pro)", "$39/mo (Silver), 50 forms, 2,500 submissions"),
        ("Top self-serve plan, billed yearly", "$69/mo (Business)", "$99/mo (Gold), 100 forms, 10,000 submissions"),
        ("Users on paid plans", "3 to unlimited", "1"),
        ("Form style", "One question at a time, or a classic page", "Classic page forms, with a card option")],
  theirs="Sheer range: PDF tools, approval flows, apps and a very large template library.",
  ours="A cleaner builder, a more modern form experience, unlimited forms and responses within fair use, team seats on every paid plan, and Razorpay with UPI for India.",
  switch="Rebuild a form by pasting its questions into the <a href=\"/ai-form-builder\">AI form builder</a>, or start from one of our <a href=\"/templates\">900+ templates</a>. If you rely on Jotform's PDF tools, check that Haikuform covers what you need first.",
  faq=[("Can Haikuform replace Jotform for payments?", "For collecting payments in a form, yes: connect Stripe, Razorpay or PayPal, and Haikuform takes no fee. Your payment provider's own fees still apply."),
       ("Does Jotform limit the number of forms?", f"Yes. On {CHECKED} Jotform's plans allowed 5 to 100 forms. Haikuform has no form limit on any plan."),
       ("Can my team share one account?", "Yes. Haikuform's Starter plan has 3 seats, Pro has 10 and Business has unlimited seats.")]),
 dict(slug="google-forms", name="Google Forms", url="https://workspace.google.com/products/forms/",
  title="Haikuform vs Google Forms: when free isn't enough",
  desc="Google Forms is free and simple. Haikuform adds branding, conversational design, payments, bookings and logic, from $0.",
  h1="Outgrown Google Forms?",
  card="When a free form isn't enough: branding, payments, bookings and logic.",
  intro="Google Forms is free, familiar and works for quick internal surveys. It's less suited to forms your customers see: branding is limited, and collecting payments or bookings needs extra tools. Haikuform keeps the simplicity and adds what customer-facing forms need.",
  rows=[("Price", "Free plan, paid from $15/mo", "Free with a Google account"),
        ("Your colours, fonts and logo", "Yes, badge removed from Starter", "Header image, colours and fonts"),
        ("One question at a time", "Yes", "No"),
        ("Payments in the form", "Stripe, Razorpay, PayPal, 0% Haikuform fee", "Needs an add-on"),
        ("Bookings in the form", "Yes, every plan", "Needs an add-on"),
        ("Send answers to Google Sheets", "Yes, every plan", "Yes")],
  theirs="It costs nothing, everyone knows it, and it fits neatly into Google Workspace for internal surveys and quizzes.",
  ours="Forms that look like your company, one question at a time on a phone, payments and bookings without add-ons, and logic that shows the right next question.",
  switch="Paste your Google Form's questions into the <a href=\"/ai-form-builder\">AI form builder</a> and it builds the form for you. Keep your Google Sheet: connect it and new answers keep arriving there.",
  faq=[("Is there a free plan?", "Yes. Haikuform's Free plan has unlimited forms, all 30 question types, logic, payments and bookings, with fair use of 5,000 responses a month."),
       ("Can I keep using Google Sheets?", "Yes. Connect a sheet and every response adds a row, on every plan."),
       ("When should I stay with Google Forms?", "If you only need internal surveys and everyone already lives in Google Workspace, Google Forms may be all you need.")]),
 dict(slug="tally", name="Tally", url="https://tally.so/pricing",
  title="Haikuform vs Tally: conversational vs document-style forms",
  desc="Tally builds forms like a doc. Haikuform builds them as a conversation. Compare features, pricing and payments to pick the right one.",
  h1="Tally or Haikuform?",
  card="A document-style builder vs a conversational one.",
  intro="Tally and Haikuform are both modern, generous form builders. The big difference is the experience: Tally builds forms like a document, and Haikuform shows one question at a time, like a conversation.",
  rows=[("Free plan", "Unlimited forms, fair use 5,000 responses a month", "Unlimited forms and submissions, fair use"),
        ("Paid plans, billed monthly", "$19, $49, $89 a month", "Pro $24, Business $74 a month"),
        ("Paid plans, billed yearly", "$15, $39, $69 a month", "2 months off"),
        ("Form style", "One question at a time, or a classic page", "Document style, all on one page"),
        ("Razorpay and UPI", "Yes", "Not listed on its pricing page")],
  theirs="A very generous free plan and a writing-style builder that many people love.",
  ours="A conversational experience, built-in bookings, Razorpay and UPI for Indian businesses, and an AI form builder.",
  switch="Paste your Tally form's questions into the <a href=\"/ai-form-builder\">AI form builder</a>, then choose one question at a time or a classic page.",
  faq=[("Which is better for long forms?", "Long forms often feel shorter one question at a time, especially on a phone. If people need to see every question at once, use Haikuform's classic page layout."),
       ("Do both have free plans?", "Yes. Both offer unlimited forms on the Free plan, within fair use.")]),
 dict(slug="youform", name="Youform", url="https://youform.com/pricing",
  title="Haikuform vs Youform: two Typeform alternatives compared",
  desc="Haikuform and Youform both offer Typeform-style forms for less. Compare pricing, payments, bookings and integrations.",
  h1="Haikuform vs Youform",
  card="Two newer Typeform alternatives, side by side.",
  intro="Youform and Haikuform are both newer Typeform alternatives with conversational forms. Here's how they differ.",
  rows=[("Free plan", "Unlimited forms, fair use 5,000 responses a month", "Unlimited forms and responses"),
        ("Payments on the free plan", "Yes, 0% Haikuform fee", "No, Stripe from Pro"),
        ("Entry paid plan, billed yearly", "$15/mo (Starter), 3 users", "$20/mo (Pro), up to 3 users"),
        ("Higher plan, billed yearly", "$69/mo (Business), unlimited users", "$60/mo (Business), 5 users, extra $10 each"),
        ("Payment providers", "Stripe, Razorpay, PayPal", "Stripe"),
        ("Bookings", "Built in, every plan", "Calendly, Cal.com, SavvyCal")],
  theirs="A generous free plan with unlimited responses, and a cheaper top plan if five users are enough.",
  ours="Payments on the Free plan, Razorpay and UPI, built-in bookings, unlimited users on Business, and CRM integrations like Salesforce, Zoho CRM and Pipedrive on Pro.",
  switch="Paste your questions into the <a href=\"/ai-form-builder\">AI form builder</a>, or pick one of 900+ templates and adjust it.",
  faq=[("Which is cheaper?", "Haikuform's entry plan costs less ($15 vs $20 a month, billed yearly). Youform's Business plan costs less than Haikuform's ($60 vs $69), but includes 5 users where Haikuform's has unlimited users."),
       ("Can I take payments on the free plan?", "On Haikuform, yes. Youform's pricing page lists Stripe payments from its Pro plan.")]),
]

def compare_page(c):
    path = f"/compare/{c['slug']}"
    crumbs = [("Compare", "/compare"), (f"vs {c['name']}", path)]
    tbl = table(["", "Haikuform", c["name"]], [(f"<b>{a}</b>", b, d) for a, b, d in c["rows"]],
                caption=f'{c["name"]} figures from <a href="{c["url"]}" rel="nofollow noopener" target="_blank">{c["name"]}\'s own site</a>, checked {CHECKED}. Prices change, so check theirs before you decide.')
    others = "".join(f'<a class="card card-link" href="/compare/{o["slug"]}"><h3>Haikuform vs {e(o["name"])}</h3><p>{e(o["card"])}</p></a>' for o in COMP if o is not c)
    body = f'''{hero("Compare", c["h1"], c["intro"], ("Try Haikuform free", SIGNUP), ("See pricing", "/pricing"), crumbs=crumbs)}
{section(sec_head("Side by side", f"Haikuform and {e(c['name'])} at a glance") + tbl + wins(c["name"], c["theirs"], c["ours"]))}
{section(f'<div class="card" style="padding:32px"><span class="eyebrow">Switching</span><h2 style="margin:8px 0 10px;font-size:1.5rem">Moving from {e(c["name"])}</h2><p>{c["switch"]}</p></div>')}
<section class="sec-tight"><div class="wrap">{sec_head("More comparisons", "See how Haikuform compares with others")}<div class="grid g4">{others}</div></div></section>
{faq_html(c["faq"])}{cta("Build your first form free", "Free plan for good. No card needed.")}'''
    page(path, c["title"], c["desc"], body, crumbs=crumbs, faq=c["faq"], priority=0.8)

def compare_hub():
    crumbs = [("Compare", "/compare")]
    cards_ = "".join(f'<a class="card card-link" href="/compare/{c["slug"]}"><h3>Haikuform vs {e(c["name"])}</h3><p>{e(c["card"])}</p></a>' for c in COMP)
    rows = [("<b>Haikuform</b>", "$15/mo (Starter)", "Unlimited, fair use 10,000 a month"),
            ("Typeform", "$28/mo (Basic)", "100 a month"),
            ("Jotform", "$34/mo (Bronze)", "1,000 a month, 25 forms"),
            ("Youform", "$20/mo (Pro)", "Unlimited"),
            ("Tally", "$24/mo (Pro), 2 months off yearly", "Unlimited, fair use"),
            ("Google Forms", "Free", "Unlimited")]
    tbl = table(["Tool", "Entry paid plan, billed yearly", "Responses on that plan"], rows, hl=-1,
                caption=f"From each company's own pricing page, checked {CHECKED}. Tally's figure is its monthly price.")
    tbl = tbl.replace("<tr><td>", '<tr class="hlrow"><td>', 1)
    faq = [("Which form builder is cheapest?", "Google Forms is free, and Haikuform, Tally and Youform all have free plans. Among paid entry plans billed yearly, Haikuform's Starter at $15 a month was the lowest of the tools above on " + CHECKED + "."),
           ("Which tools show one question at a time?", "Haikuform, Typeform and Youform. Jotform offers a card layout, while Tally and Google Forms show questions on a page."),
           ("How do you keep these comparisons fair?", "Every competitor figure comes from that company's own pricing page, with the date we checked it, and each page says where the other tool wins.")]
    body = f'''{hero("Compare", "How Haikuform compares", "Choosing a form builder usually comes down to three things: how the form feels to the person filling it in, what happens to the answers, and what it costs once responses grow. Here's an honest look at Haikuform next to the tools people most often switch from.", ("Try Haikuform free", SIGNUP), ("See pricing", "/pricing"), crumbs=crumbs)}
<section class="sec-tight"><div class="wrap"><div class="grid g3">{cards_}</div></div></section>
{section(sec_head("At a glance", "Entry plans side by side") + tbl)}
{faq_html(faq)}{cta("Try Haikuform free", "Free plan for good. No card needed.")}'''
    page("/compare", "Haikuform vs Typeform, Jotform, Google Forms and more", "See how Haikuform compares with Typeform, Jotform, Google Forms, Tally and Youform on price, response limits, payments and bookings.", body, crumbs=crumbs, faq=faq, priority=0.8)

# ---------------------------------------------------------------- developers
def code(s): return f'<pre><code>{e(s)}</code></pre>'

def dev_nav(active):
    links = [("Overview", "/developers"), ("Webhooks", "/developers/webhooks")]
    return '<nav class="docs-nav" aria-label="Developer docs"><h5>Developers</h5>' + "".join(f'<a href="{u}"{" class=on aria-current=page" if u == active else ""}>{t}</a>' for t, u in links) + '<h5>More</h5><a href="/integrations">Integrations</a><a href="/help">Help centre</a><a href="/status">Status</a></nav>'

def doc_page(path, title, desc, crumbs, nav, h1, lede, body, faq=None, schema=None, priority=0.6):
    toc = []
    def rep(m):
        t = re.sub(r"<[^>]+>", "", m.group(1)); sid = re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")
        toc.append((sid, t)); return f'<h2 id="{sid}">{m.group(1)}</h2>'
    body = re.sub(r"<h2>(.*?)</h2>", rep, body)
    faqh = ""
    if faq:
        faqh = '<h2 id="questions">Questions</h2>' + "".join(f"<h3>{e(q)}</h3><p>{a}</p>" for q, a in faq); toc.append(("questions", "Questions"))
    tocs = '<aside class="docs-toc" aria-label="On this page"><h5>On this page</h5>' + "".join(f'<a href="#{i}">{e(t)}</a>' for i, t in toc) + "</aside>"
    main = f'''<div class="docs help">{nav}<article class="doc">{crumbs_html(crumbs)}<h1>{h1}</h1><p class="lede">{lede}</p>{body}{faqh}</article>{tocs}</div>'''
    page(path, title, desc, main, crumbs=crumbs, faq=faq, schema=schema, priority=priority)

def developers():
    limits = table(["Plan", "API requests"], [("Free", "60 a minute, 5,000 a day"), ("Starter", "150 a minute, 50,000 a day"), ("Pro", "300 a minute, 250,000 a day"), ("Business", "1,000 a minute"), ("Agency", "1,000 a minute")], hl=-1)
    scopes = table(["Scope", "Lets the key"], [("<code>forms:read</code>", "read forms"), ("<code>forms:write</code>", "create, change, archive and restore forms"), ("<code>responses:read</code>", "read responses"), ("<code>hooks:write</code>", "register and remove webhooks")], hl=-1)
    eps = table(["Method and path", "What it does"], [
        ("<code>GET /me</code>", "the account the key belongs to"), ("<code>GET /forms</code>", "list forms"), ("<code>GET /forms/{id}</code>", "one form"),
        ("<code>POST /forms/{id}/archive</code>", "archive a form"), ("<code>POST /forms/{id}/restore</code>", "restore an archived form"),
        ("<code>GET /forms/{id}/responses</code>", "list a form's responses"), ("<code>GET /responses/{id}</code>", "one response"),
        ("<code>POST /hooks</code>", "register a webhook"), ("<code>DELETE /hooks/{id}</code>", "remove a webhook")], hl=-1)
    body = f'''<div class="callout good"><b>Every plan</b>The API is on the Free plan and every paid plan.</div>
<h2>Authentication</h2><p>Create an API key in your workspace settings. Keys start with <code>fc_live_</code>. Send the key in the <code>Authorization</code> header as a Bearer token:</p>
{code("Authorization: Bearer fc_live_your_key_here")}
<p>Keep keys secret and never put them in a web page or app that other people can see. If a key leaks, revoke it and create a new one.</p>
<h2>Scopes</h2><p>Each key gets only the access it needs.</p>{scopes}
<h2>Endpoints</h2><p>All paths are under <code>/api/v1</code> on the base URL {tbd("API base URL")}.</p>{eps}
<h2>Quick start</h2><p>List your forms:</p>{code("curl https://[API base URL]/api/v1/forms \\" + chr(10) + '  -H "Authorization: Bearer fc_live_your_key_here"')}
<h2>Rate limits</h2><p>Every response carries headers with your limit, what's left and when it resets. Go over the limit and you get <code>429 Too Many Requests</code> with a <code>Retry-After</code> header: wait that many seconds, then try again.</p>{limits}
<h2>Errors</h2><p>Errors come back with a standard HTTP status. A <code>403</code> with the code <code>plan_required</code> means the feature needs a higher plan. {tbd("List the other error codes and the error body format")}</p>
<h2>Webhooks</h2><p>Instead of asking the API for new responses, let Haikuform send them to you. <a href="/developers/webhooks">Read the webhooks guide</a>.</p>'''
    faq = [("Is the API free?", "Yes, on every plan, with higher rate limits on paid plans."),
           ("Is there an SDK?", "The API is plain REST and JSON, so any HTTP client works."),
           ("Can I create responses through the API?", "The endpoints above read responses. To collect new ones, share or embed a form.")]
    doc_page("/developers", "Haikuform API and developer docs", "Read forms and responses, manage forms and register webhooks with the Haikuform REST API. Available on every plan.",
             [("Developers", "/developers")], dev_nav("/developers"), "Build on Haikuform",
             "The Haikuform REST API lets you read responses, manage forms and get notified when something happens. It's on every plan, including Free.", body, faq,
             schema=[{"@type": "TechArticle", "headline": "Haikuform API", "publisher": {"@id": SITE + "/#org"}, "dateModified": UPDATED_ISO}], priority=0.7)

def webhooks():
    reg = 'curl -X POST https://[API base URL]/api/v1/hooks \\\n  -H "Authorization: Bearer fc_live_your_key_here" \\\n  -H "Content-Type: application/json" \\\n  -d \'{"form_id": "FORM_ID", "url": "https://example.com/haikuform"}\''
    verify = '''import crypto from "node:crypto";

// rawBody: the request body exactly as received, before JSON parsing
function isFromHaikuform(rawBody, signatureHeader, secret) {
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(signatureHeader || "");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}'''
    body = f'''<div class="callout good"><b>Every plan</b>Webhooks are on the Free plan and every paid plan.</div>
<h2>Register a webhook</h2><p>Add one in the app from the form's <b>Integrations</b> tab, or with the API using a key that has the <code>hooks:write</code> scope:</p>{code(reg)}
<h2>What you receive</h2><p>Haikuform sends a <code>POST</code> request with a JSON body for each new response. {tbd("List the events and show a sample JSON payload")}</p>
<h2>Check the signature</h2><p>Every webhook carries an HMAC signature header made with your webhook's secret. Check it before you trust the data. {tbd("Header name and exact signing method, for example HMAC SHA-256 of the raw body, hex encoded")}</p>{code(verify)}
<h2>Retries</h2><p>If your endpoint doesn't answer with a 2xx status, Haikuform tries again with backoff. {tbd("How many retries, how far apart, and when a failing webhook is turned off")}</p>
<h2>Best practice</h2><ul><li>Answer with a 2xx status quickly and do slow work afterwards.</li><li>Treat repeated deliveries of the same response as one: use the response ID.</li><li>Use HTTPS for your endpoint.</li></ul>
<h2>Remove a webhook</h2><p>Delete it in the app, or call <code>DELETE /hooks/{{id}}</code>.</p>'''
    doc_page("/developers/webhooks", "Haikuform webhooks: get responses in real time", "Register a webhook and Haikuform sends each new response to your URL as it arrives, signed with HMAC and retried on failure.",
             [("Developers", "/developers"), ("Webhooks", "/developers/webhooks")], dev_nav("/developers/webhooks"), "Webhooks",
             "A webhook sends a response to your server the moment someone submits a form, so you don't have to keep asking the API for new data.", body, priority=0.6)

# ---------------------------------------------------------------- guides
GUIDES = [
 ("survey-questions", "How to write survey questions that get honest answers", "Seven rules for clear, unbiased survey questions, with before and after examples.",
  """<p>A survey is only as good as its questions. Unclear or leading questions give you answers you can't trust, however many people reply. These rules fix most problems.</p>
<h2>1. Ask one thing at a time</h2><p>"How happy are you with our price and delivery?" mixes two questions, and the answer tells you about neither. Split it into one question about price and one about delivery.</p>
<h2>2. Don't lead the answer</h2><p>"How much did you enjoy our new menu?" assumes they enjoyed it. Ask "How would you rate our new menu?" with a balanced scale instead.</p>
<h2>3. Use plain words</h2><p>Write the way your respondents talk. Swap jargon and internal names for everyday words, and keep each question under about 20 words.</p>
<h2>4. Balance your scales</h2><p>Give as many positive options as negative ones, with a clear middle. A 5-point scale from "Very unhappy" to "Very happy" works for most questions.</p>
<h2>5. Cover every answer</h2><p>In multiple-choice questions, make sure every respondent can find their answer. Add "Other" or "Not sure" where people might not fit your options.</p>
<h2>6. Put easy questions first</h2><p>Start with simple, interesting questions and save personal ones, like age or income, for the end, when people are already invested.</p>
<h2>7. Test before you send</h2><p>Ask two or three people to fill in the survey and say what confused them. Fix those questions before anyone else sees them.</p>
<h2>Try it in Haikuform</h2><p>Haikuform shows one question at a time, which keeps each question focused. Start from a <a href="/templates/customer-feedback">feedback template</a> or use the <a href="/tools/survey-question-generator">survey question generator</a>.</p>""",
  ["completion-rate", "nps-survey"]),
 ("completion-rate", "How to raise your form completion rate", "Practical ways to get more people to finish your form, from fewer questions to better design.",
  """<p>Your completion rate is the share of people who start your form and submit it. Every question, every unclear label and every slow page loses some of them. Here's how to keep more.</p>
<h2>Cut every question you don't need</h2><p>For each question, ask what you'll do with the answer. If nothing, remove it. You can often collect the rest later, once someone is a customer.</p>
<h2>Show one question at a time</h2><p>A long page of fields looks like work. One question at a time feels like a conversation and works better on a phone.</p>
<h2>Use logic to skip what doesn't apply</h2><p><a href="/help/conditional-logic">Conditional logic</a> hides questions that don't fit a person's earlier answers, so everyone sees a shorter form.</p>
<h2>Explain why you ask</h2><p>A short description under a sensitive question, such as a phone number, tells people why you need it and makes them more likely to answer.</p>
<h2>Watch where people drop off</h2><p>Look at drop-off by question on your form's results. If one question loses many people, reword it, make it optional or move it later.</p>
<h2>Save unfinished answers</h2><p>With <a href="/help/unfinished-responses">unfinished responses</a> you can see what people typed before they left, and learn what stopped them.</p>""",
  ["survey-questions", "lead-form"]),
 ("razorpay-upi-payments", "How to collect payments in a form with Razorpay and UPI", "Take UPI, card and net banking payments in a form, with no extra Haikuform fee.",
  """<p>If your customers are in India, UPI is often the easiest way for them to pay. With Haikuform and your own Razorpay account, you can take UPI, cards and net banking inside a form.</p>
<h2>What you need</h2><ul><li>A Razorpay account in your business's name.</li><li>A Haikuform account. Payments work on every plan, with a 0% Haikuform fee. Razorpay's own fees still apply.</li></ul>
<h2>Set it up</h2><ol class="doc-steps"><li>Connect Razorpay from the form's <b>Integrations</b> tab.</li><li>Add a <b>Payment</b> question to your form.</li><li>Set a fixed amount, or link the amount to answers so the total adds up.</li><li>Publish the form and make a test payment in Razorpay's test mode.</li></ol>
<h2>Good practice</h2><ul><li>Show the amount and what it's for before the payment step.</li><li>Ask for the details you need, such as name and phone, before payment, so a failed payment doesn't lose them.</li><li>Send a confirmation email that repeats what they paid for.</li></ul>
<h2>Refunds</h2><p>Payments go to your Razorpay account, so you refund them from your Razorpay dashboard.</p>
<p>See the full steps in the help article on <a href="/help/collect-payments">collecting payments</a>.</p>""",
  ["lead-form", "google-sheets-guide"]),
 ("lead-form", "How to build a lead form that books the call", "Qualify leads in a few questions and let the good ones book a call straight away.",
  """<p>A lead form should do more than collect an email. The best ones ask a few qualifying questions and let the right people book a call while they're still interested.</p>
<h2>Ask the four questions that matter</h2><p>Most sales teams need to know who someone is, what they need, their budget and their timeline. Keep it to those, plus contact details.</p>
<h2>Score the answers</h2><p>Give points to answers that fit your best customers, such as a larger budget or a near timeline. Haikuform adds them up as people answer.</p>
<h2>Route by score</h2><p>Use logic to send high scores to a booking question, so they pick a time with your team on the spot. Send everyone else a helpful guide or a follow-up email.</p>
<h2>Send leads where sales works</h2><p>Connect your CRM, such as HubSpot, Salesforce, Zoho CRM or Pipedrive, and add a Slack alert for hot leads. See <a href="/integrations">integrations</a>.</p>
<p>Start from the <a href="/templates/lead-generation/lead-capture-form">lead capture form template</a> or read more about <a href="/lead-generation">lead generation forms</a>.</p>""",
  ["completion-rate", "razorpay-upi-payments"]),
 ("nps-survey", "How to run an NPS survey from start to finish", "Ask the question, work out your score and act on what customers tell you.",
  """<p>Net Promoter Score (NPS) measures how likely customers are to recommend you. It's one question, but getting value from it takes a little planning.</p>
<h2>Ask the question</h2><p>"How likely are you to recommend us to a friend or colleague?" on a scale from 0 to 10. Follow it with one open question: "What's the main reason for your score?"</p>
<h2>Pick the right moment</h2><p>Ask after people have used your product or service enough to judge it, such as a few weeks after purchase. Avoid asking straight after a support problem.</p>
<h2>Work out your score</h2><p>Promoters score 9 or 10, passives 7 or 8, and detractors 0 to 6. NPS is the percentage of promoters minus the percentage of detractors, from -100 to 100. Use the free <a href="/tools/nps-calculator">NPS calculator</a>.</p>
<h2>Act on it</h2><ul><li>Thank promoters and ask for a review or a referral.</li><li>Contact detractors quickly and fix what went wrong.</li><li>Group the open answers into themes and fix the biggest one first.</li></ul>
<h2>Track it over time</h2><p>One score means little on its own. Ask the same question every quarter and watch the trend.</p>
<p>Start from the <a href="/templates/customer-feedback/nps-survey-form">NPS survey template</a>.</p>""",
  ["survey-questions", "completion-rate"]),
 ("google-sheets-guide", "How to send form responses to Google Sheets", "Get a new row in a Google Sheet for every response, automatically.",
  """<p>Many teams already work in Google Sheets. Haikuform can add a row to a sheet for every response, on every plan, so nobody has to copy answers by hand.</p>
<h2>Connect a sheet</h2><ol class="doc-steps"><li>Open your form's <b>Integrations</b> tab.</li><li>Choose Google Sheets and sign in with your Google account.</li><li>Pick an existing sheet or create a new one.</li><li>Send a test response and check the new row.</li></ol>
<h2>Tips</h2><ul><li>Don't rename or reorder the columns Haikuform creates, or new rows may land in the wrong place.</li><li>Use a separate tab for your formulas and charts, so they don't clash with new rows.</li><li>Share the sheet only with people who should see the answers.</li></ul>
<h2>If rows stop appearing</h2><p>Reconnect Google Sheets. This usually happens when the Google sign-in expires or the sheet is moved.</p>
<p>More detail in the help article on <a href="/help/google-sheets">Google Sheets</a>.</p>""",
  ["razorpay-upi-payments", "lead-form"]),
]

def guide_nav(active):
    return '<nav class="docs-nav" aria-label="Guides"><a href="/guides" style="font-weight:700">All guides</a><h5>Guides</h5>' + "".join(
        f'<a href="/guides/{g[0]}"{" class=on aria-current=page" if g[0] == active else ""}>{e(g[1].replace("How to ", "").capitalize())}</a>' for g in GUIDES) + '<h5>More</h5><a href="/glossary">Glossary</a><a href="/tools">Free tools</a></nav>'

def guides():
    G = {g[0]: g for g in GUIDES}
    for slug, title, summary, body, rel in GUIDES:
        relh = '<h2>Related guides</h2><div class="grid g2">' + "".join(f'<a class="card card-link" href="/guides/{r}"><h3>{e(G[r][1])}</h3><p>{e(G[r][2])}</p></a>' for r in rel) + "</div>"
        relh += '<div class="callout" style="margin-top:28px"><b>Try it free</b>Build the form from this guide in Haikuform. <a href="' + SIGNUP + '">Start free</a>.</div>'
        crumbs = [("Guides", "/guides"), (title, f"/guides/{slug}")]
        schema = [{"@type": "Article", "headline": title, "description": summary, "dateModified": UPDATED_ISO, "publisher": {"@id": SITE + "/#org"}, "author": {"@id": SITE + "/#org"}}]
        doc_page(f"/guides/{slug}", f"{title} | Haikuform", summary, crumbs, guide_nav(slug), e(title), e(summary), body + relh, schema=schema, priority=0.6)
    crumbs = [("Guides", "/guides")]
    cards_ = "".join(f'<a class="card card-link" href="/guides/{g[0]}"><h3>{e(g[1])}</h3><p>{e(g[2])}</p></a>' for g in GUIDES)
    body = f'''{hero("Guides", "Guides", "Practical, step-by-step guides to getting more and better responses.", ("Start free", SIGNUP), ("Help centre", "/help"), "", crumbs=crumbs)}
<section class="sec-tight"><div class="wrap"><div class="grid g3">{cards_}</div></div></section>{cta()}'''
    page("/guides", "Guides to better forms and surveys | Haikuform", "Practical guides on writing questions, raising completion rates, collecting payments and running surveys.", body, crumbs=crumbs, priority=0.6)

# ---------------------------------------------------------------- glossary
TERMS = [
 ("conditional-logic", "Conditional logic", "Showing or skipping questions in a form based on earlier answers.",
  "Conditional logic, also called branching or skip logic, changes what a person sees next based on what they've already answered. It keeps forms short, because people only see the questions that apply to them.",
  "A registration form asks \"Will you join the dinner?\" Anyone who answers yes sees a question about dietary needs. Anyone who answers no skips it.",
  ("/help/conditional-logic", "Show or skip questions with logic")),
 ("conversational-form", "Conversational form", "A form that shows one question at a time, like a chat.",
  "A conversational form shows one question at a time, often with friendly wording, instead of a long page of fields. Many people find it easier to fill in, especially on a phone.",
  "Instead of a page with ten fields, a booking form asks \"What's your name?\", then \"Which day suits you?\", one screen at a time.",
  ("/form-builder", "Haikuform form builder")),
 ("net-promoter-score", "Net Promoter Score (NPS)", "A loyalty score from the question \"How likely are you to recommend us?\"",
  "Net Promoter Score asks customers how likely they are to recommend you, from 0 to 10. Promoters answer 9 or 10, passives 7 or 8 and detractors 0 to 6. NPS is the percentage of promoters minus the percentage of detractors, so it runs from -100 to 100.",
  "Out of 100 replies, 50 are promoters, 30 passives and 20 detractors. NPS is 50 minus 20, which is 30.",
  ("/tools/nps-calculator", "Free NPS calculator")),
 ("completion-rate", "Completion rate", "The share of people who start a form and submit it.",
  "Completion rate is the number of submitted forms divided by the number of people who started the form. It shows how much a form loses people along the way.",
  "If 400 people start a form and 300 submit it, the completion rate is 75%.",
  ("/guides/completion-rate", "How to raise your form completion rate")),
 ("hidden-fields", "Hidden fields", "Values passed into a form through its link, such as a campaign source.",
  "Hidden fields carry information into a form without asking the person for it. The value usually comes from the form's link, and it's saved with the response.",
  "A link ending in ?source=newsletter records \"newsletter\" with every response that came through it, so you know which campaign worked.",
  ("/features", "Haikuform features")),
 ("webhook", "Webhook", "A message one app sends another when something happens.",
  "A webhook is an automatic message from one app to another, sent the moment an event happens. Instead of checking for new data again and again, the receiving app is told straight away.",
  "When someone submits a form, Haikuform sends the response to your server's URL, which adds it to your own database.",
  ("/developers/webhooks", "Haikuform webhooks")),
 ("lead-qualification", "Lead qualification", "Deciding which enquiries are worth following up first.",
  "Lead qualification sorts new enquiries by how likely they are to become customers, so a sales team spends time on the best ones first. It usually looks at need, budget, authority and timeline.",
  "A lead form gives points for a larger budget and a near start date. Leads above a set score can book a sales call straight away.",
  ("/guides/lead-form", "How to build a lead form that books the call")),
 ("opinion-scale", "Opinion scale", "A question that asks people to rate something on a numbered scale.",
  "An opinion scale asks people to pick a number on a scale, such as 1 to 5 or 0 to 10, often with labels at each end. It turns opinions into numbers you can compare.",
  "\"How easy was it to book your appointment?\" from 1 (Very hard) to 5 (Very easy).",
  ("/help/question-types", "Question types")),
]

def glossary():
    for slug, term, short, defn, ex, rel in TERMS:
        crumbs = [("Glossary", "/glossary"), (term, f"/glossary/{slug}")]
        others = "".join(f'<a href="/glossary/{t[0]}">{e(t[1])}</a>' for t in TERMS if t[0] != slug)
        body = f'''<section class="page-hero"><div class="wrap narrow-wrap">{crumbs_html(crumbs)}<span class="eyebrow">Glossary</span><br><h1>What is {e(term)}?</h1><p class="lede">{e(short)}</p></div></section>
<section class="sec-tight"><div class="wrap narrow-wrap doc"><h2>Definition</h2><p>{e(defn)}</p><h2>Example</h2><p>{e(ex)}</p>
<h2>In Haikuform</h2><p>Read more: <a href="{rel[0]}">{e(rel[1])}</a>.</p>
<h2>More terms</h2><p class="glossary-more">{others}</p></div></section>{cta()}'''
        schema = [{"@type": "DefinedTerm", "name": term, "description": defn, "inDefinedTermSet": SITE + "/glossary"}]
        page(f"/glossary/{slug}", f"What is {term}? Definition and example | Haikuform", f"{short} A plain definition with an example.", body, crumbs=crumbs, schema=schema, priority=0.5)
    crumbs = [("Glossary", "/glossary")]
    items = "".join(f'<a class="card card-link" href="/glossary/{t[0]}"><h3>{e(t[1])}</h3><p>{e(t[2])}</p></a>' for t in sorted(TERMS, key=lambda t: t[1]))
    body = f'''{hero("Glossary", "Forms and surveys glossary", "Plain-English definitions of the terms you'll meet when building forms and surveys.", ("Start free", SIGNUP), ("Guides", "/guides"), "", crumbs=crumbs)}
<section class="sec-tight"><div class="wrap"><div class="grid g4">{items}</div></div></section>'''
    schema = [{"@type": "DefinedTermSet", "@id": SITE + "/glossary", "name": "Forms and surveys glossary", "hasDefinedTerm": [{"@type": "DefinedTerm", "name": t[1], "url": SITE + f"/glossary/{t[0]}"} for t in TERMS]}]
    page("/glossary", "Forms and survey glossary | Haikuform", "Plain definitions of form, survey and data collection terms, from conditional logic to NPS.", body, crumbs=crumbs, schema=schema, priority=0.5)

# ---------------------------------------------------------------- tools
QBANK = {
 "Customer satisfaction": [("Rating", "Overall, how satisfied are you with us?"), ("Opinion scale", "How easy was it to get what you needed today?"), ("Multiple choice", "What did you buy or use today?"), ("Long text", "What did we do well?"), ("Long text", "What's one thing we could do better?"), ("Yes/no", "Would you use us again?")],
 "Net Promoter Score": [("NPS", "How likely are you to recommend us to a friend or colleague?"), ("Long text", "What's the main reason for your score?"), ("Multiple choice", "Which of these matters most to you?"), ("Long text", "What would make you more likely to recommend us?")],
 "Employee engagement": [("Opinion scale", "I'd recommend this company as a great place to work."), ("Opinion scale", "I have what I need to do my job well."), ("Opinion scale", "My manager gives me useful feedback."), ("Opinion scale", "I see myself working here in a year."), ("Long text", "What's one thing that would make your work better?")],
 "Event feedback": [("Rating", "How would you rate the event overall?"), ("Multiple choice", "Which session was most useful?"), ("Opinion scale", "How likely are you to come next time?"), ("Long text", "What should we change for next time?")],
 "Product feedback": [("Multiple choice", "How often do you use the product?"), ("Opinion scale", "How well does it meet your needs?"), ("Multiple choice", "Which feature do you use most?"), ("Long text", "What's missing that you'd pay for?"), ("Multiple choice", "How would you feel if you could no longer use it?")],
 "Market research": [("Multiple choice", "How do you solve this problem today?"), ("Opinion scale", "How big a problem is this for you?"), ("Multiple choice", "How much do you spend on it each month?"), ("Multiple choice", "Who decides on this purchase?"), ("Long text", "What would the ideal solution look like?")],
}
FORMS = {
 "Contact form": (["Name", "Email", "What's this about? (dropdown)", "Message"], "/templates/contact-website/website-contact-form"),
 "Lead form": (["Name", "Work email", "Company", "What do you need help with?", "Budget (multiple choice)", "Timeline (multiple choice)", "Book a call (booking, for qualified leads)"], "/templates/lead-generation/lead-capture-form"),
 "Event registration": (["Name", "Email", "Ticket type (multiple choice)", "Dietary needs", "Payment"], "/templates/events/event-registration-form"),
 "Job application": (["Name", "Email", "Phone", "Role you're applying for", "CV upload", "Why do you want this role?", "Earliest start date"], "/templates/hr-recruiting/job-application-form"),
 "Order form": (["Product (multiple choice with prices)", "Quantity", "Delivery address", "Phone", "Payment"], "/templates/orders-payments/product-order-form"),
 "Appointment booking": (["Name", "Phone", "Service (multiple choice)", "Pick a time (booking)", "Anything we should know?"], "/templates/bookings/salon-appointment-booking-form"),
 "Feedback survey": (["Overall rating", "What did you like?", "What could be better?", "May we contact you? (yes/no)"], "/templates/customer-feedback/csat-customer-satisfaction-survey"),
 "Quiz": (["Name", "Question 1 (multiple choice, scored)", "Question 2 (multiple choice, scored)", "Question 3 (multiple choice, scored)", "Score and answer review on the ending"], "/templates/trivia-quizzes/general-knowledge-trivia-quiz"),
}

TOOLS = [
 ("form-generator", "Free form generator", "Pick the form you need and get a ready list of questions, then open a matching template in Haikuform.", "build"),
 ("nps-calculator", "NPS calculator", "Enter how many people gave each score and get your Net Promoter Score.", "chart"),
 ("sample-size-calculator", "Survey sample size calculator", "Work out how many responses you need for a reliable survey result.", "users"),
 ("survey-question-generator", "Survey question generator", "Proven questions for common surveys, ready to copy.", "pen"),
]

def tool_page(slug, title, desc, h1, lede, inner, script, faq):
    crumbs = [("Free tools", "/tools"), (h1, f"/tools/{slug}")]
    body = f'''<section class="page-hero"><div class="wrap narrow-wrap">{crumbs_html(crumbs)}<span class="eyebrow">Free tool</span><br><h1>{e(h1)}</h1><p class="lede">{lede}</p></div></section>
<section class="sec-tight"><div class="wrap narrow-wrap"><div class="card tool-card">{inner}</div>
<div class="callout" style="margin-top:24px"><b>Turn this into a real form. Free.</b>Build it in Haikuform in a few minutes, with one question at a time, logic and unlimited responses within fair use. <a href="{SIGNUP}">Start free</a>.</div></div></section>
{faq_html(faq)}<script>{script}</script>'''
    schema = [{"@type": "WebApplication", "name": h1, "applicationCategory": "BusinessApplication", "operatingSystem": "Any", "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}, "url": SITE + f"/tools/{slug}"}]
    page(f"/tools/{slug}", title, desc, body, crumbs=crumbs, faq=faq, schema=schema, priority=0.6)

def tools():
    # Form generator
    opts = "".join(f"<option>{e(k)}</option>" for k in FORMS)
    inner = f'''<label class="tool-label" for="fg-type">What do you need?</label><select id="fg-type" class="tool-input">{opts}</select>
<ol id="fg-out" class="doc-steps" style="margin-top:20px"></ol><a id="fg-link" class="btn btn-red" href="/templates">Use this template</a>
<p class="small muted" style="margin-top:14px">Want a form drafted from your own description? The <a href="/ai-form-builder">AI form builder</a> in Haikuform writes one from a sentence.</p>'''
    data = json.dumps({k: v for k, v in FORMS.items()})
    script = f"(function(){{var D={data},s=document.getElementById('fg-type'),o=document.getElementById('fg-out'),l=document.getElementById('fg-link');function r(){{var d=D[s.value];o.innerHTML='';d[0].forEach(function(q){{var li=document.createElement('li');li.textContent=q;o.appendChild(li)}});l.href=d[1]}}s.addEventListener('change',r);r()}})();"
    tool_page("form-generator", "Free form generator: questions for any form | Haikuform", "Free form generator: pick a contact form, lead form, registration, order form or survey and get the questions to ask. No sign-up needed.",
              "Free form generator", "Pick the form you need and get the questions to ask, then open a ready template. No sign-up needed.", inner, script,
              [("Is this form generator free?", "Yes. Use it as often as you like, with no account."),
               ("Can it write a form from my own description?", 'This page gives proven question lists. To draft a form from a sentence, use the <a href="/ai-form-builder">AI form builder</a> inside Haikuform.')])
    # NPS
    inner = '''<p class="small muted" style="margin-top:0">Enter how many people chose each score.</p><div class="nps-grid">''' + "".join(f'<label><span>{i}</span><input type="number" min="0" inputmode="numeric" value="0" data-s="{i}"></label>' for i in range(11)) + '''</div>
<div class="tool-result" aria-live="polite"><div><span class="small muted">Your NPS</span><b id="nps-v">–</b></div><div><span class="small muted">Promoters</span><b id="nps-p">0%</b></div><div><span class="small muted">Passives</span><b id="nps-m">0%</b></div><div><span class="small muted">Detractors</span><b id="nps-d">0%</b></div></div>
<p class="small muted" id="nps-n" style="margin-bottom:0">0 responses</p>'''
    script = "(function(){var ins=document.querySelectorAll('[data-s]');function c(){var t=0,p=0,d=0;ins.forEach(function(i){var n=Math.max(0,parseInt(i.value,10)||0),s=+i.dataset.s;t+=n;if(s>=9)p+=n;else if(s<=6)d+=n});var f=function(x){return t?Math.round(x/t*100):0};document.getElementById('nps-v').textContent=t?Math.round((p-d)/t*100):'–';document.getElementById('nps-p').textContent=f(p)+'%';document.getElementById('nps-m').textContent=f(t-p-d)+'%';document.getElementById('nps-d').textContent=f(d)+'%';document.getElementById('nps-n').textContent=t+' responses'}ins.forEach(function(i){i.addEventListener('input',c)});c()})();"
    tool_page("nps-calculator", "Free NPS calculator: work out your Net Promoter Score | Haikuform", "Free NPS calculator. Enter how many people gave each score from 0 to 10 and get your Net Promoter Score, promoters and detractors.",
              "NPS calculator", "Enter how many people gave each score from 0 to 10 and get your Net Promoter Score.", inner, script,
              [("How is NPS calculated?", "Promoters score 9 or 10 and detractors 0 to 6. NPS is the percentage of promoters minus the percentage of detractors."),
               ("What is a good NPS?", "Any score above 0 means you have more promoters than detractors. What counts as good varies by industry, so compare your score with your own past results first."),
               ("How do I run an NPS survey?", 'Read <a href="/guides/nps-survey">how to run an NPS survey</a> or start from the <a href="/templates/customer-feedback/nps-survey-form">NPS survey template</a>.')])
    # Sample size
    inner = '''<div class="tool-row"><label class="tool-label">Population size<input class="tool-input" id="ss-pop" type="number" min="1" value="10000" inputmode="numeric"></label>
<label class="tool-label">Confidence level<select class="tool-input" id="ss-conf"><option value="1.645">90%</option><option value="1.96" selected>95%</option><option value="2.576">99%</option></select></label>
<label class="tool-label">Margin of error (%)<input class="tool-input" id="ss-moe" type="number" min="1" max="20" value="5" inputmode="decimal"></label></div>
<div class="tool-result" aria-live="polite"><div><span class="small muted">Responses you need</span><b id="ss-out">–</b></div></div>
<p class="small muted" style="margin-bottom:0">Assumes a 50% response split, the most cautious choice.</p>'''
    script = "(function(){var P=document.getElementById('ss-pop'),C=document.getElementById('ss-conf'),M=document.getElementById('ss-moe'),O=document.getElementById('ss-out');function c(){var N=parseFloat(P.value),z=parseFloat(C.value),m=parseFloat(M.value)/100;if(!(N>0&&m>0)){O.textContent='–';return}var n0=z*z*.25/(m*m),n=n0/(1+(n0-1)/N);O.textContent=Math.ceil(n).toLocaleString()}[P,C,M].forEach(function(x){x.addEventListener('input',c)});c()})();"
    tool_page("sample-size-calculator", "Free survey sample size calculator | Haikuform", "Free survey sample size calculator. Enter your population, confidence level and margin of error to see how many responses you need.",
              "Survey sample size calculator", "Enter your population, confidence level and margin of error to see how many responses you need.", inner, script,
              [("What is a sample size?", "The number of completed responses you need for your results to reflect the whole group within a margin of error."),
               ("Which confidence level should I use?", "95% is the usual choice. Use 99% when a wrong conclusion would be costly."),
               ("Is this the number of people I should invite?", "No, it's the number of completed responses. Invite more people, because not everyone replies.")])
    # Question generator
    opts = "".join(f"<option>{e(k)}</option>" for k in QBANK)
    inner = f'''<label class="tool-label" for="qg-type">What kind of survey?</label><select id="qg-type" class="tool-input">{opts}</select>
<ul id="qg-out" class="qg-list"></ul><button class="btn btn-line btn-sm" type="button" id="qg-copy">Copy questions</button> <span class="small muted" id="qg-msg" role="status"></span>'''
    data = json.dumps(QBANK)
    script = f"(function(){{var D={data},s=document.getElementById('qg-type'),o=document.getElementById('qg-out');function r(){{o.innerHTML='';D[s.value].forEach(function(q){{var li=document.createElement('li'),b=document.createElement('span');b.className='badge';b.textContent=q[0];li.appendChild(b);li.appendChild(document.createTextNode(' '+q[1]));o.appendChild(li)}})}}s.addEventListener('change',r);r();document.getElementById('qg-copy').onclick=function(){{var t=D[s.value].map(function(q){{return q[1]}}).join('\\n');(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){{document.getElementById('qg-msg').textContent='Copied.'}},function(){{document.getElementById('qg-msg').textContent='Select the questions and copy them.'}})}}}})();"
    tool_page("survey-question-generator", "Free survey question generator | Haikuform", "Free survey question generator: proven questions for customer satisfaction, NPS, employee engagement, event and product feedback surveys.",
              "Survey question generator", "Proven questions for common surveys, each with a suggested question type. Copy them or open a template.", inner, script,
              [("Can I change these questions?", "Yes. They're a starting point. Read <a href=\"/guides/survey-questions\">how to write survey questions</a> for tips."),
               ("How many questions should a survey have?", "As few as you need. Most short surveys work best with 5 to 10 questions.")])
    # Hub
    crumbs = [("Free tools", "/tools")]
    cards_ = "".join(f'<a class="card card-link" href="/tools/{t[0]}">{ic(t[3])}<h3>{e(t[1])}</h3><p>{e(t[2])}</p></a>' for t in TOOLS)
    body = f'''{hero("Free tools", "Free tools for better forms and surveys", "Small, free tools that help you write better questions and make sense of your answers. No account needed.", ("Start free", SIGNUP), ("Guides", "/guides"), "", crumbs=crumbs)}
<section class="sec-tight"><div class="wrap"><div class="grid g4">{cards_}</div></div></section>{cta()}'''
    page("/tools", "Free form and survey tools | Haikuform", "Free tools to write better forms and surveys: a form generator, an NPS calculator, a survey sample size calculator and a question generator. No sign-up needed.", body, crumbs=crumbs, priority=0.6)

def build():
    for c in COMP: compare_page(c)
    compare_hub(); developers(); webhooks(); guides(); glossary(); tools()
