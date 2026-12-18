from zcommon import *

def build():
    mp = table(["MachForm option", "Price", "Covers"], [
        ("Standard (self-hosted)", "$99 once, then $29 a year for updates", "1 website"),
        ("Professional (self-hosted)", "$199 once, then $49 a year", "Up to 10 websites"),
        ("Unlimited (self-hosted)", "$499 once, then $120 a year", "Unlimited websites"),
        ("Cloud Personal", "$15 a month", "2,000 entries"),
        ("Cloud Small Business", "$25 a month", "10,000 entries"),
        ("Cloud Enterprise", "$99 a month", "50,000 entries"),
        ("Cloud Enterprise Plus", "$249 a month", "Unlimited entries"),
    ], hl=-1, caption=f"From MachForm's website, checked {C}. Self-hosted licences include a year of updates and support; renewal keeps them coming. Cloud is offered in a US or EU data centre.")

    bars = scene_bars("Three-year cost, one site, self-hosted vs hosted", [
        ("Haikuform Free", 0, "$0", True), ("MachForm Standard", 157, "$157 + server", False),
        ("Haikuform Starter", 540, "$540", False), ("MachForm Cloud Small Business", 900, "$900", False)],
        "Bar chart of three-year cost: Haikuform Free $0, MachForm Standard $157 plus your own server, Haikuform Starter $540, MachForm Cloud Small Business $900",
        note=f"MachForm Standard: $99 plus two years of $29 renewals. Server, backups and your time aren't counted. Haikuform Starter billed yearly. Prices checked {C}.")

    split = scene_split("Self-hosted means the form, the database and the email sending all run on your server. Hosted means the builder runs them for you.")

    cmp = hl(table(["Tool", "Self-host", "Hosted from", "Best for"], [
        ("<b>Haikuform</b>", "No", "Free, fair use 5,000 a month", "Hosted forms with no server work"),
        ("LimeSurvey", "Yes, free Community Edition", "$39 a month (Cloud Basic)", "Surveys on your own server"),
        ("Formbricks", "Yes, free Community Edition", "By quote", "Open-source feedback and in-app surveys"),
        ("Gravity Forms", "Inside WordPress", "$59 a year", "WordPress sites"),
        ("Jotform", "No", "$34 a month yearly", "Templates and widgets"),
        ("Wufoo", "No", "$16.25 a month yearly", "Simple classic forms"),
        ("Cognito Forms", "No", "$19 a month yearly", "Calculated forms"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    tools = "".join([
     hk(1, "Best MachForm alternative if you're done running a server", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Hosting", "Sydney, managed"), ("Updates", "Automatic")],
      ["Logic, calculations, uploads, signatures and payments on the free plan", "One question at a time or a classic page", "Email delivery handled, plus custom SMTP" + NEW, "Embeds on any site, or a hosted link"],
      ["Not self-hostable; data is hosted in Sydney", "No one-time licence", "Entries live in Haikuform, not your database"],
      "you bought MachForm to avoid monthly fees, but the server upkeep now costs more than a plan.",
      "Haikuform takes the server off your hands: no PHP versions, no backups, and notification emails sent for you instead of from your own server. The free plan covers what most MachForm installs do (logic, uploads and payments), so leaving a one-time licence doesn't have to mean a new monthly bill."),
     card(2, "LimeSurvey", about="LimeSurvey is the natural move for MachForm users who must keep data on their own server, since its Community Edition is free and open source. It is built for surveys rather than order or contact forms, so it fits research better than business forms.",
          verdict="your forms are surveys and they must run on your own server."),
     card(3, "Formbricks", about="Formbricks is another self-hosted, open-source option, with a more modern builder than MachForm. It focuses on feedback and in-app surveys, and its paid plans are by quote.",
          verdict="you want open source and your forms are mostly feedback surveys."),
     card(4, "Gravity Forms", about="Gravity Forms keeps the MachForm idea of data on your own server, but inside WordPress. If your site already runs on WordPress, it removes the separate PHP app you had to maintain. It starts at $59 a year for one site.",
          verdict="your site runs on WordPress and you want entries in its database."),
     card(5, "Jotform", about="Jotform is the hosted builder with the most templates and widgets, which helps MachForm users with many different forms. Its free plan allows 5 forms and 100 submissions a month, so most will pay for Bronze.",
          verdict="you have many kinds of form and want a template for each."),
     card(6, "Wufoo", about="Wufoo is close to MachForm in spirit: classic, simple forms that have worked the same way for years. Its free plan allows 5 forms and 100 entries a month, and payments start on Professional at $33.25 a month billed yearly.",
          verdict="you want simple classic forms hosted for you, with little change."),
     card(7, "Cognito Forms", about="Cognito Forms suits MachForm users who built long order or registration forms with sums and repeating sections. Its free plan allows 100 entries a month and Pro is $19 a month billed yearly.",
          verdict="your forms calculate prices and repeat sections."),
    ])

    body = f'''
<h2>Why people look for a MachForm alternative</h2>
<p>MachForm is a PHP form builder that you buy once and install on your own server. For many years it was the go-to for people who wanted forms without a monthly bill, and it still has a loyal following. It also offers a hosted cloud version. The reasons people now compare it with other tools are mostly about the self-hosted model:</p>
{ul(["<b>You run the server.</b> PHP versions, database updates, backups and security patches are your job.",
     "<b>Email delivery is on you.</b> Notification emails sent from your own server often land in spam unless you set up SMTP and DNS records properly.",
     "<b>Updates need a renewal.</b> After the first year, updates and support are $29 to $120 a year.",
     "<b>The builder feels older.</b> Newer tools offer one-question-at-a-time forms, better phone layouts and built-in analytics.",
     "<b>Cloud pricing climbs with entries.</b> Hosted MachForm is $25 a month for 10,000 entries and $99 for 50,000."])}
{figure(bars)}

<h2>MachForm pricing</h2>
{mp}
<p>A $99 licence looks cheaper than any monthly plan, and for a low-traffic form on a server you already maintain, it can be. The hidden cost is time: one evening fixing a broken PHP upgrade or a spam flood wipes out a year of savings. Count that before you compare.</p>
{figure(split)}

<h2>MachForm alternatives compared</h2>
{cmp}

{how_chosen("MachForm", ["<b>Self-hosting</b>: needed by policy, or just habit?",
     "<b>Total cost over three years</b>, including server and time.",
     "<b>Email delivery</b> and spam protection.",
     "<b>The builder</b>: phone layout, logic and design.",
     "<b>Data location</b>: US, EU or elsewhere."])}

<h2>The best MachForm alternatives in detail</h2>
{tools}

<h2>Feature check: MachForm and Haikuform</h2>
{table(["Need", "MachForm", "Haikuform"], [
  ("Runs on your own server", "Yes", "No"),
  ("Pay once", "Yes, self-hosted", "No, Free plan or monthly"),
  ("Conditional logic", "Yes", "Yes, free"),
  ("Payments", "Yes, with supported gateways", "Stripe, Razorpay, PayPal, 0% Haikuform fee, free"),
  ("One question at a time", "No", "Yes"),
  ("Drop-off per question", "Not listed", "Yes"),
  ("Team roles and comments", "Multiple users", "Roles, assignees and comments"),
  ("Data location choice", "Your server, or US or EU cloud", "Sydney"),
], hl=-1, caption=f"From MachForm's website and Haikuform's features page, checked {C}.")}

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Forms that must stay on your own server", "LimeSurvey or Formbricks", "Open-source self-hosting"),
  ("Forms on a WordPress site", "Gravity Forms", "Plugin, data in WordPress"),
  ("Hosted forms with payments and no upkeep", "Haikuform", "Free plan with payments"),
  ("Simple contact forms on a budget", "Wufoo or Haikuform", "Low or no cost"),
  ("Long calculated order forms", "Cognito Forms", "Calculation engine"),
], hl=-1, caption="Our suggestions by job.")}
<p>Start with where your entries have to live. If a policy says your own server, your choices are LimeSurvey, Formbricks or a WordPress plugin. If not, compare the hosted tools on price against what your server, backups and renewals really cost you each year, including the hours.</p>

{team_advice([
  ("Small businesses", "If no one on your team enjoys server work, a hosted plan removes a risk that rarely shows until something breaks, such as a PHP upgrade by your host that stops the forms overnight."),
  ("Developers and agencies", "MachForm Unlimited suits agencies that host many client sites. Haikuform's Agency plan gives each client a branded workspace instead" + NEW + "."),
  ("Organisations with EU data rules", "MachForm Cloud offers an EU data centre. Haikuform is hosted in Sydney, so check your rules first, and ask your data protection lead whether a transfer outside the EU needs extra paperwork."),
])}

{privacy("If you self-host, your server's security is the form's security, including backups that contain entries.")}

{mistakes("MachForm", ["<b>Deleting the database too early.</b> Keep a backup of the MachForm database until you've checked every export.",
     "<b>Leaving the old install online.</b> An unmaintained PHP app is a security risk. Remove it once you've moved."])}

{migrate("MachForm", "Export entries from each form as CSV or Excel in MachForm, and back up the database.",
   ["<b>Rebuild forms</b>, keeping the same field names so exports line up.",
    "<b>Swap embed codes</b> page by page and test notifications."])}

<h2>When to stay with MachForm</h2>
<p>Stay if your forms must run on your own server, your server is well maintained, and the forms work. A paid-up licence on a healthy server is cheap and reliable. Stay too if you've already set up SMTP so notifications arrive, since that's the part that most often goes wrong. Plan the move for when a renewal or a big PHP upgrade is due, so you're not paying twice.</p>

<h2>Our verdict</h2>
<p>MachForm's one-time price is attractive until you count the server work. If you need self-hosting, LimeSurvey and Formbricks are open-source options. If you don't, Haikuform's free plan covers logic, payments and uploads with nothing to maintain, and it's a big step up in how forms look and work on phones.</p>
'''
    faq = [
     ("What is the best alternative to MachForm?", "If you need self-hosting, LimeSurvey or Formbricks. If you don't, Haikuform, which has logic, payments and uploads on its free plan."),
     ("How much does MachForm cost?", f"Self-hosted licences are $99, $199 or $499 once, with renewals of $29, $49 or $120 a year for updates. Cloud is $15 to $249 a month, checked {C}."),
     ("Is MachForm a one-time purchase?", "The self-hosted version is, with a year of updates. After that, renewal keeps updates and support coming."),
     ("Is there a hosted version of MachForm?", "Yes, MachForm Cloud, in a US or EU data centre, from $15 a month for 2,000 entries."),
     ("Can I self-host Haikuform?", "No. Haikuform is a managed service hosted in Sydney."),
     ("Why do MachForm emails go to spam?", "Self-hosted forms send email from your server. Without SMTP and DNS records such as SPF and DKIM, inboxes often treat them as spam."),
     ("Can I keep my MachForm field names?", "Yes. Rebuild forms with the same field names so your spreadsheets and reports keep working."),
    ]
    alt_page("machform-alternatives", "7 best MachForm alternatives in 2026 (self-hosted and hosted) | Haikuform",
      "MachForm alternatives compared on self-hosting, total cost and upkeep: LimeSurvey, Formbricks, Gravity Forms, Jotform, Wufoo, Cognito Forms and Haikuform, checked December 2026.",
      "The best MachForm alternatives in 2026", "A one-time licence is cheap until you count the server work. Here's what to use instead.",
      "If your forms must stay on your own server, the best MachForm alternatives are LimeSurvey and Formbricks, both open source. If you'd rather not run a server, Haikuform's free plan includes logic, payments, uploads and signatures with nothing to maintain. MachForm costs $99 once for one site, then $29 a year for updates.",
      body, faq, items=["Haikuform", "LimeSurvey", "Formbricks", "Gravity Forms", "Jotform", "Wufoo", "Cognito Forms"],
      related=(f"{BASE}/formbricks-alternatives", f"{BASE}/limesurvey-alternatives", "wufoo-alternatives", "best-free-form-builders"),
      lede_scene=figure(split))
