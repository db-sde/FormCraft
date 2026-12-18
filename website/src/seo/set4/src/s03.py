from zcommon import *

def build():
    fp = table(["Formidable licence", "Regular price a year", "Sites", "Adds"], [
        ("Lite (free)", "$0", "Any", "Unlimited forms, payment forms with a 3% fee, survey-style radio and checkbox questions"),
        ("Basic", "$79", "1", "Conditional logic, calculations, file uploads, multi-page forms, repeaters"),
        ("Plus", "$199", "3", "Formidable Views (grids, tables, calendars), graphs, landing pages"),
        ("Business", "$399", "7", "Quizzes, surveys and polls, signatures, PDFs, form abandonment, Zapier, no payment fee"),
        ("Elite", "$599", "Unlimited", "Salesforce, HubSpot, WooCommerce, white label"),
    ], hl=-1, caption=f"From Formidable Forms' pricing page and wordpress.org listing, checked {C}. The first year was shown at half price; renewals are at the regular price.")

    calc = scene_phone_custom([
        q(1, "How many rooms need painting?", opts("1 to 2", "3 to 4", "5+", pick=1)),
        q(2, "Ceiling height?", opts("Standard", "High (over 3 m)", pick=0)),
        q(3, "Your estimate", '<div class="field" style="font-size:28px;font-weight:700">$1,240 to $1,520</div>'),
        done("Want an exact quote?", "Leave your number and we'll call within a day."),
    ], "A painting cost calculator on a phone that works out an estimate from the answers, then asks for contact details",
       cap="A price calculator. In Formidable, calculations start at the Basic licence; in Haikuform they're on the free plan.")

    cmp = hl(table(["Tool", "Type", "Calculations free?", "Paid from", "Best for"], [
        ("<b>Haikuform</b>", "Hosted, with a WordPress plugin" + NEW, "Yes", "$15 a month yearly", "Calculators and quote forms that capture leads"),
        ("Cognito Forms", "Hosted", "Yes", "$19 a month yearly", "Complex calculations and repeating sections"),
        ("Forminator", "Plugin", "Yes", "Pro via WPMU DEV", "Free calculations in WordPress"),
        ("Fluent Forms", "Plugin", "Pro", "$79 a year regular", "Value inside WordPress"),
        ("Gravity Forms", "Plugin", "No free version", "$59 a year", "Developers"),
        ("WPForms", "Plugin", "Paid", "$99 a year list", "Beginners"),
        ("Outgrow", "Hosted", "No, forms only free", "$14 a month yearly", "Interactive calculators"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    bars = scene_bars("Three-year cost, one site, with quizzes and signatures", [
        ("Haikuform Free", 0, "$0", True), ("Haikuform Starter", 540, "$540", False), ("Formidable Business", 997.5, "$998", False)],
        "Bar chart of three-year cost for one site with quizzes and signatures: Haikuform Free $0, Haikuform Starter $540, Formidable Business about $998",
        note=f"Formidable Business: $199.50 first year, then $399 a year regular. Haikuform Starter: $15 a month billed yearly. Checked {C}.")

    tools = "".join([
     hk(1, "Best hosted alternative to Formidable Forms", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Calculations", "Free"), ("Hosting", "Haikuform")],
      ["Calculations, scoring, logic, uploads and payments on the free plan", "Quizzes, surveys, NPS and signatures included", "No payment fee from Haikuform", "Nothing to update on your site"],
      ["No equivalent to Formidable Views for listing entries on your site", "Can't create WordPress posts or users", "Entries live in Haikuform, not WordPress"],
      "you use Formidable for calculators, quotes and surveys rather than directories.", HK_ABOUT),
     card(2, "Cognito Forms"), card(3, "Forminator"), card(4, "Fluent Forms"), card(5, "Gravity Forms"), card(6, "WPForms"), card(7, "Outgrow"),
    ])

    body = f'''
<h2>Why people look for a Formidable Forms alternative</h2>
<p>Formidable Forms is the WordPress plugin people pick when a form has to do maths, or when entries need to appear on the site as listings, tables or calendars. It has more than 300,000 active installs and a 4.8-star rating on wordpress.org. The reasons people compare it with other tools are fairly consistent:</p>
{ul(["<b>The free plugin is thin.</b> Conditional logic and calculations, the features Formidable is known for, start at the Basic licence.",
     "<b>Popular features sit on higher licences.</b> Views need Plus at $199; quizzes, surveys, polls and signatures need Business at $399.",
     "<b>The first year is cheaper than the rest.</b> The pricing page shows half off the first year, and renewals are at the full price.",
     "<b>Payments on Lite carry a 3% fee.</b> Business removes it.",
     "<b>There's a lot to learn.</b> Reviewers often say the builder takes time to master compared with simpler plugins.",
     "<b>It's WordPress only.</b> Forms can't easily be shared by link, QR code or email, or used on a non-WordPress site."])}
{figure(bars)}

<h2>Formidable Forms pricing, explained</h2>
{fp}
<p>Formidable's licences are built around what you want to do. A simple calculator needs Basic. A site that lists entries, such as a directory or a job board, needs Plus for Views. A quiz, survey or form with a signature needs Business. Most people we talk to use one of those three jobs, so it's worth checking which licence your live forms really need before comparing.</p>

<h2>Calculators: where Formidable is strongest</h2>
<p>Formidable's calculated fields can add, multiply and use conditions, which makes it a favourite for mortgage, pricing and quote calculators. Haikuform has calculations and scoring on the free plan, so a quote calculator, a loan estimate or a quiz score needs no licence. The difference is what happens to the entries: Formidable can show them on your site with Views, while Haikuform keeps them in its results table, with filters, saved views, status, assignee and comments for your team.</p>
{figure(calc)}

<h2>Formidable Forms alternatives compared</h2>
{cmp}

{how_chosen("Formidable Forms", ["<b>Calculations and logic:</b> free or paid, and how complex.",
     "<b>Showing entries on a site</b>, which only some tools can do.",
     "<b>Quizzes, surveys and signatures</b> and which plan includes them.",
     "<b>Price over three years</b>, at regular renewal prices.",
     "<b>Learning curve</b> for a non-technical person."])}

<h2>The best Formidable Forms alternatives in detail</h2>
{tools}

<h2>Feature check against Formidable Business</h2>
{table(["Formidable feature", "Licence", "Haikuform", "Haikuform plan"], [
  ("Conditional logic", "Basic", "Show, skip and jump on any answer", "Free"),
  ("Calculated fields", "Basic", "Calculations and scoring", "Free"),
  ("File uploads and repeaters", "Basic", "File uploads; repeating groups", "Free"),
  ("Quizzes, surveys and polls", "Business", "Quiz scoring, NPS, matrix, ranking, rating", "Free"),
  ("Digital signatures", "Business", "Signature question", "Free"),
  ("Form abandonment", "Business", "Unfinished responses", "Starter"),
  ("No fee on payments", "Business", "0% Haikuform fee on Stripe, Razorpay and PayPal", "Free"),
  ("Salesforce and HubSpot", "Elite", "HubSpot from Starter, Salesforce from Pro", "Starter, Pro"),
  ("Views (listings on your site)", "Plus", "Not available", ""),
  ("Forms to PDF", "Business", "Not available", ""),
], hl=-1, caption=f"From Formidable Forms' pricing page and Haikuform's features page, checked {C}.")}
<p>If your site depends on Views or on PDFs made from entries, stay with Formidable or look at Cognito Forms. For everything else in the table, Haikuform's free plan covers what Formidable charges for.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("Quote and price calculators that capture leads", "Haikuform", "Free calculations, lead scores on Pro"),
  ("Long forms with heavy maths and repeating sections", "Cognito Forms", "Strong calculation engine"),
  ("Free calculations inside WordPress", "Forminator", "Calculations in the free plugin"),
  ("Directories and job boards in WordPress", "Formidable Forms", "Views"),
  ("Interactive calculators for marketing", "Outgrow", "Calculator templates"),
  ("Developer-built WordPress apps", "Gravity Forms", "Hooks and add-ons"),
], hl=-1, caption="Our suggestions by job.")}

{team_advice([
  ("Marketing teams", "Calculators work best when they lead into a booking or a call. Haikuform can show the estimate, ask for contact details and offer a booking slot in the same form."),
  ("Agencies", "Formidable Elite at $599 covers unlimited sites. Haikuform's Agency plan gives each client their own branded workspace and login" + NEW + ", with no plugin to update on each site."),
  ("Site owners with directories", "Stay with Formidable, or keep it only for the directory and move simple forms elsewhere."),
])}

{privacy("Entries kept in WordPress are in your database and backups, so plan how long you keep them.")}

{mistakes("Formidable Forms", ["<b>Breaking pages that use Views.</b> Check which pages display entries before you remove anything.",
     "<b>Rounding differences.</b> Test your calculator with the same inputs in both tools and compare the results."])}

{migrate("Formidable Forms", "Use Formidable's CSV export for each form's entries.",
   ["<b>Recreate calculations</b> and test them with five or six known inputs.",
    "<b>Embed with the Haikuform WordPress plugin" + NEW + "</b> or a code where the old form sat."])}

<h2>When to stay with Formidable Forms</h2>
<p>Stay if you depend on Views to display entries, generate PDFs from entries, or have built an app on Formidable's data. It's one of the most capable plugins in WordPress for that work.</p>

<h2>Our verdict</h2>
<p>Formidable Forms is powerful, but logic and calculations need a licence and the most-used extras need Business. If you use it for calculators, quotes, quizzes and surveys, Haikuform gives you those on the free plan with no upkeep. For heavy calculations with repeating sections, Cognito Forms is strong. Stay with Formidable if your site displays entries with Views.</p>
'''
    faq = [
     ("What is the best alternative to Formidable Forms?", "For calculators, quotes, quizzes and surveys, Haikuform: calculations and logic are free with no plugin to maintain. For heavy calculations, Cognito Forms. To stay in WordPress, Forminator or Fluent Forms."),
     ("Is Formidable Forms free?", f"There's a free Lite plugin with payment forms (3% fee). Conditional logic and calculations need a paid licence from $79 a year (checked {C})."),
     ("How much does Formidable Forms cost?", "At regular prices, Basic is $79 a year, Plus $199, Business $399 and Elite $599. The first year was shown at half price."),
     ("Which Formidable licence has quizzes and surveys?", "Business, at $399 a year at the regular price. Haikuform includes quiz scoring and survey question types on its free plan."),
     ("Can Haikuform show entries on my website like Formidable Views?", "No. Haikuform keeps entries in its results table and sends them to tools like Google Sheets, Airtable or Notion. For on-site listings, keep Formidable."),
     ("Does Haikuform support calculations?", "Yes, calculations and scoring are on the free plan, so you can build quote calculators and scored quizzes."),
     ("Is there a Formidable Forms alternative without a payment fee?", "Yes. Haikuform charges no platform fee on Stripe, Razorpay or PayPal payments on any plan."),
    ]
    alt_page("formidable-forms-alternatives", "7 best Formidable Forms alternatives in 2026 (calculators and more) | Haikuform",
      "Formidable Forms alternatives compared on calculations, quizzes, Views and price, with WordPress plugins and hosted builders, checked December 2026.",
      "The best Formidable Forms alternatives in 2026", "Formidable is great for calculators and listings, but logic, calculations and quizzes all need licences. These tools include more for less.",
      "The best alternative to Formidable Forms for calculators, quotes, quizzes and surveys is Haikuform: calculations, logic, scoring, signatures and payments are on the free plan, with nothing to maintain. Cognito Forms suits heavy calculations with repeating sections, and Forminator has free calculations inside WordPress. Stay with Formidable if your site lists entries with Views.",
      body, faq, items=["Haikuform", "Cognito Forms", "Forminator", "Fluent Forms", "Gravity Forms", "WPForms", "Outgrow"],
      related=("wordpress-form-builders", "cognito-forms-alternatives", f"{BASE}/fluent-forms-alternatives", "quote-request-form"),
      lede_scene=figure(calc))
