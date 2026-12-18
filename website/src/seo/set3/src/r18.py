from ycommon import *

def build():
    split = scene_split("The same question as a one-at-a-time form, Typeform style, and as a classic page, Google Forms style. Haikuform can show either.")

    bars = scene_bars("Responses a month on a free account", [
        ("Google Forms", 100, "No stated cap", False), ("Haikuform", 100, "5,000 (fair use)", True), ("Typeform", 2, "10", False)],
        "Chart of free monthly responses: Google Forms no stated cap, Haikuform 5,000 fair use, Typeform 10",
        note=f"Checked {C}. Google Forms' bar is drawn full because Google states no monthly cap.")

    head = table(["", "Typeform", "Google Forms"], [
        ("Price", "Free plan; Basic $28 a month billed yearly", "Free with a Google account"),
        ("Free responses", "10 a month", "No stated cap"),
        ("Paid responses", "100 a month on Basic, 1,000 on Plus ($56)", "Not applicable"),
        ("Style", "One question at a time", "All questions on a page, or sections"),
        ("Design control", "Strong: themes, images, video, fonts", "Basic: header image, colours, font set"),
        ("Logic", "Logic jumps, variables and scores", "Go to section based on answer"),
        ("Quizzes", "Scored with variables", "Quiz mode with grading and answer keys"),
        ("File uploads", "Yes", "Yes, but respondents must sign in to Google"),
        ("Payments", "Yes, through Stripe", "No, add-ons only"),
        ("Hidden fields and UTMs", "Yes", "Prefilled links only"),
        ("Where answers go", "Many integrations", "Google Sheets"),
        ("Best for", "Brand-facing forms with low volume", "Free internal and classroom forms"),
    ], hl=-1, caption=f"From each company's pages, checked {C}.")

    phone = scene_phone_custom([
        q(1, "Which plan are you interested in?", opts("Starter", "Team", "Enterprise", pick=1)),
        q(2, "How many people are on your team?", field("14")),
        q(3, "Pick a time for a quick call", opts("Tue 10:00", "Tue 14:30", "Wed 09:00", pick=1)),
        done("Booked for Tuesday at 14:30", "A calendar invite is on its way."),
    ], "A one-question-at-a-time form on a phone that ends with a booking", "Typeform's style with Google Forms' generosity: a Haikuform form with a booking on the free plan.")

    body = f'''
<h2>Typeform vs Google Forms at a glance</h2>
<p>These two tools sit at opposite ends. Typeform is about the experience: one question at a time, polished design and a form people enjoy filling in. Google Forms is about getting answers for free with no fuss: a plain page, unlimited forms and a live link to Google Sheets. Neither is better for everything. The right one depends on who answers your form and how many answers you expect.</p>
{head}
{figure(split)}

<h2>Price: free and simple against polished and capped</h2>
<p>Google Forms costs nothing with a Google account, and Google states no monthly cap on responses. Typeform's free plan allows 10 responses a month, which makes it a trial in practice. Basic, at $28 a month billed yearly, allows 100 responses a month, and Plus, at $56, allows 1,000.</p>
<p>So the price question is really a volume question. A form with 50 responses a month costs $0 on Google Forms and $336 a year on Typeform Basic. A form with 2,000 responses a month needs a higher Typeform plan.</p>
{figure(bars)}

<h2>Design and experience</h2>
<p>This is where Typeform wins clearly. One question fills the screen, with large tap targets, smooth transitions, background images and video. People often describe it as feeling like a conversation. For a brand-facing form, such as a lead form on your website or a customer survey, that polish matters.</p>
<p>Google Forms looks like Google Forms. You can add a header image and choose colours and a font, but every form looks related. For internal surveys, classroom quizzes and sign-up sheets, nobody minds, and the familiar look can even help people trust it.</p>
<p>Our guide to <a href="/guides/conversational-forms">conversational forms</a> explains when one question at a time helps and when it slows people down.</p>

<h2>Logic and calculations</h2>
<p>Typeform's logic jumps send people to different questions based on answers, and variables let you add up scores or prices. Google Forms can send people to a different section based on a multiple-choice or dropdown answer, which covers simple branching but not calculations. If your form needs to work out a quote or score a lead, Typeform does it and Google Forms doesn't.</p>

<h2>Quizzes</h2>
<p>Google Forms has a proper quiz mode: answer keys, points per question, automatic grading and the option to show scores. Teachers love it, and it works with Google Classroom. Typeform can score quizzes with variables and show different endings, which suits marketing quizzes and personality tests better than graded tests.</p>

<h2>File uploads and payments</h2>
<p>Google Forms can collect files, but respondents must sign in to a Google account, and files go to the form owner's Google Drive. That rules it out for many public forms. It has no built-in payments; you'd need an add-on or a separate checkout. Typeform collects files without a Google sign-in and takes payments through Stripe.</p>
<p>See our guides to <a href="/guides/google-forms-file-upload-without-sign-in">file uploads without a Google sign-in</a> and <a href="/guides/google-forms-payments">payments on Google Forms</a>.</p>

<h2>Data and integrations</h2>
<p>Google Forms' best feature is its live link to Google Sheets: every response appears as a row, ready for formulas and charts. Beyond Sheets, you rely on add-ons. Typeform connects to many apps, including CRMs, email tools and Slack, and supports hidden fields so you can pass a customer ID or campaign into each response. Our guide to <a href="/guides/utm-tracking-forms">UTM tracking in forms</a> shows why that matters for marketing.</p>

<h2>Analysing the answers</h2>
<p>Google Forms gives you a summary tab with charts for each question and a live Sheet for anything deeper, such as pivot tables or formulas. For most surveys that is enough, and it costs nothing. Typeform shows completion rates and where people drop off, which helps you find the question that loses people. That view is a big reason marketers pay for it: if 40% of visitors quit at question four, you know what to rewrite. Both let you export responses to CSV, so your data is never locked in. Haikuform shows drop-off for each step of a form, and cross-tabs and significance tests come on Pro{NEW}.</p>

<p>If you are also weighing Tally, see our <a href="/guides/typeform-vs-tally">Typeform vs Tally</a> guide.</p>

<h2>Which should you choose?</h2>
{table(["Your situation", "Choose", "Why"], [
  ("Classroom quizzes and school sign-ups", "Google Forms", "Free, graded quizzes, Google Classroom"),
  ("Internal staff surveys", "Google Forms", "Free and familiar"),
  ("A lead form on your website", "Typeform", "Polished, with hidden fields and integrations"),
  ("A customer survey with your branding", "Typeform", "Design control"),
  ("More than 100 responses a month on a budget", "Google Forms", "No response cap"),
  ("Payments or public file uploads", "Typeform", "Google Forms can't do either without add-ons"),
], hl=-1, caption="Our suggestions.")}

<h2>A third option: Haikuform</h2>
<p>If you want Typeform's experience without its response caps, or Google Forms' price with payments and uploads, Haikuform sits between them. Its free plan includes one-question-at-a-time or classic layouts, all 30 question types, logic, calculations and scoring, payments through Stripe, Razorpay or PayPal with 0% Haikuform fee, file uploads without a Google sign-in and bookings, with fair use of 5,000 responses a month. Starter, at $15 a month billed yearly, removes the badge and adds a custom domain.</p>
{figure(phone)}
{table(["", "Typeform", "Google Forms", "Haikuform"], [
  ("Free responses", "10 a month", "No stated cap", "Fair use 5,000 a month"),
  ("One question at a time", "Yes", "No", "Yes, or a classic page"),
  ("Calculations", "Yes", "No", "Yes"),
  ("Payments", "Stripe", "No", "Stripe, Razorpay, PayPal, 0% fee"),
  ("File uploads without Google sign-in", "Yes", "No", "Yes"),
  ("Graded quizzes", "Scores", "Yes, with answer keys", "Scoring and answer review"),
  ("Cheapest paid plan", "$28 a month yearly", "Free", "$15 a month yearly"),
], hl=-1, caption=f"From each company's pages, checked {C}.")}
<p>We also compare all three, plus Jotform, in <a href="/guides/typeform-vs-jotform-vs-google-forms">Typeform vs Jotform vs Google Forms</a>, and each one against Haikuform in our <a href="/compare/typeform">Typeform</a> and <a href="/compare/google-forms">Google Forms</a> comparisons.</p>

<h2>What each costs as you grow</h2>
<p>The yearly cost depends on how many responses you collect. Here is what a single form owner would pay on each tool's cheapest plan that covers the volume, from public price pages. Typeform plans above Plus are priced on its site and change often, so check before you buy.</p>
{table(["Responses a month", "Typeform", "Google Forms", "Haikuform"], [
  ("10", "$0 (free plan)", "$0", "$0"),
  ("100", "$336 a year (Basic, yearly)", "$0", "$0"),
  ("1,000", "$672 a year (Plus, yearly)", "$0", "$0"),
  ("5,000", "Higher plan; check Typeform's site", "$0", "$0 (fair use)"),
  ("10,000", "Higher plan; check Typeform's site", "$0", "$180 a year (Starter, yearly)"),
], hl=-1, caption=f"List prices billed yearly, checked {C}. Taxes extra. Google Forms needs a Google account; Workspace accounts are paid separately.")}
<p>Google Forms wins on cost at every volume. The trade is what you give up: design control, payments, public file uploads and campaign tracking. Typeform's cost climbs quickly, which is why many teams use it only for one or two high-value forms.</p>

<h2>Working as a team</h2>
<p>Google Forms lets you add collaborators who can edit the form and see responses, and anyone with access to the linked Sheet can work with the answers. It suits schools and companies already on Google Workspace, where people sign in with the same account. Typeform adds seats by plan: Basic is for one person, and more seats and shared workspaces come on higher plans. If several people build forms, count seats as well as responses when you compare prices.</p>

<h2>Phones and accessibility</h2>
<p>Most people now answer forms on a phone. Typeform's one-question-at-a-time layout was built for small screens: big buttons, one decision at a time and a keyboard that opens for the right kind of answer. Google Forms works on phones too, but long forms mean a lot of scrolling, and grids are hard to tap. For accessibility, both support keyboard use and screen readers to a degree; test your own form with a screen reader before you send it to the public, because custom images and layouts can create gaps in either tool.</p>

<h2>Mistakes to avoid</h2>
{ul(["<b>Picking Typeform for a high-volume internal survey.</b> You'll pay for polish nobody needs.",
     "<b>Using Google Forms for public file uploads.</b> Many people won't sign in to Google to send a file, and you lose them.",
     "<b>Forgetting the response cap.</b> On Typeform's free plan, answers past 10 a month are not available to you until you upgrade.",
     "<b>Asking too much on one page.</b> Whichever tool you use, split long forms into short steps.",
     "<b>Not tracking where answers came from.</b> Add hidden fields or prefilled links so you know which campaign brought each response."])}

<h2>Switching between them</h2>
{ol(["<b>Export your responses</b> to CSV or keep the Google Sheet.",
     "<b>Rebuild the form</b> rather than copying it; one-question-at-a-time forms read better with shorter wording.",
     "<b>Recreate logic</b> and test every path.",
     "<b>Reconnect where answers go</b> and send a test response.",
     "<b>Swap the links</b> on your site, emails and QR codes."])}

{privacy("Google Forms data sits in your Google account; Typeform and Haikuform store it on their own servers.")}

<h2>Our verdict</h2>
<p>Choose Google Forms for free internal surveys, classroom quizzes and anything where cost matters more than looks. Choose Typeform for brand-facing forms with modest volume where the experience matters. If you want the experience and a generous free plan, with payments and uploads included, try Haikuform.</p>
'''
    faq = [
     ("Is Typeform better than Google Forms?", "For design and brand-facing forms, yes. For free, high-volume internal forms and graded quizzes, Google Forms is better."),
     ("Is Typeform free?", f"Typeform has a free plan with 10 responses a month (checked {C}). Basic is $28 a month billed yearly for 100 responses a month."),
     ("Is Google Forms really free?", "Yes, with a Google account, and Google states no monthly response cap."),
     ("Can Google Forms show one question at a time?", "Not exactly. You can put each question in its own section, but it still looks like a page with a Next button."),
     ("Can Google Forms take payments?", "Not natively. You need an add-on or a separate checkout. Typeform and Haikuform take payments on the form."),
     ("Which is better for quizzes, Typeform or Google Forms?", "Google Forms for graded tests with answer keys. Typeform for marketing and personality quizzes."),
     ("Is there a free tool with Typeform's style?", "Yes. Haikuform shows one question at a time on its free plan, with fair use of 5,000 responses a month."),
    ]
    ypage(f"{BASE}/typeform-vs-google-forms", G, "Typeform vs Google Forms (2026): Price, Design, Features | Haikuform",
      "Typeform vs Google Forms compared on price, design, logic, quizzes, file uploads, payments and integrations, checked December 2026.",
      "Typeform vs Google Forms: which should you use?", "Polished and capped against free and simple. Here's how Typeform and Google Forms compare, and when a third option makes sense.",
      "Choose Google Forms for free internal surveys, classroom quizzes and high-volume forms: it's free with no stated response cap. Choose Typeform for brand-facing forms where design matters and volume is low: its free plan allows 10 responses a month and Basic is $28 a month billed yearly for 100. Haikuform offers Typeform's style with fair use of 5,000 free responses a month.",
      body, faq, "Comparison", related=("typeform-vs-jotform-vs-google-forms", "typeform-alternatives", "google-forms-alternatives", ("/compare/typeform", "Haikuform vs Typeform", "Design and price side by side.")),
      lede_scene=figure(split), items=["Typeform", "Google Forms", "Haikuform"])
