from ycommon import *

def build():
    gp = table(["Gravity Forms licence", "Price a year", "Sites", "Notable extras"], [
        ("Basic", "$59", "1", "Core builder, basic add-ons"),
        ("Pro", "$159", "3", "Stripe, PayPal, Square, Mollie and Zapier add-ons"),
        ("Elite", "$259", "Unlimited", "Conversational Forms, Partial Entries, Survey, Polls, Signature, User Registration, Webhooks"),
    ], hl=-1, caption=f"From Gravity Forms' pricing page, checked {C}. There's no free version or trial, only an online demo.")

    cmp = hl(table(["Tool", "Type", "Free version", "Paid from", "Best for"], [
        ("<b>Haikuform</b>", "Hosted, with a WordPress plugin" + NEW, "Yes, fair use 5,000 a month", "$15 a month yearly", "Modern forms without plugin upkeep"),
        ("WPForms", "Plugin", "Yes, Lite", "$99 a year list", "Beginners on WordPress"),
        ("Formidable Forms", "Plugin", "Yes", "$79 a year regular", "Calculators and data views"),
        ("Fluent Forms", "Plugin", "Yes", "$79 a year regular", "Value and speed"),
        ("Ninja Forms", "Plugin", "Yes, core", "$99 a year regular", "Pay for the add-ons you need"),
        ("Jotform", "Hosted", "5 forms, 100 a month", "$34 a month yearly", "Template variety"),
        ("Typeform", "Hosted", "10 a month", "$28 a month yearly", "Polished conversational forms"),
    ], hl=-1, caption=f"From each company's pages, checked {C}. Plugin prices are regular yearly prices; most offer a lower first year."))

    bars = scene_bars("Yearly cost for conversational forms", [
        ("Haikuform Free", 0, "$0", True), ("Fluent Forms", 79, "$79", False), ("Gravity Forms Elite", 259, "$259", False), ("Typeform Basic", 336, "$336", False)],
        "Bar chart of yearly cost for one-question-at-a-time forms: Haikuform Free $0, Fluent Forms $79, Gravity Forms Elite $259, Typeform Basic $336",
        note=f"Regular list prices checked {C}. Typeform's figure is $28 a month billed yearly.")

    embed = scene_site_embed("popup", "A Haikuform popup on a WordPress page, opened by a scroll trigger" + NEW + ".", "Get a quote for your project", "What kind of site do you need?", ("Online shop", "Business site", "Blog"))

    tools = "".join([
     hk(1, "Best hosted alternative to Gravity Forms", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("WordPress", "Plugin" + NEW + " and embeds"), ("Hosting", "Haikuform")],
      ["Conversational and classic forms on the free plan", "Payments, calculations and bookings with no licence tiers", "Unfinished responses from Starter", "No plugin updates, server load or spam database on your site"],
      ["Entries live in Haikuform, not your WordPress database", "No WordPress user registration or post creation", "Fewer developer hooks than Gravity Forms"],
      "you build sites for clients and want forms that don't need maintaining.", HK_ABOUT),
     card(2, "WPForms"), card(3, "Formidable Forms"), card(4, "Fluent Forms"), card(5, "Ninja Forms"), card(6, "Jotform"), card(7, "Typeform"),
    ])

    body = f'''
<h2>Why people look for a Gravity Forms alternative</h2>
<p>Gravity Forms is one of the most respected WordPress form plugins, especially among developers. It's flexible, well documented and has a big add-on library. People still look elsewhere, usually for one of these reasons:</p>
{ul(["<b>No free version.</b> You can try the demo, but you buy before you build on your own site.",
     "<b>Key features sit on Elite.</b> Conversational forms, partial entries, surveys and signatures need the $259 licence.",
     "<b>Payments need Pro.</b> Stripe and PayPal add-ons start at $159 a year.",
     "<b>Yearly renewals per site group.</b> Agencies pay again every year to keep updates and support.",
     "<b>Upkeep is yours.</b> Updates, spam, email delivery and database size are part of running a plugin.",
     "<b>Design takes work.</b> Default styles are plain, and a modern look often needs custom CSS."])}
{figure(bars)}

<h2>Gravity Forms pricing, explained</h2>
{gp}
<p>For one simple contact form, Basic at $59 a year is fair. The cost climbs when a client wants payments ($159) or a one-question-at-a-time form ($259). An agency that needs Elite features on many sites pays $259 a year for unlimited sites, which is good value if you use it widely.</p>

<h2>Plugin or hosted builder?</h2>
<p>This is the real choice. A plugin like Gravity Forms runs inside your WordPress site and stores entries in your own database. A hosted builder like Haikuform runs on its own servers, and you add forms to WordPress with a plugin, an embed code or a link.</p>
{table(["", "WordPress plugin", "Hosted builder"], [
  ("Where entries live", "Your WordPress database", "The builder's servers"),
  ("Updates and security", "You update the plugin", "Handled for you"),
  ("Spam and email delivery", "Your setup and add-ons", "Built in"),
  ("Works outside WordPress", "No", "Yes: links, QR codes, emails, other sites"),
  ("Creates WordPress posts or users", "Yes, with add-ons", "No"),
  ("Pricing", "Yearly licence per site group", "Monthly or yearly plan"),
], hl=-1)}
<p>If your forms need to create WordPress posts, register users or read your site's data, stay with a plugin. If they collect leads, orders, bookings or surveys, a hosted builder is less work. Our guide to <a href="/guides/wordpress-form-builders">WordPress form builders</a> compares more plugins in depth.</p>
{figure(embed)}

<h2>Gravity Forms alternatives compared</h2>
{cmp}

{how_chosen("Gravity Forms", ["<b>Price for one site and for many sites.</b>",
     "<b>Which features need the top licence:</b> payments, conversational forms, partial entries.",
     "<b>Free version</b> or free plan.",
     "<b>Upkeep:</b> updates, spam and email delivery.",
     "<b>Fit for agencies</b> building client sites."])}

<h2>The best Gravity Forms alternatives in detail</h2>
{tools}

<h2>Feature check against Gravity Forms Elite</h2>
{table(["Gravity Forms Elite feature", "Haikuform", "Plan"], [
  ("Conversational Forms", "One question at a time, or a classic page", "Free"),
  ("Partial Entries", "Unfinished responses", "Starter"),
  ("Survey and Polls", "NPS, matrix, ranking, rating and quiz scoring", "Free"),
  ("Signature", "Signature question type", "Free"),
  ("Webhooks", "Signed webhooks and REST API", "Free"),
  ("Stripe and PayPal (Pro)", "Stripe, Razorpay and PayPal, 0% Haikuform fee", "Free"),
  ("User Registration", "Not available", ""),
  ("Advanced post creation", "Not available", ""),
], hl=-1, caption=f"From each company's pages, checked {C}.")}

<p>Two other premium plugins are often weighed against Gravity Forms. See our guides to <a href="/guides/formidable-forms-alternatives">Formidable Forms alternatives</a> and <a href="/guides/fluent-forms-alternatives">Fluent Forms alternatives</a>.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Lead and quote forms on client sites", "Haikuform", "No plugin upkeep, AI lead scores on Pro"),
  ("A first plugin for a beginner", "WPForms", "Friendly builder, free Lite"),
  ("Calculators and directories in WordPress", "Formidable Forms", "Views and calculations"),
  ("A cheap, capable plugin", "Fluent Forms", "Generous free version"),
  ("User registration and post submissions", "Gravity Forms", "Deep WordPress integration"),
  ("Forms shared outside the website", "Haikuform, Jotform", "Links, QR codes and emails"),
], hl=-1, caption="Our suggestions by job.")}

<h2>Advice for agencies</h2>
<p>Agencies are Gravity Forms' biggest fans, so the switch needs care. Count how many client sites use payments or Elite add-ons, and how much time your team spends on plugin updates and spam. Haikuform's Agency plan includes your own workspace and 10 client workspaces, with client logins and full white-label{NEW}, so each client sees their own brand. Keep Gravity Forms on sites where forms create posts or users.</p>

<h2>Tips for faster, safer WordPress forms</h2>
{ol(["<b>Keep plugins few.</b> Each one adds updates and risk.",
     "<b>Turn on spam protection</b> before you share a form. Haikuform includes CAPTCHA and duplicate blocking" + NEW + ".",
     "<b>Test email delivery</b> to Gmail and Outlook after any change.",
     "<b>Store only what you need</b> and delete old entries on a schedule.",
     "<b>Check the form on a phone</b> with the theme your client actually uses."])}

{privacy("If you store entries in WordPress, your hosting company and backups hold that data too.")}

{mistakes("Gravity Forms", ["<b>Deleting the plugin too soon.</b> Export entries first; they're removed with the plugin's data on some setups.",
     "<b>Breaking add-on workflows.</b> List every add-on a form uses, such as user registration, before you move it."])}

{migrate("Gravity Forms", "Use Forms, then Import/Export, to export entries to CSV for each form.",
   ["<b>Add the Haikuform WordPress plugin" + NEW + "</b> or an embed code where the old form sat."])}

<h2>When to stay with Gravity Forms</h2>
<p>Stay if your forms create users or posts, if you've built custom code on its hooks, or if Elite on unlimited sites already covers every client at $259 a year. For a developer who lives in WordPress, it's hard to beat.</p>

<h2>Our verdict</h2>
<p>Gravity Forms is excellent for WordPress developers, but there's no free version and the best features sit on Elite. If your forms collect leads, orders, bookings or surveys, Haikuform is the best alternative: conversational forms, payments and signatures free, with nothing to update on your site. Among plugins, WPForms suits beginners, Formidable suits calculators and Fluent Forms gives the most for the money.</p>
'''
    faq = [
     ("What is the best alternative to Gravity Forms?", "For a hosted builder, Haikuform: free conversational forms, payments and signatures with no plugin to maintain. For another plugin, WPForms for beginners, Formidable for calculators or Fluent Forms for value."),
     ("Is there a free version of Gravity Forms?", f"No. Gravity Forms says it has no trial version, only an online demo (checked {C})."),
     ("How much does Gravity Forms cost?", "Basic is $59 a year for 1 site, Pro is $159 for 3 sites and Elite is $259 for unlimited sites."),
     ("Which Gravity Forms licence has conversational forms?", "Elite, at $259 a year. Haikuform includes one-question-at-a-time forms on its free plan."),
     ("Can I use Haikuform on a WordPress site?", "Yes, with the Haikuform WordPress plugin (new), an embed code or a link. Entries are stored in Haikuform rather than your WordPress database."),
     ("Should I use a plugin or a hosted form builder?", "Use a plugin if forms must create WordPress users or posts. Use a hosted builder if you want less upkeep and forms you can share outside the website."),
    ]
    alt_page("gravity-forms-alternatives", "7 best Gravity Forms alternatives in 2026 (plugins and hosted) | Haikuform",
      "Gravity Forms alternatives compared: WordPress plugins and hosted builders on price, features and upkeep, checked December 2026.",
      "The best Gravity Forms alternatives in 2026", "Gravity Forms is a developer favourite with no free version. These plugins and hosted builders cost less or ask less of you.",
      "The best hosted alternative to Gravity Forms is Haikuform: conversational forms, payments and signatures on the free plan, with nothing to update on your site. Among WordPress plugins, WPForms suits beginners, Formidable Forms suits calculators and Fluent Forms gives the most for its price. Stay with Gravity Forms if your forms create WordPress users or posts.",
      body, faq, items=["Haikuform", "WPForms", "Formidable Forms", "Fluent Forms", "Ninja Forms", "Jotform", "Typeform"],
      related=("wordpress-form-builders", f"{BASE}/contact-form-7-alternatives", "conversational-forms", ("/compare/wpforms", "Haikuform vs WPForms", "A hosted builder against the best-known WordPress plugin.")),
      lede_scene=figure(embed))
