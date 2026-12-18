# Batch 3: help centre (docs layout like fomr.io) and the support page.
# Only facts already stated on the site are used. Menu labels (Build, Publish, Responses, Integrations, Settings)
# must be checked against the live app before launch: see README.
import re
from lib import *

PLAN_ALL = '<div class="callout good"><b>Every plan</b>This works on the Free plan and on every paid plan.</div>'
def plan_from(p): return f'<div class="callout"><b>{p} and above</b>On the Free plan you can see this, but you need {p} or a higher plan to use it. <a href="/pricing">Compare plans</a>.</div>'

CATS = [
 ("getting-started", "Getting started", "Make your first form and bring in your team.", "spark"),
 ("building-forms", "Building forms", "Question types, logic, design and settings.", "build"),
 ("sharing", "Sharing and embedding", "Links, QR codes and embeds on your site.", "globe"),
 ("responses", "Responses", "Read, filter and export what people send.", "chart"),
 ("payments", "Payments and bookings", "Take payments and appointments on a form.", "pay"),
 ("integrations", "Integrations", "Send responses to the tools you already use.", "plug"),
 ("account", "Account and billing", "Plans, invoices and closing an account.", "users"),
 ("privacy", "Privacy and security", "Two-factor sign-in and data requests.", "lock"),
]

def S(*steps): return "<ol class=\"doc-steps\">" + "".join(f"<li>{s}</li>" for s in steps) + "</ol>"
def TS(*qa): return '<h2 id="troubleshooting">Troubleshooting</h2>' + "".join(f"<h3>{q}</h3><p>{a}</p>" for q, a in qa)

