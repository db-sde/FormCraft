from vcommon import *

def build():
    renew = scene_bars("Yearly price for one site after the first-year discount", [
        ("Forminator Pro", 50, "$50 (listed)", False), ("Gravity Forms Basic", 59, "$59", False),
        ("Everest Personal", 69, "$69", False), ("Fluent Forms", 79, "$79", False),
        ("WPForms", 99, "$99 list", False), ("Ninja Forms", 99, "$99", False), ("Haikuform Free", 0, "$0, hosted", True)],
        "Bar chart of yearly price for one site at regular rates: Forminator Pro $50 listed, Gravity Forms Basic $59, Everest Forms Personal $69, Fluent Forms $79, WPForms $99 list, Ninja Forms $99, Haikuform free as a hosted builder",
        note=f"Regular prices from each vendor's page or listing, checked {C}. Most plugins discount the first year. Haikuform is hosted, not a plugin, so its free plan isn't a like-for-like comparison; paid plans start at $180 a year.")

    wp = scene_site_embed("inline", cap="A form embedded in a WordPress page. Plugins store entries in your WordPress database; hosted builders like Haikuform store them on their servers and embed with a block or a short code.",
        head="Book a free consultation", q1="What can we help with?", o=("New project", "Support", "Something else"))

    ev = table(["Everest Forms Pro", "First year", "Renews at", "Sites"], [
        ("Personal", "$49", "$69", "1"),
        ("Plus", "$89", "$149", "5"),
        ("Agency", "$199", "$299", "Unlimited"),
        ("Lifetime", "From $199", "No renewal", "By tier"),
    ], caption=f"From Everest Forms' own pricing page, checked {C}. The free version on wordpress.org has 90,000+ installs and 4.9 stars from 375 reviews.")

    free = hl(table(["Free version", "Conditional logic", "Payments", "Multi-step"], [
        ("Everest Forms", "No", "No", "Check its page"),
        ("Fluent Forms", "Yes", "Check its page", "Check its page"),
        ("Forminator", "Yes", "Yes, Stripe and PayPal", "Yes"),
        ("WPForms Lite", "No", "Check its page", "Check its page"),
        ("Ninja Forms", "Add-on", "Add-on", "Add-on"),
        ("<b>Haikuform</b> (hosted)", "Yes", "Yes, 0% platform fee", "Yes"),
    ], hl=-1, caption=f"From each plugin's wordpress.org page and own site, checked {C}. Gravity Forms has no free version. 'Check its page' means we couldn't confirm it."))

    tools = "".join([
     card(1, "Fluent Forms", about="Fluent Forms is the best-value WordPress plugin here: its free version already includes conditional logic, which Everest's doesn't, and Pro is $79 a year at the regular price with lifetime licences from $349. It's fast and well regarded for performance.",
          verdict="you want logic free and a reasonable Pro price."),
     card(2, "Forminator", about="Forminator, from WPMU DEV, has one of the most generous free versions: logic, multi-step forms, quizzes, polls and Stripe and PayPal payments. Pro comes with a WPMU DEV plan, listed from $50 a year for one site.",
          verdict="you want the most features without paying."),
     card(3, "WPForms", about="WPForms is the most popular beginner plugin, with a drag-and-drop builder and many templates. WPForms Lite is free but limited; paid plans list from $99 a year with a discounted first year. Logic and most addons need a paid licence.",
          verdict="you want the easiest builder and plenty of addons."),
     card(4, "Gravity Forms", about="Gravity Forms has no free version, but developers love it for its hooks, add-ons and reliability on complex sites. Basic is $59 a year for one site; payment add-ons need higher licences.",
          verdict="a developer builds and maintains the site."),
     card(5, "Ninja Forms", about="Ninja Forms has a free core and sells features as add-ons or bundles, including logic, from $99 a year. That suits sites that need one or two extras but adds up if you need many.",
          verdict="you need only one or two paid features."),
     hk(6, "Best if you'd rather not run forms inside WordPress", [("Type", "Hosted, embeds in WordPress"), ("WordPress plugin", "New"), ("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly")],
      ["Logic, payments with 0% platform fee and bookings on the free plan", "Entries don't sit in your WordPress database", "Same forms work on any site, not just WordPress", "Nothing to update when WordPress or PHP changes"],
      ["Not a plugin-native builder; the WordPress plugin is new", "Entries live on Haikuform's servers in Sydney by default", "Monthly cost on paid plans, unlike lifetime plugin licences"],
      "you want forms that don't depend on your WordPress setup.",
      "Haikuform isn't a WordPress plugin in the usual sense: forms are built and stored on Haikuform and embedded in your pages, now with a WordPress plugin (new) as well as the embed code. That's a different trade. You give up keeping entries in your own database; in return there's nothing to update, no conflicts with other plugins, and logic, payments and bookings on the free plan."),
    ])

    body = f'''
<h2>Everest Forms and its pricing</h2>
<p>Everest Forms is a lightweight WordPress form plugin with a popular free version: 20+ fields, a drag-and-drop builder and good reviews. The free version doesn't include conditional logic or payments; those need Pro.</p>
{ev}
<p>Watch the renewal. The first-year prices are discounts, and the plan renews at the regular price, so Personal goes from $49 to $69 and Plus from $89 to $149. The lifetime licence avoids that if you're sure you'll keep using it.</p>

<h2>What the free versions include</h2>
{free}
<p>If you're on Everest's free version because you didn't want to pay, Fluent Forms and Forminator give you logic for free, and Forminator adds payments too. That alone answers the question for many small sites.</p>

<h2>Six alternatives reviewed</h2>
<p>We read each plugin's wordpress.org page and own pricing on {C}. Haikuform is our product; its card explains how a hosted builder differs from a plugin.</p>
{tools}

<h2>What you pay after year one</h2>
<p>Compare renewal prices, not launch prices. Across five years, the difference between a $49 first year and a $69 renewal is small; the difference between a plugin you'll outgrow and one that fits is not. Lifetime licences from Everest, Fluent Forms and others pay off after a few years if you're settled on a tool.</p>

<h2>Plugin or hosted builder?</h2>
{figure(wp)}
<p>A plugin keeps entries in your WordPress database, works offline from other services and has no monthly fee beyond the licence. It also adds code to your site, needs updates, and can clash with your theme or other plugins. A hosted builder keeps your site lighter and works anywhere, but entries live with the vendor and paid plans are monthly. Agencies building many client sites often prefer plugins with agency licences; teams with one site and no developer often prefer hosted.</p>

<h2>Speed, spam and email delivery</h2>
<p>Three things decide whether a WordPress form works day to day, whichever plugin you choose. Speed: check whether the plugin loads its scripts on every page or only where a form appears, and test page speed before and after. Spam: every plugin here supports some mix of reCAPTCHA, hCaptcha, Turnstile or a honeypot, so turn one on from day one. Email: WordPress sends mail through your host by default, and many hosts' mail lands in spam. Use an SMTP plugin or a mail service so notifications actually arrive, and test them with an outside address.</p>

<h2>Moving off Everest Forms</h2>
{ol(["Export entries from Everest Forms as CSV before you deactivate it.",
     "Install the new plugin on a staging copy of the site, rebuild the forms and test email notifications.",
     "Check spam protection: set up reCAPTCHA, hCaptcha or a honeypot in the new tool.",
     "Replace the old form block or shortcode on each page, then test from a phone.",
     "Deactivate Everest Forms, and delete it only once you're sure you have the entries you need."])}

<h2>Verdict</h2>
<p>Fluent Forms is the best Everest Forms alternative for most WordPress sites: logic in the free version and a fair Pro price. Forminator has the most generous free version, WPForms is easiest for beginners and Gravity Forms suits developers. Haikuform is the pick if you'd rather keep forms off your WordPress install altogether.</p>
'''
    faq = [
     ("Is Everest Forms free?", f"Yes, the core plugin is free on wordpress.org, with 20+ fields. Conditional logic and payments need Pro, per its site checked {C}."),
     ("How much does Everest Forms Pro cost?", "Personal is $49 for the first year and renews at $69; Plus $89 then $149; Agency $199 then $299. Lifetime licences start at $199."),
     ("What is the best Everest Forms alternative?", "Fluent Forms for most sites, because its free version includes conditional logic. Forminator if you want payments free too."),
     ("Which free WordPress form plugin has conditional logic?", "Fluent Forms and Forminator include it free. Everest Forms and WPForms Lite don't."),
     ("Is Haikuform a WordPress plugin?", "Haikuform is a hosted form builder that embeds in WordPress pages, and it now has a WordPress plugin (new). Entries are stored on Haikuform, not in your WordPress database."),
     ("Does Gravity Forms have a free version?", "No, only a demo. Basic is $59 a year for one site."),
     ("Should I buy a lifetime plugin licence?", "If you're sure you'll use the plugin for several years, it usually pays off after two or three renewals."),
    ]
    alt_page("everest-forms-alternatives", "6 Everest Forms alternatives for WordPress (2026) | Haikuform",
      "Everest Forms alternatives compared on free features, logic, payments and renewal prices: Fluent Forms, Forminator, WPForms, Gravity Forms, Ninja Forms and Haikuform, checked December 2026.",
      "The best Everest Forms alternatives in 2026", "Logic in the free version, and fair prices when it renews.",
      "The best Everest Forms alternative for most WordPress sites is Fluent Forms, which includes conditional logic in its free version and costs $79 a year for Pro at the regular price. Forminator's free version adds payments, and Gravity Forms suits developers. Everest Forms Pro starts at $49 for the first year and renews at $69.",
      body, faq, items=["Fluent Forms", "Forminator", "WPForms", "Gravity Forms", "Ninja Forms", "Haikuform"],
      related=(f"{BASE}/fluent-forms-alternatives", f"{BASE}/forminator-alternatives", f"{BASE}/ninja-forms-alternatives", "wordpress-form-builders"),
      lede_scene=figure(renew))
