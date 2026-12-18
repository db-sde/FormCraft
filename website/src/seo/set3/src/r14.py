from ycommon import *

def build():
    cmp = hl(table(["Tool", "Type", "Saves entries", "Drag-and-drop", "Paid from"], [
        ("<b>Haikuform</b>", "Hosted, with a WordPress plugin" + NEW, "Yes", "Yes", "Free; $15 a month yearly"),
        ("Contact Form 7", "Plugin", "Only with Flamingo", "No, form tags", "Free"),
        ("WPForms", "Plugin", "Paid licence (check plan)", "Yes", "$99 a year list"),
        ("Fluent Forms", "Plugin", "Yes", "Yes", "Free; $79 a year regular"),
        ("Formidable Forms", "Plugin", "Yes", "Yes", "Free; $79 a year regular"),
        ("Ninja Forms", "Plugin", "Yes", "Yes", "Free; $99 a year regular"),
        ("Gravity Forms", "Plugin", "Yes", "Yes", "$59 a year"),
    ], hl=-1, caption=f"From each company's pages, checked {C}. Plugin prices are regular yearly prices; most offer a lower first year."))

    bars = scene_bars("What a simple contact form needs, in plugins", [
        ("Haikuform", 1, "1 tool", True), ("Fluent Forms", 1, "1 plugin", False), ("Contact Form 7", 4, "CF7 + Flamingo + spam + SMTP", False)],
        "Chart of how many pieces a contact form needs: Haikuform one tool, Fluent Forms one plugin, Contact Form 7 plus Flamingo, spam protection and an SMTP plugin",
        note="A typical setup. Many sites already run an SMTP plugin for all their email.")

    contact = scene_phone_custom([
        q(1, "What can we help with?", opts("A new project", "Support", "Something else", pick=0)),
        q(2, "Tell us about your project", field("A booking site for our studio")),
        q(3, "Best email to reach you", field("mia@studio.com")),
        done("Thanks, Mia", "We reply within one working day."),
    ], "A contact form on a phone that asks what the enquiry is about first", "A contact form in Haikuform that routes by enquiry type and stores every message.")

    tools = "".join([
     hk(1, "Best Contact Form 7 alternative with no plugin upkeep", [("Free plan", "Fair use 5,000 a month"), ("Saves entries", "Yes"), ("Spam", "CAPTCHA and duplicate blocking" + NEW), ("WordPress", "Plugin" + NEW + " or embed")],
      ["Every message saved and searchable, with notifications", "Drag-and-drop builder, no form tags", "Logic, file uploads and payments on the free plan", "Works on any site, in emails and on QR codes"],
      ["Messages are stored in Haikuform, not WordPress", "Another account to manage", "Badge removal needs Starter"],
      "you want a contact form that saves messages, stops spam and looks good without extra plugins.",
      "Haikuform replaces the whole Contact Form 7 stack (the plugin, Flamingo for saved messages, a spam add-on and an SMTP plugin) with one hosted form. Every message is saved and searchable, and the form keeps working when a WordPress update breaks a plugin."),
     card(2, "Fluent Forms", about="Fluent Forms is the closest free swap for Contact Form 7 users who want to stay inside WordPress. Its free version saves entries and has a drag-and-drop builder, so you drop Flamingo and form tags in one move.",
          verdict="you want a free plugin that saves entries and you're staying on WordPress."),
     card(3, "WPForms", about="WPForms is the plugin most beginners move to from Contact Form 7, because its builder needs no markup at all. Saving entries needs a paid licence (check the plan you're looking at), and renewals are at full price after a discounted first year.",
          verdict="you want the easiest builder and don't mind paying for a licence later."),
     card(4, "Formidable Forms", about="Formidable Forms is overkill for a single contact form, but it makes sense if your contact form is turning into a quote calculator or a directory. Paid licences run from $79 a year at regular prices.",
          verdict="your contact form is growing into calculators or listings."),
     card(5, "Ninja Forms", about="Ninja Forms suits Contact Form 7 users who like a free core and adding only what they need. Each extra, from file uploads to CRM links, comes in yearly add-on bundles starting at $99.",
          verdict="you need one or two extras on top of a free plugin."),
     card(6, "Gravity Forms", about="Gravity Forms is the developer's step up from Contact Form 7, with hooks and add-ons for custom builds. It has no free version and starts at $59 a year for one site.",
          verdict="you build custom WordPress projects and want a well-documented plugin."),
    ])

    body = f'''
<h2>Why people look for a Contact Form 7 alternative</h2>
<p>Contact Form 7 is one of the most installed plugins in WordPress history, with more than 10 million active installs. It's free, light and flexible. It's also bare by design, and that's why people move on:</p>
{ul(["<b>It doesn't save messages.</b> Its own FAQ says it doesn't save submitted messages; you need the Flamingo plugin for that.",
     "<b>No drag-and-drop builder.</b> You edit form tags, a kind of markup.",
     "<b>Email delivery problems.</b> Messages sent with your host's mail settings often land in spam unless you add an SMTP plugin.",
     "<b>Spam.</b> You add Akismet, reCAPTCHA or another tool yourself.",
     "<b>Logic, redirects and payments</b> need third-party add-ons.",
     "<b>Plain styling</b> unless your theme or custom CSS handles it."])}
{figure(bars)}

<h2>What Contact Form 7 does well</h2>
<p>To be fair: Contact Form 7 is free, stable, translated into many languages and supported by a huge community. If you only need one simple form and you're comfortable with form tags, it's a fine choice. It earns its 4 out of 5 average rating on wordpress.org. It's also light, and because it has been around for years, an answer to most problems is one search away.</p>

<h2>Contact Form 7 alternatives compared</h2>
{cmp}

{how_chosen("Contact Form 7", ["<b>Saves entries</b> without an extra plugin.",
     "<b>Builder:</b> drag-and-drop or markup.",
     "<b>Spam protection</b> built in.",
     "<b>Logic and file uploads</b> on the free version.",
     "<b>Cost for one site.</b>"])}

<h2>The best Contact Form 7 alternatives in detail</h2>
{tools}

<h2>The usual Contact Form 7 setup, and what replaces it</h2>
{table(["Need", "With Contact Form 7", "With Haikuform"], [
  ("Save messages", "Add Flamingo", "Built in"),
  ("Stop spam", "Add Akismet or reCAPTCHA", "CAPTCHA and duplicate blocking" + NEW),
  ("Reliable email delivery", "Add an SMTP plugin", "Built in; custom sender" + NEW),
  ("Conditional fields", "Add a third-party add-on", "Built in"),
  ("Redirect after sending", "Add a snippet or add-on", "Endings and redirects built in"),
  ("Payments", "Add a third-party add-on", "Stripe, Razorpay or PayPal, 0% Haikuform fee"),
  ("Modern design", "Theme or custom CSS", "Built in"),
], hl=-1)}
{figure(contact)}
<p>Our <a href="/guides/contact-form-template">contact form template guide</a> covers which fields to include and how to word them.</p>

<h2>Plugin or hosted form?</h2>
<p>If you want messages stored in your WordPress database and nothing outside your site, pick a plugin such as Fluent Forms or WPForms. If you'd rather not manage spam, email delivery and updates, and you want the same form on other pages, emails or QR codes, a hosted builder like Haikuform is simpler. Our guide to <a href="/guides/wordpress-form-builders">WordPress form builders</a> compares the main plugins.</p>

<p>Many sites move from Contact Form 7 to another free plugin first. Our guides to <a href="/guides/ninja-forms-alternatives">Ninja Forms alternatives</a> and <a href="/guides/forminator-alternatives">Forminator alternatives</a> cover two of the most common.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("A contact form that never loses a message", "Haikuform, Fluent Forms", "Entries saved by default"),
  ("A beginner's first plugin", "WPForms", "Friendly builder"),
  ("Free plugin with conditional logic", "Fluent Forms", "Generous free version"),
  ("Quote calculators", "Formidable Forms, Haikuform", "Calculations"),
  ("Developer projects in WordPress", "Gravity Forms", "Hooks and add-ons"),
  ("One very simple form, no budget", "Contact Form 7", "Free and light"),
], hl=-1, caption="Our suggestions by job.")}
<p>The deciding question for most Contact Form 7 users is whether forms should live inside WordPress. If you want entries in your own database, pick a plugin from this table. If you'd rather not depend on plugin updates, or the same form must also work in emails and on printed QR codes, a hosted form is the better fit.</p>

<h2>Tips for contact forms that get replies</h2>
{ol(["<b>Ask what the message is about first,</b> then show the right fields.",
     "<b>Keep it to three to five fields</b> for a general enquiry.",
     "<b>Say when you'll reply</b> on the form and in the confirmation.",
     "<b>Send a copy to the sender</b> so they know it arrived.",
     "<b>Test delivery</b> to Gmail and Outlook every few months.",
     "<b>Route sales and support</b> to different inboxes."])}

{privacy("Contact forms collect names and emails, so link your privacy notice next to the button. With Contact Form 7 and Flamingo, messages sit in your WordPress database; with a hosted form they sit with the provider, so say which in your notice.")}

{team_advice([
  ("Small business sites", "Losing even one enquiry costs more than any plan. Choose a tool that saves every message, so a failed email never means a lost customer."),
  ("Agencies", "Hosted forms mean no plugin updates on client sites. Haikuform's Agency plan adds client workspaces and white-label" + NEW + ", so each client sees only their own messages."),
  ("Developers", "If you like markup, CF7 is fine; add Flamingo and an SMTP plugin on day one, and test email delivery after every hosting change."),
  ("Bloggers", "A simple free plugin or a free hosted form both work; pick the one with spam protection built in, because comment spam bots find contact forms quickly."),
])}

{mistakes("Contact Form 7", ["<b>Uninstalling Flamingo first.</b> Export old messages before removing anything.",
     "<b>Leaving the old shortcode</b> on pages you forgot about; search your site for it."])}

{migrate("Contact Form 7", "If you use Flamingo, export inbound messages from its screen in your WordPress dashboard.",
   ["<b>Replace each shortcode</b> with the Haikuform WordPress plugin" + NEW + " block or an embed code."])}

<h2>When to stay with Contact Form 7</h2>
<p>Stay if you have one simple form, you're happy with form tags, Flamingo and an SMTP plugin are already set up, and spam is under control. In that case Contact Form 7 costs nothing and works. The time to move is when you notice a missing enquiry, when spam starts getting through, or when someone asks for logic or payments that would mean adding yet another add-on.</p>

<h2>Our verdict</h2>
<p>Contact Form 7 is free and light, but it doesn't save messages on its own and needs add-ons for spam, delivery and logic. Haikuform is the best alternative if you want one tool that saves every message, blocks spam and looks modern, for free. Among plugins, Fluent Forms gives the most for free, WPForms is the easiest to learn and Formidable suits calculators.</p>
'''
    faq = [
     ("What is the best alternative to Contact Form 7?", "Haikuform if you want a hosted form that saves every message and blocks spam, for free. Fluent Forms or WPForms if you'd rather stay with a WordPress plugin."),
     ("Does Contact Form 7 save submissions?", "No. Its FAQ says it doesn't save submitted messages; install the Flamingo plugin to store them."),
     ("Is Contact Form 7 free?", f"Yes. It's free on wordpress.org, with more than 10 million active installs (checked {C})."),
     ("Why are my Contact Form 7 emails going to spam?", "Usually because your host's mail settings aren't trusted by inboxes. An SMTP plugin, or a hosted form that sends mail for you, usually fixes it."),
     ("Can I use Haikuform on WordPress?", "Yes, with the Haikuform WordPress plugin (new), an embed code or a link."),
     ("Which free WordPress form plugin is best?", "Fluent Forms has one of the most generous free versions, and WPForms Lite is the easiest to learn."),
    ]
    alt_page("contact-form-7-alternatives", "6 best Contact Form 7 alternatives in 2026 (that save entries) | Haikuform",
      "Contact Form 7 alternatives compared: plugins and hosted forms that save entries, stop spam and need no markup, checked December 2026.",
      "The best Contact Form 7 alternatives in 2026", "Contact Form 7 is free and light, but it doesn't save messages on its own. These alternatives do, with less setup.",
      "The best Contact Form 7 alternative is Haikuform: a free hosted form that saves every message, blocks spam and needs no form tags, with a WordPress plugin (new). If you'd rather stay with a plugin, Fluent Forms has the most generous free version, WPForms is the easiest to learn and Formidable Forms suits calculators.",
      body, faq, items=["Haikuform", "Fluent Forms", "WPForms", "Formidable Forms", "Ninja Forms", "Gravity Forms"],
      related=(f"{BASE}/gravity-forms-alternatives", "wordpress-form-builders", "contact-form-template", ("/compare/wpforms", "Haikuform vs WPForms", "A hosted builder against the best-known WordPress plugin.")),
      lede_scene=figure(contact))