# slug, category, title, summary, plan callout, body html (h2s get ids automatically)
ARTICLES = [
 ("create-your-first-form", "getting-started", "Create your first form", "Start from a blank form, a template or a sentence for the AI, then publish it.", PLAN_ALL,
  "<h2>Pick a way to start</h2><p>From your dashboard, choose <b>New form</b>. You can start from a blank form, pick one of more than 900 templates, or describe the form in a sentence and let AI draft the questions for you to edit.</p>"
  + "<h2>Add and arrange questions</h2>" + S("Open the form and stay on the <b>Build</b> tab.", "Add a question and choose its type, such as short text, multiple choice or rating.", "Type the question, then add a description or an image if it helps.", "Drag questions to change their order.", "Mark the questions people must answer as required.")
  + "<h2>Choose how it looks</h2><p>Pick one question at a time, or a classic page with every question on it. Then set your colours, font and logo in the form's theme.</p>"
  + "<h2>Publish it</h2><p>When it's ready, publish the form and share its link. Changes you make later go live when you publish again.</p>"
  + TS(("My form doesn't show the latest changes", "Publish the form again. People see the last published version, not your draft."),
       ("I can't find a template I need", "Search the <a href=\"/templates\">template library</a> by job or industry, or start blank and ask AI to draft it.")),
  ["question-types", "share-a-form", "invite-your-team"]),
 ("invite-your-team", "getting-started", "Invite your team and set roles", "Add people to your workspace and choose what each person can do.", plan_from("Starter"),
  "<p>Each plan includes a number of seats: 1 on Free, 3 on Starter, 10 on Pro (more at $5 each), and unlimited on Business and Agency.</p><h2>Invite someone</h2>"
  + S("Open your workspace <b>Settings</b> and go to <b>Members</b>.", "Enter the person's email address and pick a role.", "Send the invite. They get an email with a link to join.")
  + "<h2>Roles</h2><p>Roles decide who can edit forms, who can only read responses and who can manage billing. Give each person the smallest role that lets them do their job.</p>"
  + TS(("The invite email didn't arrive", "Ask them to check their spam folder, then resend the invite from the members list."),
       ("I've run out of seats", "Remove someone who no longer needs access, or move to a plan with more seats on the <a href=\"/pricing\">pricing page</a>.")),
  ["two-factor-sign-in", "change-or-cancel-your-plan"]),
 ("question-types", "building-forms", "Question types", "The 30 question types and when to use each one.", PLAN_ALL,
  "<p>Haikuform has 30 question types. Most forms need only a few of them.</p><h2>Common types</h2><ul><li><b>Short and long text</b> for names, comments and open answers.</li><li><b>Email, phone and number</b>, which check the format as people type.</li><li><b>Multiple choice, checkboxes and dropdown</b> for picking from options.</li><li><b>Rating, opinion scale and NPS</b> for scores.</li><li><b>Date</b> for days and deadlines.</li><li><b>File upload and signature</b> for documents and consent.</li><li><b>Payment</b> to take money on the form.</li></ul>"
  + "<h2>Change a question's type</h2>" + S("Select the question on the <b>Build</b> tab.", "Choose a new type from the question's type menu.", "Check the answer options and settings, since some don't carry over between types.")
  + TS(("Answers I already collected look odd after a type change", "Earlier answers keep the type they were given in. Change types before you share the form where you can.")),
  ["conditional-logic", "create-your-first-form"]),
 ("conditional-logic", "building-forms", "Show or skip questions with logic", "Send people to different questions based on their answers.", PLAN_ALL,
  "<p>Logic lets one form serve different people. Someone who says they're a new customer can skip the questions meant for existing ones.</p><h2>Add a logic rule</h2>"
  + S("Select the question whose answer decides what happens next.", "Open its logic settings and add a rule.", "Choose the condition, for example <em>is</em> or <em>contains</em>, and the answer to match.", "Pick where people go when the rule matches.", "Preview the form and try each path.")
  + "<h2>Tips</h2><ul><li>Keep the default path for everyone the rules don't match.</li><li>Test every path in preview before you publish.</li></ul>"
  + TS(("People are skipping a question they should see", "Rules run in order. Check whether an earlier rule sends them past it."),),
  ["question-types", "create-your-first-form"]),
 ("share-a-form", "sharing", "Share a form by link or QR code", "Send your form as a link, a QR code or a social post.", PLAN_ALL,
  "<h2>Get the link</h2>" + S("Publish the form.", "Open the <b>Publish</b> tab.", "Copy the link, or set your own slug so the link is easy to read.")
  + "<h2>Use a QR code</h2><p>Download the form's QR code from the same tab and add it to posters, menus or event badges.</p>"
  + "<h2>Open and close on a date</h2><p>You can set a form to open and close on dates you choose, and show a message to anyone who arrives outside those dates.</p>"
  + TS(("The link says the form is closed", "Check the form's close date and response limit in its settings, then publish again."),),
  ["embed-a-form", "view-and-export-responses"]),
 ("embed-a-form", "sharing", "Embed a form on your website", "Put a form on your site inline, as a popup, a slide-in, a side tab or a button.", PLAN_ALL,
  "<h2>Choose an embed</h2><ul><li><b>Inline</b> sits inside your page.</li><li><b>Full page</b> fills the screen.</li><li><b>Popup and slide-in</b> open over your page, and can wait for a delay, a scroll or exit intent.</li><li><b>Side tab and button</b> stay out of the way until someone clicks.</li></ul>"
  + "<h2>Add it to your site</h2>" + S("Open the <b>Publish</b> tab and choose <b>Embed</b>.", "Pick the embed type and its options.", "Copy the code snippet.", "Paste it into your site's HTML where the form should appear.")
  + TS(("The embed is blank", "Check that you published the form, and that your site's security settings allow the embed."),
       ("The form is too tall or too short inline", "Change the height in the embed options and copy the code again.")),
  ["share-a-form", "google-sheets"]),
 ("view-and-export-responses", "responses", "View, filter and export responses", "Read answers one by one or as a table, then export them.", PLAN_ALL,
  "<h2>Read responses</h2><p>Open the form's <b>Responses</b> tab. You'll see each answer as it arrives, a summary for each question, and where people dropped off.</p>"
  + "<h2>Filter</h2><p>Filter by date or by an answer to find the responses you need.</p>"
  + "<h2>Export</h2>" + S("Apply any filters you want.", "Choose <b>Export</b>.", "Pick CSV, Excel or PDF.")
  + TS(("A response I expected isn't there", "Check your filters first. If the person didn't press submit, look in unfinished responses."),),
  ["unfinished-responses", "google-sheets"]),
 ("unfinished-responses", "responses", "Unfinished responses", "See answers from people who started your form but didn't submit it.", plan_from("Starter"),
  "<p>Unfinished responses show what people typed before they left, so you can see where a form loses people and follow up when you have their permission.</p>"
  + "<h2>Turn them on</h2>" + S("Open the form's <b>Settings</b>.", "Turn on unfinished responses.", "Tell respondents in your form's privacy note that answers are saved as they type.")
  + "<h2>Find them</h2><p>On the <b>Responses</b> tab, switch to unfinished responses. Each one shows the last question the person reached.</p>"
  + TS(("I don't see the option", "Unfinished responses need Starter or a higher plan."),),
  ["view-and-export-responses", "respondent-data-requests"]),
 ("collect-payments", "payments", "Collect payments on a form", "Take payments through your own Stripe, Razorpay or PayPal account.", PLAN_ALL,
  "<p>Payments work on every plan, and Haikuform adds a 0% fee. Your payment provider's own fees still apply.</p><h2>Set up payments</h2>"
  + S("Connect your Stripe, Razorpay or PayPal account from <b>Integrations</b>.", "Add a <b>Payment</b> question to your form.", "Set the amount, or link it to answers so the price adds up.", "Publish the form and make a test payment in your provider's test mode.")
  + TS(("The payment question says no account is connected", "Reconnect your payment account from <b>Integrations</b>, then publish again."),
       ("A customer wants a refund", "Refund them from your Stripe, Razorpay or PayPal dashboard. The money went to your account, not to Haikuform.")),
  ["take-bookings", "webhooks"]),
 ("take-bookings", "payments", "Take bookings and appointments", "Let people pick a time on your form, with or without payment.", PLAN_ALL,
  "<h2>Add a booking question</h2>" + S("Add a booking question to your form.", "Set the times you're available and how long each slot lasts.", "Connect your calendar so booked times sync both ways.", "Add a payment question if you charge for the appointment.")
  + TS(("Someone booked a time I'm busy", "Check that your calendar is connected and that the busy event is on the calendar you chose."),),
  ["collect-payments", "share-a-form"]),
 ("google-sheets", "integrations", "Send responses to Google Sheets", "Add a new row to a sheet for every response.", PLAN_ALL,
  "<h2>Connect a sheet</h2>" + S("Open the form's <b>Integrations</b> tab.", "Choose Google Sheets and sign in with your Google account.", "Pick an existing sheet or create a new one.", "Send a test response and check the new row.")
  + TS(("New responses stopped appearing", "Reconnect Google Sheets. This happens when the Google sign-in expires or the sheet is moved."),),
  ["webhooks", "view-and-export-responses"]),
 ("webhooks", "integrations", "Send responses to a webhook", "Post every response to your own URL, signed and retried.", PLAN_ALL,
  "<h2>Add a webhook</h2>" + S("Open the form's <b>Integrations</b> tab and choose <b>Webhooks</b>.", "Enter your endpoint URL.", "Copy the signing secret and keep it on your server.", "Send a test response.")
  + "<h2>Check the signature</h2><p>Each request carries an HMAC signature header. Check it with your signing secret before you trust the data. Failed deliveries are retried with backoff.</p>"
  + TS(("My endpoint gets the same response twice", "Retries can repeat a delivery. Use the response ID to ignore duplicates."),),
  ["google-sheets", "collect-payments"]),
 ("change-or-cancel-your-plan", "account", "Change or cancel your plan", "Upgrade, downgrade or cancel, and what happens to your forms.", PLAN_ALL,
  "<h2>Change your plan</h2>" + S("Open workspace <b>Settings</b> and go to <b>Billing</b>.", "Choose a new plan and billing period.", "Confirm the change.")
  + "<h2>Cancel</h2><p>Cancelling stops the next renewal. Your paid features stay on until the end of the period you've paid for, then the workspace moves to the Free plan. Your forms and responses stay.</p>"
  + '<p>Read the <a href="/legal/billing">billing policy</a> and the <a href="/legal/refunds">refunds and cancellation policy</a> for the details.</p>'
  + TS(("I was charged after cancelling", f"Check the date you cancelled against your renewal date, then email {EMAIL} with your invoice."),),
  ["delete-your-account", "invite-your-team"]),
 ("delete-your-account", "account", "Delete your account", "Close your account and remove your forms and responses.", PLAN_ALL,
  "<p>Deleting your account removes your forms, responses and files. You can't undo it, so export anything you need first.</p>"
  + S("Export the responses you want to keep.", "Cancel any paid plan.", "Open your account <b>Settings</b> and choose <b>Delete account</b>.", "Confirm by following the steps on screen.")
  + '<p>How long backups keep data after deletion is on the <a href="/legal/data-retention">data retention page</a>.</p>',
  ["change-or-cancel-your-plan", "respondent-data-requests"]),
 ("two-factor-sign-in", "privacy", "Turn on two-factor sign-in", "Protect your account with a code from an authenticator app.", PLAN_ALL,
  "<p>Two-factor sign-in is on every plan, for every member.</p>" + S("Open your account <b>Settings</b> and go to <b>Security</b>.", "Choose to turn on two-factor sign-in.", "Scan the QR code with an authenticator app.", "Enter the code the app shows.", "Save your backup codes somewhere safe.")
  + TS(("I lost my phone", f"Sign in with a backup code, then set up two-factor again. If you have no backup codes, email {EMAIL}."),),
  ["invite-your-team", "respondent-data-requests"]),
 ("respondent-data-requests", "privacy", "Handle a respondent's data request", "Find, export or delete what one person sent to your forms.", PLAN_ALL,
  "<p>For data sent to your forms, you are the controller and Haikuform processes it for you. When someone asks to see or delete their answers, you answer them, and Haikuform gives you the tools.</p>"
  + S("Open workspace <b>Settings</b>, then <b>Security</b>, then <b>Privacy requests</b>.", "Search for the person's email address.", "Export what they sent, or delete it.", "Reply to the person to confirm.")
  + '<p>Read more on the <a href="/legal/gdpr">GDPR page</a> and in the <a href="/legal/dpa">Data Processing Agreement</a>.</p>',
  ["delete-your-account", "unfinished-responses"]),
]

