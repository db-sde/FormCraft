from zcommon import *

def build():
    fp = table(["Forminator option", "Price", "Sites", "What you get"], [
        ("Forminator (free)", "$0", "Any", "Unlimited forms, conditional logic, calculations, quizzes, polls, Stripe and PayPal"),
        ("WPMU DEV Basic", "$50 a year, as listed", "1", "Forminator Pro plus WPMU DEV's other Pro plugins and hosting credit"),
        ("WPMU DEV Standard", "$75 a year, as listed", "3", "As above"),
        ("WPMU DEV Plus", "$100 a year, as listed", "10", "As above"),
    ], hl=-1, caption=f"From Forminator's wordpress.org listing and WPMU DEV's plan pages, checked {C}. Forminator Pro isn't sold on its own.")

    quiz = scene_phone_custom([
        q(1, "Which plan suits your team?", opts("Just me", "2 to 10 people", "More than 10", pick=1)),
        q(2, "Do you take payments?", opts("Yes", "No", pick=0)),
        q(3, "Where should we send your result?", field("you@company.com")),
        done("You're a Pro team", "We've sent a short guide to your inbox."),
    ], "A product-match quiz on a phone that asks about team size and payments, captures an email and shows a result",
       cap="A product-match quiz that captures an email before the result. Forminator and Haikuform can both build this for free.")

    cmp = hl(table(["Tool", "Type", "Free version", "Paid from", "Best for"], [
        ("<b>Haikuform</b>", "Hosted, with a WordPress plugin" + NEW, "Yes, fair use 5,000 a month", "$15 a month yearly", "Forms shared beyond one site, team inbox, drop-off data"),
        ("WPForms", "Plugin", "Yes, Lite", "$99 a year list", "Beginners who want templates"),
        ("Fluent Forms", "Plugin", "Yes, with logic", "$79 a year regular", "A fast plugin with one licence for all features"),
        ("Ninja Forms", "Plugin", "Yes, core only", "$99 a year", "Buying only the add-ons you need"),
        ("Gravity Forms", "Plugin", "No", "$59 a year", "Developers"),
        ("Formidable Forms", "Plugin", "Yes, Lite", "$79 a year regular", "Calculators and entry listings"),
        ("Tally", "Hosted", "Unlimited, fair use", "$24 a month", "Simple hosted forms"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    split = scene_split("The same form, two homes: a plugin keeps entries in your WordPress database; a hosted builder keeps them in the builder and sends copies to your tools.")

    tools = "".join([
     hk(1, "Best hosted alternative to Forminator", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Card fee", "0% from Haikuform"), ("Hosting", "Haikuform")],
      ["Logic, calculations, quizzes, uploads, signatures and payments on the free plan", "Forms work on any site, by link, QR code or email", "Results with filters, assignees and comments", "No plugin to update, no extra load on your site"],
      ["Entries stay in Haikuform, not WordPress", "Can't create WordPress posts or register users", "Paid plans cost more than a WPMU DEV Basic plan"],
      "you want Forminator's free features without running them inside WordPress.", HK_ABOUT),
     card(2, "WPForms"), card(3, "Fluent Forms"), card(4, "Ninja Forms"), card(5, "Gravity Forms"), card(6, "Formidable Forms"), card(7, "Tally"),
    ])

    body = f'''
<h2>Why people look for a Forminator alternative</h2>
<p>Forminator, from WPMU DEV, has one of the most generous free versions of any WordPress form plugin. The wordpress.org listing shows more than 600,000 active installs, and the free plugin includes conditional logic, calculations, quizzes, polls and Stripe and PayPal payments. That makes it hard to beat on price. People still look for alternatives, and the reasons tend to be these:</p>
{ul(["<b>Pro comes as part of a bundle.</b> You can't buy Forminator Pro alone; it comes with a WPMU DEV plan that includes other plugins you may not need.",
     "<b>A few features need Pro.</b> E-signatures and Stripe subscriptions are the main ones.",
     "<b>It's a large plugin.</b> Reviews by rival plugin makers describe it as heavier than lightweight form plugins. That's their view, but on a slow host every plugin adds up.",
     "<b>Styling can take work.</b> Matching forms to a theme sometimes needs custom CSS.",
     "<b>Forms stay inside WordPress.</b> Sharing a form by link, using it on a second site or a landing page builder, or handing responses to a team is harder from a plugin.",
     "<b>No lifetime deal.</b> Some rivals offer a one-time licence; WPMU DEV plans renew yearly."])}
{figure(split)}

<h2>Forminator pricing, explained</h2>
{fp}
<p>For most small sites, free Forminator is enough, and WPMU DEV's plans are cheap if you also use its caching, security or backup plugins. The case for switching is rarely price. It's about where your forms live, who handles them and what happens to responses after they arrive.</p>

<h2>Forminator alternatives compared</h2>
{cmp}

{how_chosen("Forminator", ["<b>Free features</b> compared with Forminator's, which set a high bar.",
     "<b>Where forms and entries live</b>: your site or a hosted service.",
     "<b>Team handling</b> of responses: roles, assignment, comments.",
     "<b>Upkeep</b> such as updates, spam and email delivery.",
     "<b>Price at renewal</b> for the features you use."])}

<h2>The best Forminator alternatives in detail</h2>
{tools}

<h2>Free features: Forminator compared with Haikuform</h2>
{table(["Feature", "Forminator free", "Haikuform Free"], [
  ("Unlimited forms", "Yes", "Yes"),
  ("Conditional logic", "Yes", "Yes"),
  ("Calculations", "Yes", "Yes, plus scoring"),
  ("Quizzes and polls", "Yes", "Quiz scoring, NPS, rating and ranking"),
  ("Stripe and PayPal", "Yes", "Yes, plus Razorpay, with 0% Haikuform fee"),
  ("E-signature", "Pro", "Signature question"),
  ("Share by link or QR code", "Not its focus", "Yes"),
  ("Drop-off per question", "Not listed", "Summary charts and drop-off per question"),
  ("Entries in your WordPress database", "Yes", "No"),
  ("Create WordPress posts or users", "Yes, with its post data and registration forms", "No"),
], hl=-1, caption=f"From Forminator's wordpress.org listing and Haikuform's features page, checked {C}.")}
<p>The two free versions are close. The real split is the last two rows. If your forms create posts or register users, a plugin is the right tool. If your forms collect leads, applications, bookings or feedback, a hosted builder takes the work off your site.</p>
{figure(quiz)}

<p>Everest Forms is another free plugin people try next. Our guide to <a href="/guides/everest-forms-alternatives">Everest Forms alternatives</a> compares it with the tools here.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("User registration and front-end posting", "Forminator or Gravity Forms", "They write to WordPress itself"),
  ("Lead and quote forms shared on ads and social", "Haikuform", "Hosted link, embed and drop-off data"),
  ("A fast, simple plugin with one licence", "Fluent Forms", "Every feature on every licence"),
  ("Beginners who want templates", "WPForms", "Guided builder"),
  ("Free hosted forms with no site at all", "Tally", "Unlimited under fair use"),
], hl=-1, caption="Our suggestions by job.")}

{team_advice([
  ("Small businesses", "Keep Forminator if it's working. Consider a hosted builder when the same forms are needed on ads, email and social, not only on your site."),
  ("Agencies", "WPMU DEV suits agencies that manage many sites with its other plugins. Haikuform's Agency plan gives each client a branded workspace and login" + NEW + " instead of a plugin per site."),
  ("Teams that share leads", "Results with filters, saved views, status, assignee and comments make a shared lead inbox without a separate tool."),
])}

{privacy("WordPress entries sit in your site's database and backups, so a site breach also exposes form data.")}

{mistakes("Forminator", ["<b>Forgetting quiz and poll results.</b> Export them before you deactivate the plugin.",
     "<b>Leaving registration forms behind.</b> If a form creates users, keep a plugin for that one form."])}

{migrate("Forminator", "Export each form's submissions as CSV from Forminator's Submissions screen.",
   ["<b>Rebuild quizzes</b> with the same scoring and test each outcome.",
    "<b>Embed with the Haikuform WordPress plugin" + NEW + "</b> or a code where the old form sat."])}

<h2>When to stay with Forminator</h2>
<p>Stay if your forms create posts or users, if you use other WPMU DEV plugins, or if your forms are simple and only live on your site. Its free version is excellent.</p>

<h2>Our verdict</h2>
<p>Forminator's free plugin sets a high bar, so the best alternative depends on what you're missing. For forms that need to reach people beyond your site, with a team inbox and drop-off data and nothing to maintain, Haikuform is the strongest hosted choice. Inside WordPress, Fluent Forms and WPForms are the closest plugins.</p>
'''
    faq = [
     ("What is the best alternative to Forminator?", "For hosted forms you can share anywhere, Haikuform, which also has logic, calculations, quizzes and payments on its free plan. Inside WordPress, Fluent Forms and WPForms are the closest."),
     ("Is Forminator really free?", "Yes. The free plugin includes conditional logic, calculations, quizzes, polls and Stripe and PayPal payments. Pro features such as e-signatures and Stripe subscriptions come with a WPMU DEV plan."),
     ("How much does Forminator Pro cost?", f"Forminator Pro comes only with a WPMU DEV plan, listed from $50 a year for one site when we checked on {C}."),
     ("Can I buy Forminator Pro on its own?", "No. It's part of WPMU DEV's plans, which also include its other Pro plugins."),
     ("Does Haikuform work with WordPress?", "Yes. You can embed Haikuform forms with an embed code or the Haikuform WordPress plugin" + NEW + ". Entries stay in Haikuform rather than in your WordPress database."),
     ("Can Haikuform register WordPress users like Forminator?", "No. For registration and front-end posting, keep a WordPress plugin for those forms."),
     ("Which is lighter, Forminator or a hosted form?", "A hosted form runs on the builder's servers, so your site only loads the embed. A plugin runs inside WordPress."),
    ]
    alt_page("forminator-alternatives", "7 best Forminator alternatives in 2026 (free and paid) | Haikuform",
      "Forminator alternatives compared: WordPress plugins and hosted builders, with free features, prices and the jobs each suits, checked December 2026.",
      "The best Forminator alternatives in 2026", "Forminator's free plugin is generous. Here's when another tool fits better, and which one.",
      "The best Forminator alternative for forms you share beyond your website is Haikuform: logic, calculations, quizzes, signatures and payments are free, forms work by link, embed or QR code, and there's nothing to maintain. Inside WordPress, Fluent Forms and WPForms are the closest plugins. Keep Forminator for forms that create posts or register users.",
      body, faq, items=["Haikuform", "WPForms", "Fluent Forms", "Ninja Forms", "Gravity Forms", "Formidable Forms", "Tally"],
      related=("wordpress-form-builders", f"{BASE}/fluent-forms-alternatives", f"{BASE}/ninja-forms-alternatives", "online-quiz-makers"),
      lede_scene=figure(quiz))
