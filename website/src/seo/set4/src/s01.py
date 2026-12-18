from zcommon import *

def build():
    np = table(["Ninja Forms plan", "Regular price a year", "Sites", "What it adds"], [
        ("Core (free)", "$0", "Any", "31 field types, calculations, unlimited forms and submissions, spam tools"),
        ("Plus", "$99", "3", "Conditional logic, file uploads, multi-step and conversational forms, PayPal, email marketing add-ons"),
        ("Pro", "$199", "20", "Plus Stripe, Authorize.net, HubSpot, Salesforce, Zoho CRM, Slack and save progress"),
        ("Elite", "$499", "Unlimited", "Every add-on"),
    ], hl=-1, caption=f"From Ninja Forms' pricing page, checked {C}. The first year is shown at a discount; renewals are at the regular price.")

    cmp = hl(table(["Tool", "Type", "Logic free?", "Paid from", "Best for"], [
        ("<b>Haikuform</b>", "Hosted, with a WordPress plugin" + NEW, "Yes", "$15 a month yearly", "Modern forms with no plugin upkeep"),
        ("Fluent Forms", "Plugin", "Yes", "$79 a year regular", "Value and speed"),
        ("Forminator", "Plugin", "Yes", "Free; Pro via WPMU DEV", "Free payments, quizzes and polls"),
        ("WPForms", "Plugin", "No, paid", "$99 a year list", "Beginners on WordPress"),
        ("Formidable Forms", "Plugin", "No, paid", "$79 a year regular", "Calculators and data views"),
        ("Gravity Forms", "Plugin", "No free version", "$59 a year", "Developers"),
        ("Jotform", "Hosted", "Yes", "$34 a month yearly", "Template variety"),
    ], hl=-1, caption=f"From each company's pages, checked {C}. Plugin prices are regular yearly prices; most offer a lower first year."))

    bars = scene_bars("Yearly cost to add conditional logic on 1 site", [
        ("Haikuform Free", 0, "$0", True), ("Fluent Forms free", 0, "$0", False), ("Formidable Basic", 79, "$79", False), ("Ninja Forms Plus", 99, "$99", False), ("WPForms (list)", 99, "$99", False)],
        "Bar chart of the yearly cost to get conditional logic on one site: Haikuform Free $0, Fluent Forms free $0, Formidable Basic $79, Ninja Forms Plus $99, WPForms $99 list",
        note=f"Regular list prices checked {C}. Ninja Forms Plus covers 3 sites.")

    phone = scene_phone_custom([
        q(1, "What do you need help with?", opts("New website", "Fix my site", "Hosting move", pick=0)),
        q(2, "Roughly how many pages?", opts("Under 10", "10 to 30", "30+", pick=1)),
        q(3, "Your work email?", field("ana@lumen.studio")),
        done("Thanks, Ana", "We'll send a quote within one working day."),
    ], "A quote form on a phone that skips questions based on the answer, then thanks the visitor", cap="A branching quote form. Logic like this needs the Plus bundle in Ninja Forms and is free in Haikuform.")

    tools = "".join([
     hk(1, "Best hosted alternative to Ninja Forms", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("WordPress", "Plugin" + NEW + " and embeds"), ("Hosting", "Haikuform")],
      ["Conditional logic, calculations, uploads and payments on the free plan", "One question at a time or a classic page", "No add-ons to buy or update", "Works outside WordPress too: links, QR codes and emails"],
      ["Entries live in Haikuform, not your WordPress database", "Can't create WordPress posts or users", "Fewer developer hooks than a plugin"],
      "you want the add-on features without the add-on bill or plugin upkeep.", HK_ABOUT),
     card(2, "Fluent Forms"), card(3, "Forminator"), card(4, "WPForms"), card(5, "Formidable Forms"), card(6, "Gravity Forms"), card(7, "Jotform"),
    ])

    body = f'''
<h2>Why people look for a Ninja Forms alternative</h2>
<p>Ninja Forms has been around since 2011 and its wordpress.org page lists more than 500,000 active installs. Its idea is simple: a free core plugin, then pay for the add-ons you need. That works well for a contact form. It gets harder when a site needs more than one add-on, and that's when people start comparing. The usual reasons:</p>
{ul(["<b>Conditional logic isn't free.</b> Showing or skipping a question based on an answer needs the Plus bundle at $99 a year.",
     "<b>File uploads and multi-step forms are add-ons too.</b> Both sit in Plus, so a simple job application form needs a licence.",
     "<b>Payments by card need Pro.</b> PayPal comes with Plus, but Stripe and Authorize.net need Pro at $199 a year.",
     "<b>Renewals cost more than the first year.</b> The pricing page shows a first-year discount; renewals are at the regular price.",
     "<b>Styling takes work.</b> Default styles are plain and many sites add custom CSS.",
     "<b>Upkeep is yours.</b> Updates, spam, email delivery and database size come with any plugin."])}
{figure(bars)}

<h2>Ninja Forms pricing, explained</h2>
{np}
<p>For one contact form, the free core plugin is genuinely enough, and it includes calculations, which many free plugins don't. The maths changes as soon as a form needs logic. A small business that wants a branching quote form and a card payment needs Pro, at $199 a year at the regular price, to cover a single site. An agency with many client sites needs Elite at $499 for unlimited sites, which is fair if you use it everywhere.</p>
<p>Before you switch, list the add-ons your live forms actually use. If it's only one, buying that add-on may still be the cheapest path. If it's three or more, or you're paying for Pro just for Stripe, an alternative is likely to cost less.</p>

<h2>Ninja Forms alternatives compared</h2>
{cmp}

{how_chosen("Ninja Forms", ["<b>What's free:</b> conditional logic, file uploads, multi-step forms and payments.",
     "<b>Price for one site and for many sites</b>, at regular renewal prices.",
     "<b>Upkeep:</b> plugin updates, spam protection and email delivery.",
     "<b>Design:</b> how good forms look without custom CSS.",
     "<b>Reach:</b> whether forms work outside WordPress."])}

<h2>The best Ninja Forms alternatives in detail</h2>
{tools}

<h2>Feature check: Ninja Forms add-ons against Haikuform</h2>
{table(["Ninja Forms add-on", "Bundle", "Haikuform", "Haikuform plan"], [
  ("Conditional Logic", "Plus", "Show, skip and jump on any answer", "Free"),
  ("File Uploads", "Plus", "File upload question", "Free"),
  ("Multi-Step Forms", "Plus", "One question at a time, or pages", "Free"),
  ("Conversational Forms", "Plus", "One question at a time", "Free"),
  ("PayPal", "Plus", "PayPal, 0% Haikuform fee", "Free"),
  ("Stripe", "Pro", "Stripe and Razorpay, 0% Haikuform fee", "Free"),
  ("Save Progress", "Pro", "Save and resume", "See pricing page"),
  ("HubSpot, Salesforce, Zoho CRM", "Pro", "HubSpot from Starter; Salesforce and Zoho CRM from Pro", "Starter, Pro"),
  ("Front-end posting and user registration", "Add-ons", "Not available", ""),
], hl=-1, caption=f"From Ninja Forms' pricing page and Haikuform's features page, checked {C}.")}
<p>The last row matters. If a form creates WordPress posts or registers users, a WordPress plugin is the right tool and Haikuform isn't. For leads, quotes, bookings, payments and surveys, everything in the first six rows is on Haikuform's free plan.</p>

<h2>Plugin or hosted builder?</h2>
<p>A plugin such as Ninja Forms runs inside your WordPress site and stores entries in your own database. A hosted builder runs on its own servers, and you add the form to WordPress with a plugin, an embed code or a link.</p>
{table(["", "WordPress plugin", "Hosted builder"], [
  ("Where entries live", "Your WordPress database", "The builder's servers"),
  ("Updates and security", "You update the plugin", "Handled for you"),
  ("Spam and email delivery", "Your setup and add-ons", "Built in"),
  ("Works outside WordPress", "No", "Yes: links, QR codes, emails, other sites"),
  ("Creates WordPress posts or users", "Yes, with add-ons", "No"),
  ("Pricing", "Yearly licence per site group", "Monthly or yearly plan"),
], hl=-1)}
<p>Our guide to <a href="/guides/wordpress-form-builders">WordPress form builders</a> covers more plugins, and the <a href="/compare/wpforms">Haikuform vs WPForms</a> page compares a hosted builder with the best-known plugin in detail.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Branching quote or lead forms", "Haikuform", "Logic free, AI lead scores on Pro"),
  ("Free payments, quizzes and polls in WordPress", "Forminator", "Generous free plugin"),
  ("Most plugin for the money", "Fluent Forms", "Logic free, all Pro features on every licence"),
  ("A first plugin for a beginner", "WPForms", "Friendly builder"),
  ("Calculators and directories", "Formidable Forms", "Calculations and Views"),
  ("User registration and post submissions", "Gravity Forms or Ninja Forms", "Deep WordPress hooks"),
], hl=-1, caption="Our suggestions by job.")}

{team_advice([
  ("Small businesses", "Count the add-ons you pay for. If you're on Pro mainly for Stripe and logic, Haikuform's free plan covers both, and Starter at $15 a month billed yearly removes the badge and adds a custom domain."),
  ("Agencies", "Ninja Forms Elite at $499 a year for unlimited sites is good value across many sites. Haikuform's Agency plan includes 10 client workspaces with client logins and full white-label" + NEW + ", which suits agencies that also want to hand forms over to clients."),
  ("Developers", "If you've built on Ninja Forms' hooks or front-end posting, stay with a plugin. Gravity Forms is the usual move for deeper developer control."),
])}

{privacy("If you keep entries in WordPress, your host and your backups hold that data too.")}

{mistakes("Ninja Forms", ["<b>Deleting the plugin before you export.</b> Export submissions to CSV for each form first.",
     "<b>Forgetting add-on actions.</b> Note every action a form runs, such as emails, CRM pushes and redirects, before you rebuild it."])}

{migrate("Ninja Forms", "Open Submissions for each form and export to CSV.",
   ["<b>Add the Haikuform WordPress plugin" + NEW + "</b> or paste an embed code where the old shortcode sat."])}

<h2>When to stay with Ninja Forms</h2>
<p>Stay if the free core plugin already does everything you need, if your forms create posts or users, or if Elite on unlimited sites already covers every client. Ninja Forms is reliable, and paying for one add-on can be cheaper than moving.</p>

<h2>Our verdict</h2>
<p>Ninja Forms is a solid free plugin that gets expensive once you need logic, uploads and card payments together. If your forms collect leads, quotes, bookings or payments, Haikuform is the best alternative: all of those are on the free plan, with nothing to update on your site. If you'd rather stay inside WordPress, Fluent Forms gives the most for its price and Forminator has the most generous free plugin.</p>
'''
    faq = [
     ("What is the best alternative to Ninja Forms?", "For a hosted builder, Haikuform: conditional logic, uploads and payments on the free plan with no plugin to maintain. For another plugin, Fluent Forms for value, Forminator for a generous free version or WPForms for beginners."),
     ("Is Ninja Forms free?", f"The core plugin is free with unlimited forms and submissions. Conditional logic, file uploads, multi-step forms and payments are paid add-ons (checked {C})."),
     ("How much does Ninja Forms cost?", "Plus is $99 a year for 3 sites, Pro is $199 for 20 sites and Elite is $499 for unlimited sites at regular prices. The first year is discounted."),
     ("Which Ninja Forms bundle has conditional logic?", "Plus and above. Haikuform includes conditional logic on its free plan."),
     ("Which Ninja Forms bundle includes Stripe?", "Pro, at $199 a year at the regular price. PayPal is in Plus."),
     ("Can I use Haikuform on a WordPress site?", "Yes, with the Haikuform WordPress plugin (new), an embed code or a link. Entries are stored in Haikuform rather than your WordPress database."),
     ("Is Fluent Forms better than Ninja Forms?", "For many sites, yes on price: Fluent Forms includes conditional logic free and unlocks every Pro feature on its $79 single-site licence. Ninja Forms suits people who want to buy one add-on at a time."),
     ("Will I lose my entries if I switch?", "Not if you export them first. Export submissions to CSV for each form before you deactivate the plugin."),
    ]
    alt_page("ninja-forms-alternatives", "7 best Ninja Forms alternatives in 2026 (free logic and payments) | Haikuform",
      "Ninja Forms alternatives compared on price, free features and upkeep: WordPress plugins and hosted builders, checked December 2026.",
      "The best Ninja Forms alternatives in 2026", "Ninja Forms is free to start, but logic, uploads and payments are add-ons. These tools include more for less.",
      "The best hosted alternative to Ninja Forms is Haikuform: conditional logic, file uploads and payments are on the free plan, with nothing to update on your site. If you want another WordPress plugin, Fluent Forms gives the most for its price and Forminator has the most generous free version. Stay with Ninja Forms if your forms create WordPress posts or users.",
      body, faq, items=["Haikuform", "Fluent Forms", "Forminator", "WPForms", "Formidable Forms", "Gravity Forms", "Jotform"],
      related=("wordpress-form-builders", f"{BASE}/gravity-forms-alternatives", f"{BASE}/fluent-forms-alternatives", ("/compare/wpforms", "Haikuform vs WPForms", "A hosted builder against the best-known WordPress plugin.")),
      lede_scene=figure(phone))