ICON_FALLBACK = "file"
def _ic(n):
    try: return ic(n)
    except Exception: return ic(ICON_FALLBACK)

def help_nav(active=None):
    out = ['<nav class="docs-nav" aria-label="Help articles"><a href="/help" style="font-weight:700">Help centre home</a>']
    for cid, name, _, _ in CATS:
        out.append(f"<h5>{e(name)}</h5>")
        for a in ARTICLES:
            if a[1] == cid:
                on = ' class="on" aria-current="page"' if a[0] == active else ""
                out.append(f'<a href="/help/{a[0]}"{on}>{e(a[2])}</a>')
    out.append('<h5>Need a person?</h5><a href="/support">Contact support</a></nav>')
    return "".join(out)

def add_ids(html):
    toc = []
    def rep(m):
        t = re.sub(r"<[^>]+>", "", m.group(1)); sid = re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")
        toc.append((sid, t)); return f'<h2 id="{sid}">{m.group(1)}</h2>'
    html = re.sub(r'<h2(?: id="[^"]*")?>(.*?)</h2>', rep, html)
    return html, toc

TITLE = {a[0]: a[2] for a in ARTICLES}
CATNAME = {c[0]: c[1] for c in CATS}

def article(a):
    slug, cat, title, summary, plan, body, related = a
    body, toc = add_ids(body)
    rel = "".join(f'<a class="card card-link" href="/help/{r}"><h3>{e(TITLE[r])}</h3><p>{e(next(x[3] for x in ARTICLES if x[0] == r))}</p></a>' for r in related)
    toc_html = '<aside class="docs-toc" aria-label="On this page"><h5>On this page</h5>' + "".join(f'<a href="#{i}">{e(t)}</a>' for i, t in toc) + '<a href="#related">Related articles</a></aside>'
    crumbs = [("Help centre", "/help"), (CATNAME[cat], f"/help#{cat}"), (title, f"/help/{slug}")]
    main = f'''<div class="docs help">{help_nav(slug)}<article class="doc">{crumbs_html(crumbs)}<span class="eyebrow">{e(CATNAME[cat])}</span>
<h1>{e(title)}</h1><p class="lede">{e(summary)}</p>{plan}{body}
<h2 id="related">Related articles</h2><div class="grid g2">{rel}</div>
<div class="callout" style="margin-top:32px"><b>Still stuck?</b><a href="/support">Contact support</a> and tell us which article you were following.</div>
</article>{toc_html}</div>'''
    schema = [{"@type": "TechArticle", "headline": title, "description": summary, "inLanguage": "en", "dateModified": UPDATED_ISO,
               "publisher": {"@id": SITE + "/#org"}, "mainEntityOfPage": SITE + f"/help/{slug}"}]
    page(f"/help/{slug}", f"{title} | Haikuform Help", summary, main, crumbs=crumbs, schema=schema, priority=0.4, main_class="docs-main")

