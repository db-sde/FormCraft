from vcommon import *

def build():
    fees = scene_bars("Plan plus platform fee on $5,000 of payments a month", [
        ("Haikuform Free", 0, "$0 + 0%", True), ("HeyForm Business", 40, "$40 + 0%", False),
        ("HeyForm Premium", 74, "$24 + $50 (1%)", False), ("HeyForm Basic", 165, "$15 + $150 (3%)", False)],
        "Bar chart of plan price plus platform fee on $5,000 of form payments a month: Haikuform free with no fee, HeyForm Business $40 with no fee, HeyForm Premium $24 plus $50, HeyForm Basic $15 plus $150",
        note=f"From each pricing page, checked {C}. Monthly HeyForm prices. Payment processors such as Stripe charge their own fees on top with every tool; those aren't shown.")

    convo = scene_phone_custom([
        q(1, "Hi! What should we call you?", field("Priya")),
        q(2, "Nice to meet you, Priya. What brings you here?", opts("Book a class", "Ask a question", "Just browsing", pick=0)),
        q(3, "Which day suits you?", opts("Tuesday", "Thursday", "Saturday", pick=2)),
        done("See you Saturday, Priya", "We've sent the details to your email."),
    ], "A conversational form on a phone that uses the person's name in later questions",
       cap="One question at a time, with the person's answer piped into the next question. HeyForm, Youform, Typeform and Haikuform all build forms this way.")

    hf = table(["HeyForm hosted", "Monthly", "Yearly", "Responses", "Payment fee", "Branding off"], [
        ("Basic", "$15", "$180", "5,000", "3%", "No"),
        ("Premium", "$24", "$288", "20,000", "1%", "Yes, plus custom domain"),
        ("Business", "$40", "$480", "150,000", "0%", "Yes"),
        ("Self-hosted", "$0", "$0", "Your server", "None", "Your setup"),
    ], caption=f"From HeyForm's own pricing page, checked {C}. Hosted plans start with a 7-day trial; there's no free hosted plan.")

    cmp = hl(table(["Tool", "Free hosted plan", "Payment fee", "Open source", "Badge off from"], [
        ("Youform", "Unlimited", "Check its page", "No", "$20 a month yearly"),
        ("Tally", "Unlimited, fair use", "Check its page", "No", "$24 a month"),
        ("OpnForm", "Unlimited, badge on", "Check its page", "Yes", "$25 a month yearly"),
        ("<b>Haikuform</b>", "Fair use 5,000 a month", "0% on every plan", "No", "$15 a month yearly"),
        ("Fillout", "1,000 a month", "Check its page", "No", "$40 a month (Pro)"),
        ("Typeform", "10 a month", "Check its page", "No", "$56 a month yearly"),
    ], hl=-1, caption=f"From each tool's own pricing page, checked {C}. 'Check its page' means the page we read didn't state a platform fee clearly."))

    tools = "".join([
     card(1, "Youform", about="Youform is the closest hosted match to HeyForm's style: one question at a time, clean design, and an unlimited free plan, which HeyForm's hosted service doesn't have. Pro is $20 a month billed yearly. It's a newer product, so check the integrations you rely on.",
          verdict="you want HeyForm's style hosted and free."),
     card(2, "Tally", about="Tally isn't conversational by default; it shows questions on a page, though you can split them into steps. Its free plan is the most generous here, with unlimited submissions under fair use, logic, Stripe payments and Zapier, Make and webhooks.",
          verdict="you care more about a free plan than the one-at-a-time look."),
     hk(3, "Best HeyForm alternative for taking payments", [("Free plan", "Fair use 5,000 a month"), ("Payment fee", "0% on every plan"), ("Gateways", "Stripe, Razorpay, PayPal"), ("Badge off", "Starter, $15 yearly")],
      ["No platform fee on payments on any plan, free included", "One-at-a-time layout with answer piping and logic", "Bookings and signatures in the same form", "Badge off and a custom domain on Starter at $15 a month billed yearly"],
      ["Not open source; no self-hosting", "Hosted in Sydney by default", "Free plan has 1 seat"],
      "your forms take money and you don't want a cut taken.",
      "HeyForm's hosted Basic plan takes 3% of every payment, and Premium 1%. Haikuform takes no platform fee on any plan, so the free plan with Stripe, Razorpay or PayPal costs nothing beyond the processor's own charge. It also has fair use of 5,000 responses a month free, logic and answer piping in a one-question-at-a-time layout. If you chose HeyForm for open source, Haikuform won't replace that."),
     card(4, "OpnForm", about="OpnForm is the other open-source pick, with a free cloud plan (unlimited submissions, badge on) and a free self-hosted Community Edition for 2 users. Its layout is a classic form rather than conversational.",
          verdict="you want open source with a free hosted option."),
     card(5, "Fillout", about="Fillout supports one-question-at-a-time layouts as well as classic forms, with 1,000 responses a month free, payments and unlimited seats. It's strongest when responses feed Airtable or Notion.",
          verdict="you want flexible layouts and a database link."),
     card(6, "Typeform", about="Typeform made conversational forms popular and still has the most polished design and transitions. It's the most expensive here: the free plan allows 10 responses a month, and Plus at $56 billed yearly removes branding.",
          verdict="design matters more than price."),
    ])

    body = f'''
<h2>What HeyForm offers</h2>
<p>HeyForm is an open-source builder for conversational forms: one question at a time, with logic, answer piping and payments. You can run it yourself for free, or use the hosted service.</p>
{hf}
<p>Two things send people looking. There's no free hosted plan, only a 7-day trial, so trying it for a real project means paying or self-hosting. And the hosted Basic and Premium plans take a commission on payments, which adds up for anyone selling through forms.</p>

<h2>The payment fee, worked out</h2>
{figure(fees)}
<p>Take a yoga studio selling $5,000 of class passes a month through a form. On HeyForm Basic, 3% is $150 a month on top of the $15 plan. On Premium, 1% is $50 on top of $24. Business at $40 removes the fee, which makes it the cheapest HeyForm plan for this studio. Every tool also passes on the payment processor's own fee, which you'll pay wherever you go.</p>

<h2>Comparing the alternatives</h2>
{cmp}

<h2>Six tools reviewed</h2>
<p>We read each tool's own pricing page on {C}. Haikuform is our product; its card says what it can't offer HeyForm users.</p>
{tools}

<h2>Writing a form that feels like a conversation</h2>
<p>The one-at-a-time format works when it sounds like a person. Use the name people give you in later questions. Keep each question to one idea. Put the easy questions first and anything sensitive last. Show a short thank-you that says what happens next. All of the tools above can pipe earlier answers into later questions; it's the writing that makes the difference.</p>

<h2>Three questions before you choose</h2>
{ul(["<b>Will the form take money?</b> If yes, compare platform fees first; on a busy form they cost more than the plan.",
     "<b>How many people edit forms?</b> Free plans often have one seat. Fillout's has unlimited seats; Haikuform's Starter has 3.",
     "<b>Must the code or data be yours?</b> If yes, the shortlist is HeyForm self-hosted or OpnForm, and the hosted tools drop out."])}
<p>Answer those three and the list of six usually shrinks to two, which you can test with the same form in an afternoon.</p>

<h2>Self-hosting HeyForm instead</h2>
<p>If the fees and the missing free plan are the only issues, self-hosting HeyForm is a real option: no commission, no response caps beyond your server, and your data stays with you. The cost moves to time: setup, updates, backups, email sending and someone to fix it when it breaks. For a developer who already runs servers, that's small. For a studio owner, it's usually not worth it.</p>

<h2>Moving off hosted HeyForm</h2>
{ol(["Export responses from each form as CSV.",
     "Disconnect your payment account from HeyForm only after the new form is live and tested with a real small payment.",
     "Rebuild questions, logic and piping; check every branch with test answers.",
     "Update links and embeds, then leave the old form with a note pointing to the new one."])}

<h2>Verdict</h2>
<p>Youform is the best HeyForm alternative for a free, hosted form in the same style. Haikuform is the best pick for forms that take payments, with no platform fee on any plan and the badge removed for $15 a month billed yearly. OpnForm is the open-source alternative, Tally has the most generous free plan, and Typeform remains the design benchmark.</p>
'''
    faq = [
     ("Is HeyForm free?", f"Self-hosting is free because HeyForm is open source. The hosted service has no free plan, only a 7-day trial, per its pricing page checked {C}."),
     ("Does HeyForm charge a fee on payments?", "On hosted plans, 3% on Basic and 1% on Premium. Business, at $40 a month, has no commission."),
     ("What is the best HeyForm alternative?", "Youform for a free hosted form in the same conversational style, and Haikuform for forms that take payments, since it charges no platform fee on any plan."),
     ("Does Haikuform take a cut of payments?", "No. Haikuform charges 0% platform fee on every plan. Your payment processor's own fees still apply."),
     ("Is there a free conversational form builder?", "Youform and Haikuform both have free plans with one-question-at-a-time forms. Typeform's free plan allows 10 responses a month."),
     ("Can I self-host Haikuform like HeyForm?", "No. Haikuform is hosted only. OpnForm and HeyForm can be self-hosted."),
     ("How many responses does HeyForm Basic allow?", "5,000 a month on the hosted Basic plan, with 10 MB uploads."),
    ]
    alt_page("heyform-alternatives", "6 HeyForm alternatives with no payment fees (2026) | Haikuform",
      "HeyForm alternatives compared on free plans, payment fees and conversational design: Youform, Tally, Haikuform, OpnForm, Fillout and Typeform, checked December 2026.",
      "The best HeyForm alternatives in 2026", "Conversational forms with a free plan, and without a cut of your payments.",
      "The best HeyForm alternative for a free, hosted conversational form is Youform. For forms that take payments, Haikuform charges no platform fee on any plan and removes its badge for $15 a month billed yearly, while HeyForm's hosted Basic plan takes 3% and Premium 1%. HeyForm has no free hosted plan, though you can self-host it free.",
      body, faq, items=["Youform", "Tally", "Haikuform", "OpnForm", "Fillout", "Typeform"],
      related=(f"{BASE}/youform-alternatives", f"{BASE}/opnform-alternatives", "typeform-alternatives", "tally-alternatives"),
      lede_scene=figure(convo))
