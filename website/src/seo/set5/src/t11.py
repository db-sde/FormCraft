from vcommon import *

def build():
    brand = scene_bars("Monthly price to remove the badge", [
        ("Haikuform Starter", 15, "$15 yearly", True), ("Youform Pro", 20, "$20 yearly", False),
        ("Tally Pro", 24, "$24", False), ("HeyForm Premium", 24, "$24", False), ("OpnForm Pro", 25, "$25 yearly", False)],
        "Bar chart of the monthly price to remove form branding: Haikuform Starter $15 billed yearly, Youform Pro $20 billed yearly, Tally Pro $24, HeyForm Premium $24, OpnForm Pro $25 billed yearly",
        note=f"From each pricing page, checked {C}. Tally's and HeyForm's prices are monthly; Tally gives 2 months off yearly. Self-hosted OpnForm and HeyForm builds have their own rules on branding; read each licence.")

    selfhost = scene_checklist("If you self-host, you own these", [
        "Server, backups and restore tests",
        "Security updates and version upgrades",
        "Email sending for notifications",
        "File storage for uploads",
        "Uptime when a form goes viral"],
        "A checklist of the jobs you take on when you self-host a form builder",
        cap="Self-hosting saves the subscription and moves the work to you. Price that time honestly before choosing it.")

    op = table(["OpnForm", "Price", "What you get"], [
        ("Free (cloud)", "$0", "Unlimited forms and submissions, 10 MB uploads, OpnForm branding"),
        ("Pro", "$25 a month yearly", "Branding off, custom domain, 50 MB uploads"),
        ("Business", "$67 a month yearly", "More team and advanced features"),
        ("Enterprise", "$220 a month yearly", "Largest cloud plan"),
        ("Self-hosted Community", "$0", "2 users, branding kept"),
        ("Self-hosted Enterprise licence", "$1,999 a year", "Removes Community limits"),
    ], caption=f"From OpnForm's own pricing page, checked {C}.")

    cmp = hl(table(["Tool", "Open source", "Free hosted plan", "Payments", "Paid from"], [
        ("Tally", "No", "Unlimited, fair use", "Free, Stripe", "$24 a month"),
        ("HeyForm", "Yes", "No, 7-day trial", "Yes, with a fee on lower plans", "$15 a month"),
        ("Youform", "No", "Unlimited", "Check plan", "$20 a month yearly"),
        ("Formbricks", "Yes, AGPLv3", "Self-host free; paid by quote", "No", "By quote"),
        ("LimeSurvey", "Yes", "Self-host free", "No", "$39 a month cloud"),
        ("<b>Haikuform</b>", "No", "Fair use 5,000 a month", "Free, 0% fee", "$15 a month yearly"),
    ], hl=-1, caption=f"From each tool's pricing page, checked {C}."))

    tools = "".join([
     card(1, "Tally", about="Tally is the tool OpnForm most resembles, and the most common reason people compare them. Its free plan has unlimited forms and submissions under fair use, logic, calculations, Stripe payments, signatures and uploads up to 10 MB, plus Zapier, Make and webhooks. It isn't open source, so there's no self-hosting.",
          verdict="you want OpnForm's style without running anything yourself."),
     hk(2, "Best hosted alternative with payments and bookings", [("Free plan", "Fair use 5,000 a month"), ("Badge off", "Starter, $15 yearly"), ("Payment fee", "0% on every plan"), ("Seats", "3 on Starter")],
      ["Logic, scoring, calculations and 30 question types free", "Stripe, Razorpay and PayPal with no platform fee", "Bookings and signatures in the same form", "Cheapest badge removal here at $15 a month billed yearly"],
      ["Not open source and can't be self-hosted", "Data is hosted in Sydney by default", "Free plan has 1 seat"],
      "you want a hosted builder with more built in and don't need the source code.",
      "If OpnForm appealed because it's simple and cheap, Haikuform is worth a look as a hosted option. The free plan covers logic, scoring, payments with no platform fee and bookings, with fair use of 5,000 responses a month, and Starter removes the badge and adds a custom domain for $15 a month billed yearly. If OpnForm appealed because it's open source, look at HeyForm or Formbricks instead."),
     card(3, "HeyForm", about="HeyForm is open source and free to self-host, with a hosted service from $15 a month ($180 a year). Hosted Basic charges a 3% commission on payments and Premium 1%; Business at $40 a month removes it. Its one-question-at-a-time style is closer to Typeform than OpnForm's.",
          verdict="you want open source with a conversational style."),
     card(4, "Youform", about="Youform is a newer hosted builder with an unlimited free plan in a one-question-at-a-time style. Pro is $20 a month billed yearly. It's not open source.",
          verdict="you want a free Typeform-style form, hosted."),
     card(5, "Formbricks", about="Formbricks is open source under AGPLv3 and aimed at product feedback: in-app surveys, website surveys and link surveys, with unlimited seats. Self-hosting is free; its paid plans are by quote.",
          verdict="you need in-product surveys rather than general forms."),
     card(6, "LimeSurvey", about="LimeSurvey is the veteran open-source survey tool, strong on research features like quotas and complex branching. Self-host the Community Edition free, or use its cloud from $39 a month with a choice of data country.",
          verdict="you're running research surveys and want open source."),
    ])

    body = f'''
<h2>OpnForm at a glance</h2>
<p>OpnForm is an open-source form builder with a hosted service. Its free cloud plan is generous: unlimited forms and submissions with uploads up to 10 MB, though the OpnForm badge stays on. You can also run it on your own server.</p>
{op}
<p>People look at alternatives for a few reasons. Some want features OpnForm doesn't focus on, such as payments without extra setup or bookings. Some found the self-hosted Community Edition's 2-user limit too tight and the Enterprise licence too big a step. Others just want to compare before committing a team's forms to one tool.</p>

<h2>Open source or hosted: decide this first</h2>
<p>The alternatives split into two camps. Open source (HeyForm, Formbricks, LimeSurvey) lets you run the tool on your own servers, read the code and keep data in-house. Hosted only (Tally, Youform, Haikuform) means someone else runs it and you pay with money instead of time. Neither is better; they suit different teams.</p>
{figure(selfhost)}
<p>Self-hosting makes sense when data must stay on your infrastructure, when you have someone who already runs servers, or when volume is high enough that per-plan pricing stings. It makes less sense for a small team whose forms matter but who has nobody on call.</p>

<h2>Comparison table</h2>
{cmp}

<h2>Each alternative reviewed</h2>
<p>We read each tool's own pricing and docs on {C}. Haikuform is our product; its card is clear that it isn't open source.</p>
{tools}

<h2>Free plans side by side</h2>
<p>OpnForm, Tally and Youform all offer unlimited submissions free, and Haikuform's fair use of 5,000 a month covers nearly every small team. So the free plans differ on other things. Uploads: OpnForm and Tally allow 10 MB per file, the same as Haikuform. Payments: Tally takes Stripe free, Haikuform takes Stripe, Razorpay and PayPal with no platform fee. Seats: Haikuform's free plan has one; check the others if several people edit forms. Branding stays on every free plan here, so if the badge matters, compare the first paid tier instead, which the chart above does.</p>

<h2>What open-source licences mean for you</h2>
<p>"Open source" covers different licences with different duties. AGPLv3, which Formbricks uses, requires you to share changes to the code if you offer the modified tool to others over a network. That rarely matters if you only run it internally, but it matters if you build a product on it. Read each project's licence and its rules on removing branding before you deploy; some keep the badge on community builds by licence, not by setting.</p>

<h2>Moving forms off OpnForm</h2>
{ol(["Export submissions from each form as CSV, whether you're on the cloud or self-hosted.",
     "Note each form's logic rules and hidden fields; these are the parts that take longest to rebuild.",
     "Rebuild in the new tool and re-create integrations: webhooks, Sheets, Notion or Slack.",
     "Update embeds and links on your site, then keep the OpnForm form live with a 'this form has moved' message for a few weeks.",
     "If you self-hosted, keep a database backup after you shut the server down, in case anyone asks for old records."])}

<h2>When to stay with OpnForm</h2>
<p>Stay if the free cloud plan covers you and the badge doesn't bother you, or if you self-host and the Community Edition's limits fit. Unlimited submissions free is genuinely rare. The case for moving is strongest when you need payments, bookings or a bigger team without the Enterprise licence.</p>

<h2>Verdict</h2>
<p>Tally is the best OpnForm alternative for a hosted, Tally-style builder with unlimited free submissions. HeyForm and Formbricks are the open-source picks. Haikuform is the best hosted option when you need payments with no platform fee, bookings and the cheapest badge removal, at $15 a month billed yearly.</p>
'''
    faq = [
     ("Is OpnForm free?", f"Yes. The cloud plan has unlimited forms and submissions with OpnForm branding and 10 MB uploads, per its pricing page checked {C}. The self-hosted Community Edition is also free for 2 users."),
     ("How much is OpnForm Pro?", "$25 a month billed yearly, which removes branding and adds a custom domain and 50 MB uploads."),
     ("What is the best OpnForm alternative?", "Tally for a hosted builder with unlimited free submissions. HeyForm or Formbricks if you want open source. Haikuform for payments, bookings and cheap badge removal."),
     ("Is there an open-source alternative to OpnForm?", "Yes: HeyForm, Formbricks and LimeSurvey can all be self-hosted for free."),
     ("Can I self-host Haikuform?", "No. Haikuform is a hosted service only."),
     ("Does HeyForm charge payment fees?", "On hosted plans, 3% on Basic and 1% on Premium, per its pricing page. Business at $40 a month has none."),
     ("What does the AGPLv3 licence require?", "If you modify the software and let others use it over a network, you must share your changes. It rarely affects internal use."),
    ]
    alt_page("opnform-alternatives", "6 OpnForm alternatives, open source and hosted (2026) | Haikuform",
      "OpnForm alternatives compared, open source and hosted: Tally, Haikuform, HeyForm, Youform, Formbricks and LimeSurvey, with prices and licences checked December 2026.",
      "The best OpnForm alternatives in 2026", "Decide between running it yourself and having it run for you, then compare.",
      "The best OpnForm alternative for a hosted, simple builder is Tally, with unlimited free submissions under fair use. For open source you can self-host, HeyForm and Formbricks are the strongest picks. Haikuform suits teams that want payments with no platform fee and bookings, and removes the badge for $15 a month billed yearly. OpnForm Pro is $25 a month billed yearly.",
      body, faq, items=["Tally", "Haikuform", "HeyForm", "Youform", "Formbricks", "LimeSurvey"],
      related=("tally-alternatives", f"{BASE}/heyform-alternatives", f"{BASE}/youform-alternatives", "best-free-form-builders"),
      lede_scene=figure(brand))