def hub():
    sec = []
    for cid, name, blurb, icn in CATS:
        items = "".join(f'<li data-tpl="{e((a[2] + " " + a[3] + " " + name).lower())}"><a href="/help/{a[0]}">{e(a[2])}</a><span>{e(a[3])}</span></li>' for a in ARTICLES if a[1] == cid)
        sec.append(f'<div class="card help-cat" id="{cid}"><div class="help-cat-h">{_ic(icn)}<h2>{e(name)}</h2></div><p class="muted">{e(blurb)}</p><ul class="help-list">{items}</ul></div>')
    search = f'''<div class="help-search"><label class="sr" for="tpl-q">Search help articles</label>{ic("search")}<input id="tpl-q" type="search" placeholder='Search for answers, e.g. "connect Google Sheets"' autocomplete="off"><span class="small muted"><span id="tpl-count">{len(ARTICLES)}</span> articles</span></div>'''
    body = f'''<section class="page-hero center"><div class="wrap">{crumbs_html([("Help centre", "/help")])}<span class="eyebrow">Help centre</span><br><h1>How can we help?</h1><p class="lede">Short guides for building, sharing and managing your forms.</p>{search}</div></section>
<section class="sec-tight"><div class="wrap"><div class="grid g2 help-cats">{"".join(sec)}</div>
<div class="cta-band" style="margin-top:48px"><h2>Still stuck?</h2><p>Tell us what you were trying to do and we'll help.</p><div class="btns"><a class="btn btn-red" href="/support">Contact support</a><a class="btn btn-line" href="/status">Check system status</a></div></div></div></section>'''
    schema = [{"@type": "WebSite", "@id": SITE + "/#website", "url": SITE + "/", "name": "Haikuform"}]
    page("/help", "Help centre | Haikuform", "Guides for building forms, sharing them, reading responses, payments, integrations, billing and privacy in Haikuform.", body, crumbs=[("Help centre", "/help")], priority=0.6)

