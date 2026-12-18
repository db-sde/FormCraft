from common import *

def build():
    C = PRICES_CHECKED
    ABOUT.clear(); ABOUT.update({
     "WPForms": "WPForms is the most widely installed WordPress form plugin, with more than 5 million active installs according to its own site. Its drag-and-drop builder is beginner-friendly, and the free Lite version covers simple contact forms. Paid licences add payments, logic, surveys and integrations, from $99 a year at list price ($49.50 for the first year when we checked). Renewals are at the full price.",
     "Gravity Forms": "Gravity Forms is a long-standing choice for developers and agencies, with a large add-on ecosystem and strong hooks for custom work. There's no free version and no trial. Licences start at $59 a year for one site; the conversational forms add-on is included only on the Elite licence at $259 a year.",
     "Formidable Forms": "Formidable is built for data-heavy forms: calculators, directories and views that display entries on your site. The free plugin handles basics, and paid licences start at $79 a year ($39.50 for the first year when we checked).",
     "Fluent Forms": "Fluent Forms is fast and generous for its price, with a capable free version and paid licences from $79 a year for one site ($47 on sale when we checked). It includes conversational forms and many integrations.",
     "Ninja Forms": "Ninja Forms has a free core plugin and sells features as add-ons or bundles, from $99 a year for Plus, with 40% off the first year when we checked. It suits people who want to pay only for the pieces they use.",
     "Contact Form 7": "Contact Form 7 is free and has been a WordPress staple for years. It's lightweight and flexible, but you build forms with shortcode-style markup rather than drag and drop, and it doesn't store entries in your database without another plugin.",
     "Haikuform": "Haikuform takes a different approach. Your forms are hosted by Haikuform and embedded on your WordPress site, so they don't add load to your hosting, don't store entries in your WordPress database and don't need plugin updates for security. The Free plan includes unlimited forms, all 30 question types, logic, payments with no Haikuform fee and bookings. A WordPress plugin is part of our launch build; today you can embed any form with a few lines of code.",
     "Typeform and Jotform": "Hosted builders like Typeform and Jotform also embed on WordPress pages. They're worth considering if your team already uses them elsewhere. Typeform's free plan allows 10 responses a month and Jotform's 5 forms and 100 submissions a month.",
    })
    cmp = table(["Builder", "Type", "Free version", "Paid from", "Notes"], [
        ("WPForms", "Plugin", "Yes, Lite", "$99 a year list ($49.50 first year)", "Renews at full price"),
        ("Gravity Forms", "Plugin", "No, and no trial", "$59 a year, 1 site", "Conversational add-on on Elite ($259)"),
        ("Formidable Forms", "Plugin", "Yes", "$79 a year ($39.50 first year)", "Strong for calculators and data views"),
        ("Fluent Forms", "Plugin", "Yes", "$79 a year ($47 on sale)", "Conversational forms included"),
        ("Ninja Forms", "Plugin", "Yes, Core", "$99 a year (40% off first year)", "Add-on model"),
        ("Contact Form 7", "Plugin", "Yes, free", "Free", "Markup-based builder"),
        ("<b>Haikuform</b>", "Hosted, embedded", "Yes, unlimited forms", "$15 a month billed yearly", "Payments and bookings on free; plugin in launch build"),
    ], hl=-1, caption=f"Plugin prices from each plugin's own pricing page, checked {C}. First-year and sale prices change often; renewal prices are what you'll pay from year two.")
    cmp = cmp.replace("<tr><td><b>Haikuform", '<tr class="hlrow"><td><b>Haikuform', 1)
    bars = scene_bars("Cheapest paid licence: first year vs renewal", [
        ("WPForms first year", 49.5, "$49.50", False), ("WPForms renewal", 99, "$99", False),
        ("Formidable first year", 39.5, "$39.50", False), ("Formidable renewal", 79, "$79", False),
        ("Fluent first year", 47, "$47", False), ("Fluent renewal", 79, "$79", False), ("Gravity Forms", 59, "$59", False)],
        "Bar chart comparing first-year and renewal prices: WPForms $49.50 then $99, Formidable $39.50 then $79, Fluent Forms $47 then $79, Gravity Forms $59",
        note=f"Prices a year for one site, checked {C}.")
    tools = "".join([
     tool(1, "WPForms", "Best plugin for beginners", [("Free", "Lite"), ("Paid from", "$99 a year list"), ("Installs", "5M+ (its own figure)"), ("Builder", "Drag and drop")],
      ["Very easy to use", "Huge user base and help content"], ["Renewals at full price", "Many features only on higher licences"], "you want the most popular, beginner-friendly plugin."),
     tool(2, "Gravity Forms", "Best for developers and agencies", [("Free", "No"), ("Paid from", "$59 a year"), ("Add-ons", "Large ecosystem"), ("Conversational", "Elite only")],
      ["Flexible and developer-friendly", "Mature add-on ecosystem"], ["No free version or trial"], "you build custom solutions on WordPress."),
     tool(3, "Formidable Forms", "Best for calculators and data apps", [("Free", "Yes"), ("Paid from", "$79 a year"), ("Strength", "Views and calculations"), ("First year", "$39.50")],
      ["Display entries on your site", "Strong calculations"], ["Steeper learning curve"], "you're building a directory or calculator."),
     tool(4, "Fluent Forms", "Best value plugin", [("Free", "Yes"), ("Paid from", "$79 a year"), ("Conversational", "Included"), ("Speed", "Lightweight")],
      ["Generous free version", "Conversational forms included"], ["Smaller ecosystem than WPForms"], "you want many features for a fair price."),
     tool(5, "Ninja Forms", "Best pay-for-what-you-use plugin", [("Free", "Core"), ("Paid from", "$99 a year"), ("Model", "Add-ons"), ("First year", "40% off")],
      ["Buy only the add-ons you need"], ["Costs add up with add-ons"], "you need one or two specific extras."),
     tool(6, "Contact Form 7", "Best free, lightweight plugin", [("Price", "Free"), ("Builder", "Markup"), ("Entries", "Not stored by default"), ("Extras", "Through other plugins")],
      ["Free and light"], ["No drag and drop; entries not stored"], "you just need a simple contact form and don't mind some markup."),
     tool(7, "Haikuform", "Best hosted builder for WordPress", [("Free", "Unlimited forms"), ("Paid from", "$15 a month yearly"), ("Payments", "0% Haikuform fee"), ("Plugin", "In launch build")],
      ["No load on your hosting or database", "Payments and bookings on free", "Same forms work outside WordPress too"],
      ["Monthly subscription rather than a yearly licence", "Plugin not out yet; embed code today"],
      "you want forms that don't depend on your WordPress setup.", us=True, link="/form-builder"),
     tool(8, "Typeform and Jotform", "Best if your team already uses them", [("Typeform free", "10 a month"), ("Jotform free", "5 forms, 100 a month"), ("WordPress", "Embed"), ("Hosting", "Hosted")],
      ["Familiar to many teams"], ["Tighter free limits"], "your company already pays for one of them."),
    ])
    steps = scene_checklist("Add a Haikuform form to WordPress", [
        "Build and publish your form in Haikuform",
        "Choose Share, then Embed, and pick a style",
        "Copy the embed code",
        "Add a Custom HTML block in WordPress and paste",
        "Preview on a phone and publish the page",
    ], "A five-step checklist for embedding a Haikuform form on a WordPress page", cap="Embedding a hosted form takes about two minutes.")

    body = f'''
<h2>Two ways to add forms to WordPress</h2>
<p>There are two kinds of form builder for WordPress, and choosing between them matters more than choosing between brands.</p>
<h3>Form plugins</h3>
<p>A form plugin, like WPForms or Gravity Forms, runs inside your WordPress site. You build forms in the WordPress dashboard, and entries are stored in your site's database. You usually pay a yearly licence per site or group of sites.</p>
<h3>Hosted form builders</h3>
<p>A hosted builder, like Haikuform, Typeform or Jotform, runs on its own servers. You build forms in its app and embed them on your WordPress pages with a block, a shortcode or a few lines of code. Entries are stored with the form builder, not in WordPress. You usually pay a monthly or yearly subscription, often with a free plan.</p>
{table(["", "WordPress plugin", "Hosted builder"], [
  ("Where entries are stored", "Your WordPress database", "The form builder's servers"),
  ("Load on your hosting", "Adds some", "Almost none"),
  ("Updates and security patches", "Your job", "Handled by the builder"),
  ("Works on non-WordPress sites", "No", "Yes, the same form anywhere"),
  ("Pricing", "Yearly licence per site", "Free plan or monthly subscription"),
  ("Customisation with code", "Deep, with PHP hooks", "CSS, webhooks and APIs"),
  ("If WordPress goes down", "Forms go down too", "Form links still work"),
], hl=-1)}
<p>Plugins suit people who want everything inside WordPress and are comfortable maintaining it. Hosted builders suit people who want forms to keep working whatever happens to the site, or who use forms in many places: a website, emails, social profiles and ads.</p>

<h2>WordPress form builders compared</h2>
{cmp}
{figure(bars)}
<p>One thing to watch with plugins: many advertise a lower first-year price, then renew at the full price. When you compare, look at the renewal price, because that's what you'll pay every year after the first.</p>

<p>WPForms is the plugin people most often weigh against a hosted builder. Our <a href="/compare/wpforms">Haikuform vs WPForms comparison</a> sets the two side by side, including what each costs a year.</p>

<h2>How we chose them</h2>
<p>We included the plugins with the largest user bases and the hosted builders most often embedded on WordPress. We read each one's pricing page and documentation in December 2026, and compared them on ease of use, the free version, price including renewals, payments, logic and conversational forms. Haikuform is our product; we've included it as the hosted option and been clear about where plugins are stronger.</p>

<h2>The 8 best form builders for WordPress</h2>
{tools}

<p>If your form is in Google Forms today, our guide to <a href="/guides/embed-google-form-wordpress">embedding a Google Form in WordPress</a> shows how to place it on a page and where the embed falls short.</p>

<h2>How to add a Haikuform form to WordPress</h2>
<p>Today, you embed Haikuform forms on WordPress with a short piece of code. It works with the block editor, classic editor and page builders like Elementor and Divi.</p>
{ol(["Build your form in Haikuform and publish it.",
     "Open <b>Share</b>, choose <b>Embed</b> and pick a style: inline, popup, slide-in, side tab or button.",
     "Copy the embed code.",
     "In WordPress, add a <b>Custom HTML</b> block where you want the form, and paste the code. In Elementor or Divi, use their HTML or code module.",
     "Preview the page on a phone and a computer, then publish."])}
{figure(steps)}
<p>Our WordPress plugin is part of our launch build. It will let you pick a form from a list inside WordPress instead of pasting code. Until then, the embed code does the same job. See <a href="/help/embed-a-form">how to embed a form</a> for each style.</p>
{figure(scene_site_embed("inline", "An inline Haikuform form embedded on a WordPress page.", head="Book a free consultation", q1="What would you like help with?", o=("Kitchen", "Bathroom", "Whole home")))}

<p>Two plugins get a page of their own: see our guides to <a href="/guides/gravity-forms-alternatives">Gravity Forms alternatives</a> and <a href="/guides/contact-form-7-alternatives">Contact Form 7 alternatives</a> if you are moving off either one.</p>

<p>Two more options have guides of their own: <a href="/guides/everest-forms-alternatives">Everest Forms alternatives</a> for a free plugin, and <a href="/guides/formcrafts-alternatives">FormCrafts alternatives</a> for a hosted builder that embeds in WordPress.</p>

<h2>Choosing the right WordPress form builder</h2>
{table(["If you need", "Choose"], [
  ("A simple contact form, free", "WPForms Lite, Contact Form 7 or Haikuform Free"),
  ("The easiest plugin for a beginner", "WPForms"),
  ("Custom development and many add-ons", "Gravity Forms"),
  ("Calculators, directories or front-end data views", "Formidable Forms"),
  ("Lots of features for a modest price", "Fluent Forms"),
  ("Payments and bookings without a paid licence", "Haikuform"),
  ("Forms that also work outside WordPress", "Haikuform, Typeform or Jotform"),
  ("No extra load on a slow host", "A hosted builder such as Haikuform"),
], hl=-1)}


<h2>What to look for in a WordPress form builder</h2>
{ul(["<b>The renewal price</b>, not just the first-year offer.",
     "<b>How many sites the licence covers.</b> Gravity Forms Basic covers 1 site, Pro 3 and Elite unlimited, for example.",
     "<b>Which features need a higher licence</b>, such as payments, logic, surveys or conversational forms.",
     "<b>Where entries are stored</b>, and whether you can export them easily.",
     "<b>Spam protection</b> that works without annoying real visitors.",
     "<b>How the form looks on a phone</b>, with your theme's styles applied.",
     "<b>Accessibility:</b> labels, keyboard use and screen reader support."])}

<h2>Taking payments on WordPress forms</h2>
<p>Most plugins take payments through Stripe and PayPal on their paid licences, sometimes through separate add-ons. If you already run WooCommerce, it may make sense to sell products there and keep forms for enquiries. For one-off payments like deposits, class fees or event tickets, a form with a payment question is simpler than a full shop.</p>
<p>With a hosted builder, payments are handled outside WordPress, so card details never touch your site. Haikuform supports Stripe, Razorpay (including UPI) and PayPal on every plan, with no Haikuform fee; your payment provider's own fees still apply. Read our guide on <a href="/guides/razorpay-upi-payments">collecting payments with Razorpay and UPI</a>.</p>

<h2>Conversational forms on WordPress</h2>
<p>One-question-at-a-time forms can feel easier on a phone, especially for longer forms. On WordPress, Fluent Forms includes conversational forms, and Gravity Forms offers them as an add-on on its Elite licence. Hosted builders like Haikuform and Typeform are built around this style, and Haikuform lets you switch any form between conversational and a classic page. Our <a href="{BASE}/conversational-forms">conversational forms guide</a> explains when each style works best.</p>

<h2>Forms for agencies managing many WordPress sites</h2>
<p>If you build sites for clients, licence terms matter. Plugins usually price by the number of sites, so a licence for unlimited sites can be cheaper than several single-site licences. With a hosted builder, you manage every client's forms in one account. Haikuform's Agency plan includes your workspace plus 10 client workspaces, full white-label and client logins at $119 a month billed yearly, and the same forms work whether a client's site runs on WordPress, Webflow or anything else.</p>

<p>Our page on <a href="/industries/agencies">forms for marketing agencies</a> shows how client workspaces, white-label and client logins fit into agency work.</p>

<h2>Accessibility</h2>
<p>Whatever you choose, check that forms have visible labels, work with a keyboard, show clear error messages and can be read by screen readers. Test one form yourself by tabbing through it without a mouse. Haikuform forms are built to be used by keyboard and screen reader, and our <a href="/accessibility">accessibility page</a> describes what we support.</p>

<h2>Spam, speed and security</h2>
<h3>Spam</h3>
<p>Every public WordPress form attracts spam. Most plugins offer CAPTCHA or honeypot options, sometimes on paid licences or through another plugin. Haikuform forms include CAPTCHA and duplicate blocking, handled on our servers rather than your site.</p>
<h3>Speed</h3>
<p>Plugins load their scripts and styles on your site, which can slow pages a little, especially if several plugins are active. Most good plugins load their files only on pages with a form. Hosted forms load from the builder's servers when the form appears.</p>
<h3>Security</h3>
<p>Plugins are part of your site, so keeping them updated is part of keeping your site safe. Entries stored in your database are as safe as your hosting, backups and admin passwords. Hosted builders take that work on themselves, so check their security pages for how they store and protect data.</p>


<h2>Common problems with WordPress forms, and fixes</h2>
<h3>Notification emails don't arrive</h3>
<p>This is the most common WordPress form complaint. Many hosts send email in a way that inboxes treat as suspicious, so form notifications land in spam or never arrive. The usual fix is an SMTP plugin that sends email through a proper email service, plus correct SPF and DKIM records on your domain. Hosted builders send notifications from their own email systems, which avoids this problem on your site.</p>
<h3>Entries are lost when something breaks</h3>
<p>If a plugin update, a full disk or a database error interrupts a submission, the entry can be lost. Regular backups help, and so does a form builder that stores entries away from your site.</p>
<h3>The form looks wrong in your theme</h3>
<p>Themes style inputs and buttons differently, so a form can look out of place. Most plugins offer style settings, and a few lines of CSS usually fix the rest. Hosted forms bring their own styles, which you set once in the builder and which look the same on every site.</p>
<h3>Caching breaks the form</h3>
<p>Aggressive page caching can serve stale security tokens, so submissions fail for some visitors. Exclude form pages from caching, or use a form that loads its own fresh code each time.</p>
<h3>The form is slow on a phone</h3>
<p>Heavy pages with many plugins can make forms slow to load and slow to submit on mobile connections. Test your form page on a phone over mobile data, not only on office wifi.</p>

<p>Four more WordPress plugins have guides of their own: <a href="/guides/ninja-forms-alternatives">Ninja Forms alternatives</a>, <a href="/guides/fluent-forms-alternatives">Fluent Forms alternatives</a>, <a href="/guides/formidable-forms-alternatives">Formidable Forms alternatives</a> and <a href="/guides/forminator-alternatives">Forminator alternatives</a>.</p>

<h2>Moving from a plugin to a hosted builder</h2>
<p>If you're switching from a plugin, export your entries to CSV first, so your records stay with you. Rebuild each form in the new builder from a template, connect payments and notifications, then swap the plugin's block for the embed code on each page. Keep the old plugin active but unused for a few weeks in case you need to check old entries, then remove it.</p>
'''
    faq = [
     ("What is the best form builder for WordPress?", "WPForms is the easiest plugin for beginners, Gravity Forms suits developers, Fluent Forms is good value and Haikuform is the best hosted option if you want payments and bookings free and no load on your site."),
     ("Is there a free WordPress form plugin?", "Yes. WPForms Lite, Contact Form 7, Formidable, Fluent Forms and Ninja Forms all have free versions. Haikuform's Free plan also works on WordPress through an embed."),
     ("Should I use a plugin or a hosted form builder?", "Use a plugin if you want everything inside WordPress and don't mind maintaining it. Use a hosted builder if you want forms that don't depend on your site and work in other places too."),
     ("How do I add a Haikuform form to WordPress?", "Copy the embed code from Share, then Embed, and paste it into a Custom HTML block. A WordPress plugin is part of our launch build."),
     ("Does WPForms renew at full price?", f"Yes. When we checked on {C}, WPForms Basic was $49.50 for the first year and $99 a year at list price."),
     ("Does Gravity Forms have a free version?", "No. Gravity Forms has no free version and no trial; licences start at $59 a year."),
     ("Can I take payments with a WordPress form?", "Yes, with paid licences of most plugins, or on every Haikuform plan with no Haikuform fee."),
    ]
    pillar("wordpress-form-builders", "Best WordPress form builders in 2027: plugins vs hosted, compared | Haikuform",
      "WPForms, Gravity Forms, Formidable, Fluent Forms, Ninja Forms, Contact Form 7 and hosted builders compared on price, renewals, payments and ease of use.",
      "The best WordPress form builders in 2027", "Plugins or hosted forms? We compare the most popular WordPress form builders on price, renewals, features and upkeep.",
      "WPForms is the easiest WordPress form plugin for beginners, Gravity Forms is best for developers, and Fluent Forms is the best value. If you'd rather not run forms inside WordPress, a hosted builder like Haikuform embeds on any page, adds no load to your hosting and includes payments and bookings on its Free plan.",
      body, faq, kind="Comparison", items=["WPForms", "Gravity Forms", "Formidable Forms", "Fluent Forms", "Ninja Forms", "Contact Form 7", "Haikuform", "Typeform and Jotform"],
      related=("contact-form-template", "best-online-form-builders", "conversational-forms", "booking-form"),
      lede_scene=figure(scene_site_embed("popup", "A Haikuform form opening as a popup on a WordPress site.")))
