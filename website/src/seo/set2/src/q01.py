from xcommon import *

WP = src("WPForms' pricing page", "https://wpforms.com/pricing/")
WPS = src("WPForms' Stripe help page", "https://wpforms.com/docs/using-stripe-with-wpforms-lite/")

def build():
    emb = figure(scene_site_embed("popup", cap="A Haikuform form opening as a popup on a WordPress site. The same form also works inline, as a slide-in or as its own link.",
        head="Planning a project? Tell us in a minute.", q1="What do you need help with?", o=("A new site", "A redesign", "SEO")))
    glance = table(["", "Haikuform", "WPForms"], [
        ("<b>What it is</b>", "A hosted form builder that works on any website, or as its own link", "A plugin you install on a WordPress site"),
        ("<b>Free version</b>", "Free plan: unlimited forms, fair use 5,000 responses a month", "WPForms Lite on WordPress.org, with unlimited submissions"),
        ("<b>Payments on the free version</b>", "Stripe, Razorpay or PayPal, 0% Haikuform fee", "Stripe, with a 3% WPForms fee on top of Stripe's fees"),
        ("<b>One question at a time</b>", "Every plan", "Conversational Forms add-on, Pro or higher"),
        ("<b>Calculations</b>", "Every plan", "Pro or higher"),
        ("<b>Paid plans</b>", "$15 to $119 a month, billed yearly", "$99 to $599 a year at list price; lower first-year prices"),
        ("<b>Bookings</b>", "Built in, every plan", "Not part of the core plugin"),
        ("<b>Where answers are stored</b>", "Haikuform's servers (Sydney)", "Your WordPress database"),
        ("<b>Works outside WordPress</b>", "Yes: any site, link, QR code or email", "No, it runs inside WordPress"),
    ], caption=f"WPForms figures from {WP} and {WPS}, checked {C}. Prices change, so check theirs before you decide.")
    fee = table(["Payments collected in a year", "WPForms Lite fee (3%)", "Haikuform fee"], [
        ("$2,000", "$60", "$0"), ("$10,000", "$300", "$0"), ("$50,000", "$1,500", "$0")],
        hl=2, caption="Payment provider fees, such as Stripe's own card fees, apply on top in both tools.")
    body = f'''<h2>Haikuform and WPForms at a glance</h2>
<p>WPForms and Haikuform both build forms, but they sit in different places. WPForms is a plugin: it lives inside your WordPress site, stores entries in your WordPress database and only works where WordPress runs. Haikuform is a hosted form builder: you build the form in Haikuform, then put it on your WordPress site (or any other site) as an embed, a popup or a plain link.</p>
{glance}
{wins("WPForms", "It sits inside the WordPress dashboard you already use, entries stay in your own database, and a free version on WordPress.org has unlimited submissions. If every form you run lives on one WordPress site and you like managing plugins, it's a natural choice.", "One-question-at-a-time forms, calculations and bookings on every plan, payments with no platform fee even on the free plan, team seats from Starter, and forms that work the same on WordPress, Webflow, Shopify, a link in a WhatsApp message or a QR code on a flyer.")}
<h2>Plugin or hosted builder: what changes day to day</h2>
<p>The biggest difference isn't a feature, it's who runs the form. With WPForms, your WordPress site does the work. That has real advantages: no extra account, no third party holding your entries, and forms that sit in the same dashboard as your pages. It also means the form depends on the health of the site. Plugin updates, PHP versions, caching plugins and security plugins all touch your forms, and if the site is slow or down, so is the form.</p>
<p>Email is the classic example. WordPress sends email through the web server by default, and many hosts don't deliver that mail reliably, so a lot of WordPress sites add an SMTP plugin before form notifications arrive consistently. A hosted builder like Haikuform sends confirmation and notification emails from its own service, and your site never handles the submission.</p>
<p>With Haikuform, the form is a separate, hosted page that your site shows. Updating WordPress or changing theme doesn't touch it. You can use the same form on your WordPress site, in a newsletter and on a printed QR code, and every response lands in one place.</p>
<h3>When the plugin approach is better</h3>
<p>If you have a legal or policy reason to keep every entry in your own database, or you're building something that needs deep WordPress hooks (creating posts or users from a form, for example), a plugin fits better. Haikuform can send each response to your own server with signed webhooks or the REST API, but it doesn't write into WordPress tables for you.</p>
<h2>The form your visitors see</h2>
<p>WPForms builds classic forms: every field on a page, with an option to split long forms into pages. Its Conversational Forms add-on turns a form into one question at a time, and WPForms says that add-on, along with calculations and full form analytics, needs the Pro plan or higher.</p>
<p>Haikuform lets you choose either style on every plan, including Free. One question at a time tends to feel shorter on a phone and lets you write friendlier questions. A classic page suits forms where people want to see everything at once, such as a long registration form. You can switch between the two without rebuilding.</p>
{emb}
<p>On a WordPress site, you can show a Haikuform form inline in a page, as a popup, a slide-in, a side tab or behind a button, with delay, scroll and exit-intent triggers. There's also a WordPress plugin, so you can add forms from the WordPress editor instead of pasting embed code.</p>
<h2>Payments and the 3% question</h2>
<p>WPForms Lite can take Stripe payments, which is handy for a free plugin. Its own help page says there's a 3% fee for every transaction on top of Stripe's charges when you use Stripe with WPForms Lite, and that the fee goes away on the Pro licence or higher. That's a fair way to fund a free plugin, but it adds up once a form takes real money.</p>
{fee}
<p>Haikuform takes 0% of payments on every plan, including Free. You connect your own Stripe, Razorpay or PayPal account, and only that provider's normal fees apply. Teams in India can take UPI, cards and net banking through Razorpay. Coupons, totals, deposits and pay-later links are built in, so an order form, a deposit for a booking or a paid workshop sign-up doesn't need extra add-ons.</p>
<h2>Pricing over time</h2>
<p>WPForms sells yearly licences. On {C} its pricing page offered first-year prices from $49.50 to $299.50 a year, and its plans list at $99 (Basic), $199 (Plus), $399 (Pro) and $599 (Elite) a year. Check what you'll pay at renewal, not only in the first year, because introductory prices usually apply to the first term.</p>
{HK_PLANS}
<p>The two price lists don't line up neatly, because WPForms charges per licence and Haikuform charges per account with seats. As a rough guide: if you need conversational forms and calculations, compare WPForms Pro ($399 a year at list price) with Haikuform's Free plan or Starter ($180 a year). If you need several people to manage forms, Haikuform's Starter includes 3 seats and Pro includes 10.</p>
<h2>Logic, calculations and bookings</h2>
<p>Both tools can show or hide fields based on earlier answers. Haikuform adds jump rules between questions, required-if rules, variables, formulas, scores and calculator fields on every plan, so you can build a quote form that prices itself, a quiz that scores itself or an order form with a running total without an upgrade.</p>
<p>Haikuform also has bookings built in: people pick a time slot inside the form, with reminders and, from Starter, Google Calendar sync. With a WordPress plugin you'd usually add a separate booking plugin or a scheduling tool.</p>
<h2>Where your data lives</h2>
<p>WPForms stores entries in your WordPress database, so your host's security and backups protect them. That's a real plus if you already manage those well, and a risk if you don't: an out-of-date site or a weak admin password exposes your form data too.</p>
<p>Haikuform stores responses on its own infrastructure, hosted in Sydney on Supabase and Vercel, whose infrastructure is SOC 2 Type 2. Haikuform doesn't yet have its own SOC 2 report. Business plans add SAML single sign-on, SCIM and an audit log, and every plan lets you export responses to CSV or Excel at any time.</p>
<h2>Spam, speed and upkeep</h2>
<p>Spam is a cost people forget. A WordPress form needs its own protection, usually a CAPTCHA or an anti-spam plugin, and that protection has to be kept up to date along with everything else on the site. Haikuform includes CAPTCHA and duplicate blocking, response limits, passwords and country restrictions, and you can open or close a form on set dates, so a seasonal form can't collect stray entries after the deadline.</p>
<p>Speed matters too. A plugin adds scripts and styles to your pages, and on a busy WordPress site every extra plugin is one more thing to check when pages slow down. A Haikuform embed loads the form from Haikuform's servers, so it doesn't add database work to your site, though any embedded content adds some weight to the page. If you'd rather keep your pages as light as possible, use a button or a link that opens the form on its own page.</p>
<p>Upkeep is the last difference. With a plugin, someone on your team owns updates, backups and compatibility checks. With a hosted builder, that work sits with the vendor, and your job is the form itself. Neither is wrong; it depends on who in your team has time for which kind of work.</p>
<h2>Advice for different teams</h2>
<h3>Small business with one WordPress site</h3>
<p>If you only need a contact form, WPForms Lite does the job. Once you want to take deposits, book appointments or ask a few qualifying questions before a call, compare the cost of WPForms add-ons and licences with Haikuform's Free plan or Starter.</p>
<h3>Agencies building client sites</h3>
<p>Agencies often install WPForms on every client site, which means a licence and an update routine per site. Haikuform's <a href="/industries/agencies">Agency plan</a> gives you a workspace for each client instead, with client logins and full white-label, so forms for every client sit in one place.</p>
<h3>Teams with sites on several platforms</h3>
<p>If your marketing site runs on WordPress but your shop runs on Shopify and your product on its own app, a hosted form builder means one set of forms, one place for responses and one set of integrations across all of them.</p>
<h2>Which one should you pick?</h2>
{ul(["<b>Pick WPForms</b> if all your forms live on one WordPress site, you want entries in your own database and you're comfortable managing plugins, SMTP and backups.",
     "<b>Pick Haikuform</b> if you want one-question-at-a-time forms, calculations or bookings without a Pro licence, payments without a platform fee, team seats, or the same form on several sites and channels.",
     "<b>Use both</b> if you like: some teams keep WPForms for a simple contact form and use Haikuform for quote forms, applications and paid sign-ups."])}
<h2>Moving a form from WPForms to Haikuform</h2>
{ol(["<b>Export your entries</b> from WPForms to CSV so you keep your history.",
     "<b>Rebuild the form</b> by pasting its questions into the <a href='/ai-form-builder'>AI form builder</a>, or start from one of the <a href='/templates'>900+ templates</a>.",
     "<b>Reconnect where answers go:</b> Google Sheets, Slack and webhooks on every plan; HubSpot, Mailchimp, Airtable and Notion from Starter.",
     "<b>Embed it</b> with the WordPress plugin or embed code, then send a test response from your phone.",
     "<b>Deactivate the old form</b> once you've checked notifications and integrations for a few days."])}'''
    faq = [("Is Haikuform a WordPress plugin?", "Haikuform is a hosted form builder. It has a WordPress plugin for adding forms from the editor, but the form itself runs on Haikuform, so it also works on any other site or as a link."),
           ("Does WPForms charge a fee on payments?", f"On WPForms Lite, yes: its help page said on {C} that there's a 3% fee per transaction on top of Stripe's charges, removed on the Pro licence or higher. Haikuform takes 0% on every plan."),
           ("Can I keep entries in my WordPress database with Haikuform?", "Not directly. Haikuform stores responses itself, and you can send each one to your own server with webhooks or the REST API, or export them at any time."),
           ("Is WPForms free?", "WPForms Lite is free on WordPress.org with unlimited submissions. Paid licences add features such as conversational forms and calculations."),
           ("Which is better for a lead form?", "If you want one question at a time, routing by answer and a booking step for qualified leads without buying a Pro licence, Haikuform. If you only need a short contact form inside WordPress, WPForms Lite is enough.")]
    xpage("/compare/wpforms", ("Compare", "/compare"), "Haikuform vs WPForms: hosted forms vs a WordPress plugin",
          "Compare Haikuform and WPForms on price, payment fees, conversational forms, bookings and where your data lives. Prices checked 12 December 2026.",
          "Haikuform vs WPForms", "WPForms is a WordPress plugin. Haikuform is a hosted form builder that works on WordPress and everywhere else. Here's how they compare on the things that change your bill and your forms.",
          "Choose WPForms if every form lives on one WordPress site and you want entries in your own database. Choose Haikuform if you want one-question-at-a-time forms, calculations and bookings on the free plan, payments with no platform fee (WPForms Lite adds 3% on Stripe payments), team seats, or forms you can use beyond WordPress.",
          body, faq, "Comparison", related=["/compare/forms-app", "/glossary/multi-step-form", ("/guides/wordpress-form-builders", "WordPress form builders", "Plugins and hosted builders for WordPress sites, compared.")])
