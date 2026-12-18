from zcommon import *

def build():
    fp = table(["Fluent Forms licence", "Regular price", "Sites", "Notes"], [
        ("Free plugin", "$0", "Any", "25+ fields, conditional logic, Stripe with a 1.9% fee"),
        ("Single Site", "$79 a year", "1", "Every Pro feature, no Stripe fee"),
        ("Agency", "$159 a year", "5", "Every Pro feature"),
        ("Unlimited", "$299 a year", "Unlimited", "Every Pro feature"),
        ("Lifetime", "$349, $599 or $899 once", "1, 5 or unlimited", "Pay once"),
    ], hl=-1, caption=f"From Fluent Forms' pricing page and its wordpress.org listing, checked {C}. Discounted prices are often shown; these are the regular prices.")

    cmp = hl(table(["Tool", "Type", "Free version", "Paid from", "Best for"], [
        ("<b>Haikuform</b>", "Hosted, with a WordPress plugin" + NEW, "Yes, fair use 5,000 a month", "$15 a month yearly", "Forms you share beyond WordPress"),
        ("Forminator", "Plugin", "Yes, generous", "Pro via WPMU DEV", "Free quizzes, polls and payments"),
        ("WPForms", "Plugin", "Yes, Lite", "$99 a year list", "Beginners"),
        ("Formidable Forms", "Plugin", "Yes, Lite", "$79 a year regular", "Calculators and Views"),
        ("Gravity Forms", "Plugin", "No", "$59 a year", "Developers"),
        ("Tally", "Hosted", "Unlimited, fair use", "$24 a month", "Free hosted forms"),
        ("Typeform", "Hosted", "10 a month", "$28 a month yearly", "Polished design"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    fee = scene_bars("Card fees on $10,000 of free-plan sales", [
        ("Haikuform Free", 0, "$0 extra", True), ("Fluent Forms free", 190, "$190 extra", False), ("Formidable Lite", 300, "$300 extra", False)],
        "Bar chart of extra platform fees on $10,000 of card payments taken with each free version: Haikuform $0, Fluent Forms free $190 at 1.9%, Formidable Lite $300 at 3%",
        note=f"Platform fees only, from each plugin's own pages checked {C}. Stripe's own processing fees apply to all three.")

    embed = scene_site_embed("slide", "A Haikuform form sliding in on a WordPress page. The same form also works as a link or QR code.", "Book a free consultation", "Which service interests you?", ("SEO audit", "Web design", "Ads"))

    tools = "".join([
     hk(1, "Best hosted alternative to Fluent Forms", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Card fee", "0% from Haikuform"), ("Hosting", "Haikuform")],
      ["Conditional logic, file uploads, multi-step forms and payments on the free plan", "No platform fee on card payments", "Forms work on any site, by link, QR code or email", "Results, team roles and comments in one place"],
      ["Entries stay in Haikuform, not WordPress", "No WordPress post creation or user registration", "No lifetime licence"],
      "your forms collect leads, bookings or payments and you'd rather not maintain a plugin.", HK_ABOUT),
     card(2, "Forminator"), card(3, "WPForms"), card(4, "Formidable Forms"), card(5, "Gravity Forms"), card(6, "Tally"), card(7, "Typeform"),
    ])

    body = f'''
<h2>Why people look for a Fluent Forms alternative</h2>
<p>Fluent Forms is one of the best-value form plugins for WordPress. Its wordpress.org page lists more than 800,000 active installs and a 4.8-star rating, the free version includes conditional logic, and one paid licence unlocks every feature. So why look elsewhere? Usually it isn't about Fluent Forms being poor. It's about what any WordPress plugin can and can't do:</p>
{ul(["<b>The free version takes a cut of payments.</b> Stripe payments on the free plugin carry a 1.9% fee on top of Stripe's own charges.",
     "<b>Uploads, multi-step forms and quizzes need Pro.</b> Many real forms, such as job applications, need at least one of these.",
     "<b>Forms live inside one website.</b> Sharing a form by link, QR code or email, or using it on a second site, is awkward.",
     "<b>Your site does the work.</b> Spam, email delivery, updates and database growth add load to your WordPress install.",
     "<b>Teams want a shared inbox.</b> Assigning responses and commenting is easier in a tool built for it.",
     "<b>Some people just aren't on WordPress.</b> A move to Webflow, Shopify or a custom site leaves plugin forms behind."])}
{figure(fee)}

<h2>Fluent Forms pricing, explained</h2>
{fp}
<p>Fluent Forms is cheap for what it does. Unlike bundle-based plugins, every paid licence has every feature, so the only question is how many sites you need. The lifetime licences are rare in this market and pay off after about four to five years against the yearly price. If you're happy inside WordPress, the honest answer may be to stay. The alternatives below make sense when you want to drop plugin upkeep, take payments without a platform fee, or use forms beyond one site.</p>

<h2>Fluent Forms alternatives compared</h2>
{cmp}

{how_chosen("Fluent Forms", ["<b>What the free version includes</b>, and any fee on payments.",
     "<b>Upkeep:</b> who handles updates, spam and email delivery.",
     "<b>Reach:</b> whether forms work outside one WordPress site.",
     "<b>Team features:</b> roles, assignment and comments on responses.",
     "<b>Price over three years</b>, including renewals."])}

<h2>The best Fluent Forms alternatives in detail</h2>
{tools}

<h2>Fluent Forms free against Haikuform Free</h2>
{table(["Feature", "Fluent Forms free", "Haikuform Free"], [
  ("Unlimited forms", "Yes", "Yes"),
  ("Conditional logic", "Yes", "Yes"),
  ("File upload field", "Pro", "Yes"),
  ("Multi-step or one question at a time", "Pro", "Yes"),
  ("Stripe payments", "Yes, 1.9% fee", "Yes, 0% Haikuform fee"),
  ("PayPal and Razorpay", "Pro", "Yes"),
  ("Quizzes and scoring", "Pro", "Yes"),
  ("Works outside WordPress", "No", "Yes"),
  ("Entries in your own database", "Yes", "No"),
], hl=-1, caption=f"From Fluent Forms' wordpress.org listing and Haikuform's features page, checked {C}. Haikuform's Free plan has fair use of 5,000 responses a month.")}

<h2>Plugin or hosted builder?</h2>
<p>The real choice is where your forms live. A plugin keeps entries in your WordPress database and can create posts, users and orders on your site. A hosted builder keeps entries on its own servers, works on any website and takes upkeep off your hands. Neither is better for every job.</p>
{table(["Pick a plugin if...", "Pick a hosted builder if..."], [
  ("Forms must create WordPress posts, users or WooCommerce orders", "Forms collect leads, quotes, bookings, payments or surveys"),
  ("You want entries in your own database", "You want forms on more than one site, or shared by link and QR code"),
  ("You're comfortable maintaining plugins", "You'd rather not maintain spam and email setup"),
  ("You build WordPress sites for a living", "Your team, not your developer, edits the forms"),
], hl=-1)}
<p>Our <a href="/guides/wordpress-form-builders">WordPress form builders</a> guide compares more plugins, and our <a href="{BASE}/ninja-forms-alternatives">Ninja Forms alternatives</a> page looks at bundle-based pricing.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Lead forms shared on several sites", "Haikuform", "One form, any site, no plugin upkeep"),
  ("Free quizzes, polls and payments in WordPress", "Forminator", "Generous free plugin"),
  ("A beginner's first plugin", "WPForms", "Friendly builder"),
  ("Calculators and listings on your site", "Formidable Forms", "Calculations and Views"),
  ("Custom code on form hooks", "Gravity Forms", "Developer add-ons"),
  ("A free hosted form with few frills", "Tally", "Unlimited free plan, fair use"),
], hl=-1, caption="Our suggestions by job.")}

{team_advice([
  ("Freelancers and small businesses", "If Fluent Forms free does the job, keep it. Move when you need uploads, multi-step forms or fee-free card payments without buying a licence, or when forms need to live outside WordPress."),
  ("Agencies", "Fluent's $299 unlimited licence is hard to beat for plugin forms. Haikuform's Agency plan suits agencies who want clients to log in, see their own responses and edit forms in their own branded workspace" + NEW + "."),
  ("Teams with a sales process", "Pro adds Salesforce, Zoho CRM and Pipedrive with AI lead scores, so new leads arrive scored and routed."),
])}

{privacy("Plugin forms keep personal data in your WordPress database and backups, so include those in your data retention plan.")}

{mistakes("Fluent Forms", ["<b>Forgetting payment history.</b> Export payment entries as well as form entries before you switch.",
     "<b>Leaving old shortcodes.</b> Search your pages for Fluent Forms shortcodes so none are left showing an error."])}

{migrate("Fluent Forms", "Open Entries for each form and export to CSV or Excel.",
   ["<b>Replace each shortcode</b> with the Haikuform WordPress plugin" + NEW + " block or an embed code."])}

<h2>When to stay with Fluent Forms</h2>
<p>Stay if your forms live on one WordPress site, you're happy maintaining plugins, and you need features that write into WordPress itself. A lifetime licence you've already bought is another good reason to stay.</p>

<h2>Our verdict</h2>
<p>Fluent Forms is excellent value inside WordPress. The best alternative depends on why you're leaving: for forms that work anywhere, take card payments with no platform fee and need no upkeep, choose Haikuform. To stay in WordPress, Forminator has the most generous free plugin and WPForms is the easiest to learn.</p>
'''
    faq = [
     ("What is the best alternative to Fluent Forms?", "For a hosted builder, Haikuform: logic, uploads, multi-step forms and fee-free payments on the free plan. For another plugin, Forminator for a generous free version or WPForms for beginners."),
     ("Is Fluent Forms free?", f"Yes, the free plugin has conditional logic and Stripe payments with a 1.9% fee. File uploads, multi-step forms, quizzes and more gateways need Pro (checked {C})."),
     ("How much is Fluent Forms Pro?", "$79 a year for one site, $159 for five and $299 for unlimited sites at regular prices, or lifetime licences from $349."),
     ("Does Fluent Forms charge a fee on payments?", "The free version adds a 1.9% fee on Stripe payments. Pro removes it."),
     ("Can Haikuform replace Fluent Forms on WordPress?", "For most lead, booking, payment and survey forms, yes, using the Haikuform WordPress plugin (new) or an embed code. It can't create WordPress posts or users."),
     ("Is Fluent Forms better than WPForms?", "On price and free features, usually yes: Fluent includes conditional logic free and every feature on its cheapest licence. WPForms is often called easier for beginners."),
     ("Is there a lifetime alternative to Fluent Forms?", "MachForm sells one-time licences for its self-hosted builder. Most hosted builders, Haikuform included, are monthly or yearly plans."),
    ]
    alt_page("fluent-forms-alternatives", "7 best Fluent Forms alternatives in 2026 (plugins and hosted) | Haikuform",
      "Fluent Forms alternatives compared: WordPress plugins and hosted form builders on price, payment fees and upkeep, checked December 2026.",
      "The best Fluent Forms alternatives in 2026", "Fluent Forms is great value inside WordPress. These tools suit you if you want forms beyond one site, no payment fee or no plugin to maintain.",
      "The best hosted alternative to Fluent Forms is Haikuform: conditional logic, file uploads, multi-step forms and card payments with no platform fee are on the free plan, and forms work on any site. If you want to stay in WordPress, Forminator has the most generous free plugin and WPForms is easiest for beginners. Stay with Fluent Forms if your forms must write into WordPress.",
      body, faq, items=["Haikuform", "Forminator", "WPForms", "Formidable Forms", "Gravity Forms", "Tally", "Typeform"],
      related=("wordpress-form-builders", f"{BASE}/ninja-forms-alternatives", f"{BASE}/formidable-forms-alternatives", f"{BASE}/forminator-alternatives"),
      lede_scene=figure(embed))
