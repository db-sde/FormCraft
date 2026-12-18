from vcommon import *

def build():
    route = scene_route("Free guide request", [("Email", "dana@studio.co"), ("Role", "Founder"), ("Team size", "2 to 10")],
        [("📨", "ActiveCampaign", "Contact added, tagged 'small team'"), ("⚙️", "Automation", "Guide email sequence starts"), ("💬", "Slack", "Sales told about larger teams")],
        cap="A form builder in front, ActiveCampaign behind. The answers become fields and tags, which decide the email sequence each person gets.")

    cost = scene_bars("Monthly price for multi-step forms that feed ActiveCampaign", [
        ("Haikuform Free", 0, "$0 + n8n or webhook", True), ("Tally Free", 0, "$0 + Zapier or Make", False),
        ("Fillout Free", 0, "$0, check plan", False), ("Jotform Bronze", 34, "$34 yearly", False), ("Typeform Basic", 28, "$28 yearly", False)],
        "Bar chart of form tool price for multi-step forms that feed ActiveCampaign: Haikuform free plus n8n or a webhook, Tally free plus Zapier or Make, Fillout free with plan to check, Jotform Bronze $34 billed yearly, Typeform Basic $28 billed yearly",
        note=f"Checked {C}. Form tool price only; your ActiveCampaign plan is separate. Typeform Basic allows 100 responses a month. Automation tools like Zapier have their own limits on free plans.")

    ac = table(["ActiveCampaign plan", "Price at 1,000 contacts", "Forms you get"], [
        ("Starter", "$15 a month yearly", "Standard and inline forms"),
        ("Plus", "$49 a month yearly", "Adds landing pages and custom-branded forms"),
        ("Pro", "$79 a month yearly", "Adds conditional content"),
        ("Enterprise", "$145 a month yearly", "Largest plan"),
    ], caption=f"From ActiveCampaign's pricing summary page, checked {C}. Prices rise with contacts. 14-day trial.")

    link = hl(table(["Form tool", "How it reaches ActiveCampaign", "Free plan"], [
        ("Typeform", "Native app, documented in ActiveCampaign's help centre", "10 responses a month"),
        ("Fillout", "Built-in; adds or updates contacts and applies tags", "1,000 responses a month"),
        ("Jotform", "Native integration in its help centre", "5 forms, 100 a month"),
        ("<b>Haikuform</b>", "Webhook, REST API or n8n; no native app", "Fair use 5,000 a month"),
        ("Tally", "Zapier or Make, both on its free plan", "Unlimited, fair use"),
        ("WPForms", "ActiveCampaign addon; check the licence", "Lite version free"),
    ], hl=-1, caption=f"From each tool's own help or integration pages, checked {C}."))

    tools = "".join([
     card(1, "Fillout", about="Fillout has a built-in ActiveCampaign integration that adds new contacts, updates existing ones by email, maps fields and can apply tags only when an answer meets a condition. Its free plan allows 1,000 responses a month with logic and uploads; check which plan the integration needs.",
          verdict="you want conditional tagging without an automation tool."),
     card(2, "Typeform", about="Typeform's ActiveCampaign app is documented in ActiveCampaign's own help centre, and its one-question-at-a-time forms suit lead magnets and quizzes. The free plan allows only 10 responses a month; Basic is $28 billed yearly for 100.",
          verdict="you want a polished form and modest volume."),
     hk(3, "Best when forms need logic, scoring or payments before the contact is added", [("Free plan", "Fair use 5,000 a month"), ("To ActiveCampaign", "Webhook, API or n8n"), ("Logic and scoring", "Free"), ("Paid from", "$15 a month yearly")],
      ["Branching, scoring and calculations free, so tags can follow the score", "Hidden fields and UTM capture on every plan", "Signed webhooks and an n8n node for ActiveCampaign", "Take a payment or book a call in the same form"],
      ["No native ActiveCampaign app: you set up a webhook or n8n", "Zapier and Make come after launch", "One extra moving part to watch for failures"],
      "you're comfortable with a webhook or n8n and want more form for less.",
      "Haikuform doesn't have a native ActiveCampaign app, and we won't paper over that. Responses reach ActiveCampaign through a signed webhook, the REST API or n8n, whose ActiveCampaign node can create or update a contact and add tags. What you get for that setup is a free plan with logic, scoring and fair use of 5,000 responses a month, so a quiz score can decide which sequence someone enters."),
     card(4, "Jotform", about="Jotform's ActiveCampaign integration is documented in its help centre, and it has templates for almost every sign-up and lead form. Its free plan stops at 5 forms and 100 submissions a month.",
          verdict="you want a template and a direct link for a few forms."),
     card(5, "Tally", about="Tally's free plan includes Zapier and Make, which connect to ActiveCampaign, plus logic, calculations and unlimited submissions under fair use. It's a good fit if you already run automations through Zapier or Make.",
          verdict="you already use Zapier or Make."),
     card(6, "WPForms", about="WPForms is a WordPress plugin with an ActiveCampaign addon; check which licence includes it on its pricing page. Forms live on your own site, which some teams prefer for speed and control.",
          verdict="your site runs on WordPress and you want forms there."),
    ])

    body = f'''
<h2>What ActiveCampaign's own forms do</h2>
{ac}
<p>ActiveCampaign's forms are built for one job: getting a contact into a list with the right tags. On Starter you get standard and inline forms; landing pages and custom-branded forms start on Plus at $49 a month at 1,000 contacts, and conditional content on Pro at $79. For a newsletter sign-up, that's plenty.</p>
<p>Teams look elsewhere when the form has to do more: ask branching questions, score a quiz, collect a file, take a deposit or book a call. Upgrading ActiveCampaign for landing pages doesn't add those things. A separate form builder does, while ActiveCampaign stays the place where contacts and automations live.</p>

<h2>How each alternative connects</h2>
{link}
<p>A native connection means less to maintain. An automation tool or webhook means more control and often more form for the money, at the cost of one more thing to check. Either works if you test it and watch for failures.</p>

<h2>The alternatives</h2>
<p>We checked each tool's own help and integration pages on {C}. Haikuform is our product; its card is clear that the link to ActiveCampaign needs setting up.</p>
{tools}

<h2>Form cost, separate from ActiveCampaign</h2>
{figure(cost)}

<h2>Map answers to fields and tags before you build</h2>
<p>The value of a better form is in what ActiveCampaign does with the answers. Plan this first, on paper:</p>
{ol(["List the automations you want: for example, a different welcome sequence for founders and for agencies.",
     "Decide which answer triggers each one, and whether it should be a custom field (stored value) or a tag (a label that starts automations).",
     "Create the fields and tags in ActiveCampaign with clear names.",
     "Build the form so every answer that matters maps to one field or tag. Use hidden fields for source and campaign.",
     "Send test contacts through every branch and check the contact record and the automation it entered."])}

<h2>Consent and double opt-in</h2>
<p>A form outside ActiveCampaign still has to collect consent the way your list needs it. Keep marketing consent as its own unticked checkbox where the law requires it, store the wording and date as fields, and turn on double opt-in in ActiveCampaign for the list if you use it. Test that people who don't tick the box aren't added to marketing automations.</p>

<h2>When to keep ActiveCampaign's forms</h2>
<p>Keep them for plain sign-ups: name, email, perhaps one interest choice. They need no integration, nothing can break between the form and the list, and they're included in your plan. Use a separate builder only for the forms that need more.</p>

<h2>Verdict</h2>
<p>Fillout is the best ActiveCampaign forms alternative for most teams, with a built-in link that adds contacts and applies tags conditionally. Typeform suits polished low-volume forms, Jotform suits templates, and Tally suits teams already on Zapier or Make. Haikuform gives you the most form for free, with logic, scoring and payments, linked by webhook or n8n.</p>
'''
    faq = [
     ("What forms come with ActiveCampaign Starter?", f"Standard and inline forms. Landing pages and custom-branded forms start on Plus, per its pricing summary checked {C}."),
     ("What is the best alternative to ActiveCampaign's forms?", "Fillout for most teams, because its built-in integration adds or updates contacts and applies tags based on answers."),
     ("Does Haikuform integrate with ActiveCampaign?", "Not natively. You can send responses through a signed webhook, the REST API or n8n, which has an ActiveCampaign node."),
     ("Does Typeform connect to ActiveCampaign?", "Yes, ActiveCampaign's help centre documents a Typeform app."),
     ("Should I use a tag or a custom field?", "Use a tag when the answer should start an automation, and a custom field when you need to store the value, like company size."),
     ("Will a separate form break double opt-in?", "Not if double opt-in is turned on for the list in ActiveCampaign and the form sends contacts to that list. Test it with a new email address."),
     ("Is WPForms' ActiveCampaign addon free?", "It isn't in the free Lite version. Check WPForms' pricing page for the licence that includes it."),
    ]
    alt_page("activecampaign-forms-alternatives", "6 ActiveCampaign form alternatives that sync contacts (2026) | Haikuform",
      "Alternatives to ActiveCampaign's forms compared on how they connect, logic, free plans and price: Fillout, Typeform, Haikuform, Jotform, Tally and WPForms, checked December 2026.",
      "The best ActiveCampaign form alternatives in 2026", "Keep ActiveCampaign for email. Use a form that can do more.",
      "The best alternative to ActiveCampaign's built-in forms is Fillout, whose built-in integration adds or updates contacts and applies tags based on answers. Typeform and Jotform also connect directly. Haikuform has no native app but sends responses by webhook or n8n, with logic, scoring and payments on its free plan. ActiveCampaign Starter includes standard and inline forms only.",
      body, faq, items=["Fillout", "Typeform", "Haikuform", "Jotform", "Tally", "WPForms"],
      related=("lead-generation-form-examples", "fillout-alternatives", f"{BASE}/convertflow-alternatives", "/lead-capture-form"),
      lede_scene=figure(route))