def support():
    crumbs = [("Support", "/support")]
    form = f'''<form class="card form-card" action="/api/support" method="post">
<h2 style="font-size:1.3rem;margin:0 0 4px">Send us a message</h2>
<label>Your email<input type="email" name="email" required autocomplete="email"></label>
<label>What do you need help with?<select name="topic" required><option value="">Choose one</option>{"".join(f"<option>{e(c[1])}</option>" for c in CATS)}<option>Something else</option></select></label>
<label>Link to the form (if it's about one)<input type="url" name="form_url" placeholder="https://"></label>
<label>What happened?<textarea name="message" rows="5" required placeholder="What you were trying to do, what you expected, and what happened instead"></textarea></label>
<button class="btn btn-red" type="submit">Send message</button>
<p class="small muted" style="margin:0">Or email <a href="mailto:{EMAIL}">{EMAIL}</a>.</p></form>'''
    side = f'''<div class="grid" style="gap:16px">
<a class="card card-link" href="/help"><h3>Help centre</h3><p>Step-by-step guides for every part of Haikuform. Most answers are here.</p></a>
<a class="card card-link" href="/status"><h3>System status</h3><p>Check whether something is down before you write in.</p></a>
<div class="card"><h3>Priority support</h3><p>Business and Agency plans get priority support. <a href="/pricing">Compare plans</a>.</p></div>
<a class="card card-link" href="/report-abuse"><h3>Report a form</h3><p>Seen a form used for phishing or scams? Report it here.</p></a>
</div>'''
    body = f'''<section class="page-hero"><div class="wrap">{crumbs_html(crumbs)}<span class="eyebrow">Support</span><br><h1>Get help from a person</h1><p class="lede">Tell us what's going on and include the form's link if it's about one. A person reads every message.</p></div></section>
<section class="sec-tight"><div class="wrap"><div class="support-grid">{form}{side}</div></div></section>'''
    faq = [("How do I reach Haikuform support?", f"Use the form on this page or email {EMAIL}. Include the link to the form if your question is about one."),
           ("Do paid plans get faster support?", "Business and Agency plans get priority support."),
           ("Where can I report a form that looks like a scam?", 'Use the <a href="/report-abuse">report a form</a> page. You don\'t need an account.')]
    page("/support", "Contact support | Haikuform", "Get help with Haikuform from a person: send a message, read the help centre or check system status.", body + faq_html(faq), crumbs=crumbs, faq=faq, priority=0.5)

def build():
    for a in ARTICLES: article(a)
    hub(); support()
