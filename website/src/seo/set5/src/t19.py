from vcommon import *

def build():
    tiers = scene_bars("Responses a month on each plan at about $35 to $40", [
        ("Typeform Basic", 100, "100 for $28 yearly", False), ("Jotform Silver", 2500, "2,500 for $39 yearly", False),
        ("Haikuform Starter", 5000, "5,000 fair use for $15 yearly", True)],
        "Bar chart of monthly responses at similar plan prices: Typeform Basic 100 responses for $28 a month billed yearly, Jotform Silver 2,500 for $39 billed yearly, Haikuform Starter 5,000 under fair use for $15 billed yearly",
        note=f"From each pricing page, checked {C}. Typeform's prices also showed a second set on the page; recheck before relying on them.")

    cards = scene_phone_custom([
        q(1, "First, what's your name?", field("Jordan")),
        q(2, "Thanks, Jordan. Which role are you applying for?", opts("Designer", "Engineer", "Support", pick=0)),
        q(3, "Share your portfolio link", field("jordan.design")),
        done("Application received", "We'll be in touch within a week."),
    ], "A job application shown one question at a time, using the applicant's name",
       cap="One question at a time with the person's name carried through. Typeform is built around this; Jotform offers it as Cards; Haikuform supports it too.")

    side = table(["", "Typeform", "Jotform"], [
        ("Style", "One question at a time, polished transitions", "Classic forms, plus one-at-a-time Cards"),
        ("Free plan", "10 responses a month, no uploads", "5 forms, 100 submissions a month"),
        ("Cheapest paid", "Basic: $28 a month yearly, 100 responses, 1 seat", "Bronze: $34 a month yearly, 1,000 submissions, 25 forms"),
        ("Remove branding", "Plus, $56 a month yearly", "Bronze and up"),
        ("Drop-off reports", "Business, $91 a month yearly", "Form analytics; check your plan"),
        ("Logic", "Logic jumps, variables, scores", "Conditions on fields, pages and calculations"),
        ("Payments", "Stripe", "Many gateways"),
        ("Templates", "Hundreds, design-led", "Very large library"),
        ("Approvals, PDFs, signatures", "Limited", "Built in"),
        ("HIPAA", "Enterprise only", "Gold, $99 a month yearly"),
    ], caption=f"From Typeform's and Jotform's pricing pages, checked {C}. Where a page didn't say clearly, we describe what we could confirm.")

    body = f'''
<h2>In one minute</h2>
<p>Typeform makes forms people enjoy filling in. Each question gets the whole screen, the design is polished and completion rates on phones tend to be good. It prices by responses, and the allowances are small: 100 a month on Basic, 1,000 on Plus. Jotform makes forms that do a lot: payments through many gateways, PDFs, approvals, e-signatures and a huge template library. It prices by forms and submissions, with more room for the money. Choose Typeform when the experience is the point; choose Jotform when the work after the form is the point.</p>

<h2>Feature by feature</h2>
{side}

<h2>Price and what it buys</h2>
<p>At similar monthly prices the two buy very different volumes. Typeform Basic at $28 a month billed yearly gives 100 responses and one seat. Jotform Silver at $39 billed yearly gives 2,500 submissions and 50 forms.</p>
{figure(tiers)}
<p>Typeform's plans step up quickly once a form works: Plus at $56 billed yearly for 1,000 responses and branding off, Business at $91 for 10,000 with drop-off reports. Jotform's steps are Bronze $34, Silver $39 and Gold $99, all billed yearly.</p>

<h2>The experience for respondents</h2>
<p>Typeform's strength is how it feels: one question, a smooth move to the next, the person's earlier answers woven into later questions. For a brand survey, a lead quiz or a job application meant to impress, that matters. Jotform's classic layout shows several fields at once, which is faster for long practical forms like registrations and orders. Jotform Cards gives a one-at-a-time view too, though with less design polish than Typeform.</p>

<h2>Design and branding</h2>
<p>Typeform's themes, fonts, background images and video make it easy to produce a form that looks expensive, and its layouts adapt well to phones. Branding comes off on Plus. Jotform gives detailed control over colours, fonts, layout and custom CSS, and removes its branding from Bronze. The difference is the starting point: Typeform looks good by default and takes effort to make plain, Jotform looks plain by default and takes effort to make beautiful. If nobody on the team enjoys design work, that default matters more than the feature list.</p>
<p>Both let you embed forms on your site, as a full page, inline or as a popup. Check how the embed behaves on mobile and how it affects page speed, especially for one-question-at-a-time forms, which load more script.</p>

<h2>Building and logic</h2>
<p>Typeform's builder is clean and quick to learn. Logic jumps send people to different questions based on answers, and variables and scores handle quizzes and simple totals. Jotform has more field types and widgets and lets you show, hide or skip fields and pages on almost any condition, with calculations built in. Complex forms are easier in Jotform; beautiful simple forms are easier in Typeform.</p>

<h2>After someone submits</h2>
<p>This is where Jotform pulls ahead. It can generate a PDF of each submission, route it through an approval flow, collect an e-signature and take a payment from many gateways, all without another tool. Typeform focuses on collecting answers well and passes them on through integrations with tools like HubSpot, Salesforce and Slack. If your process after the form has several steps, Jotform does more of it in one place.</p>

<h2>Analytics</h2>
<p>Typeform's drop-off reports, on Business, show where people leave, question by question, which helps you shorten and reorder forms. Jotform's form analytics show views, starts and submissions; check which plan includes the detail you need. If you optimise forms for completion, check which report you'd get on the plan you'll buy.</p>
<p>Whichever tool you pick, the numbers that matter are the same three: how many people saw the form, how many answered the first question, and how many finished. The gap between the first two tells you whether the opening screen works; the gap between the last two points at the question that loses people. A report that only counts submissions can't show either gap, so on a cheaper plan you may end up adding your own tracking through the page that hosts the form.</p>

<h2>Cost at three volumes</h2>
{table(["Monthly volume", "Typeform plan", "Jotform plan"], [
  ("80 responses, 2 forms", "Basic, $28 yearly (or Free if under 10)", "Starter, free"),
  ("800 responses, 10 forms", "Plus, $56 yearly", "Bronze, $34 yearly"),
  ("5,000 responses, 40 forms", "Business, $91 yearly", "Gold, $99 yearly (Silver stops at 2,500)"),
], caption=f"Cheapest plan that fits each volume, from each pricing page, checked {C}. Seats, branding and features can push you a tier higher.")}
<p>At low volume Jotform's free plan wins outright. In the middle, Jotform is cheaper and removes branding sooner. At high volume the two are close in price, and the choice comes back to experience against features.</p>

<h2>Common jobs, and the better fit</h2>
{table(["Job", "Better fit", "Why"], [
  ("Customer satisfaction survey", "Typeform", "Higher-feeling experience, drop-off reports on Business"),
  ("Event registration with tickets", "Jotform", "Payments, many gateways, confirmation PDFs"),
  ("Lead quiz for a marketing campaign", "Typeform", "Scores and polished one-at-a-time flow"),
  ("Purchase request with manager approval", "Jotform", "Approval flows built in"),
  ("Patient intake for a US clinic", "Jotform", "HIPAA on Gold"),
  ("Job application", "Either", "Typeform for employer brand, Jotform for uploads and volume"),
], caption="Our view from building each kind of form in both tools.")}

<h2>Integrations</h2>
<p>Both connect to the tools most teams use: Google Sheets, Slack, HubSpot, Salesforce, Mailchimp and Zapier, among others. Typeform's integrations focus on marketing and CRM; Jotform adds storage services, payment gateways and document tools. Check the specific integration and the plan it needs, since some are limited to higher tiers.</p>
<p>A quick way to compare is to write down the two or three places every response must reach, then look each one up in both tools' integration lists. A native connection usually maps fields for you and retries if the other app is down. Where there's no native link, both tools can send each response to a webhook, which a developer or an automation tool can pick up. Send one real test response end to end before you launch, because a field that maps wrongly fails quietly.</p>

<h2>Health and sensitive data</h2>
<p>For health information in the US, you need HIPAA features and a business associate agreement. Jotform offers HIPAA on Gold at $99 a month billed yearly. Typeform offers it only on Enterprise. That alone decides the comparison for many clinics and health startups.</p>
<p>A HIPAA plan is only the start. The agreement has to be signed before the first real patient answers, the form should ask only for what the visit needs, and notification emails shouldn't carry the answers themselves. Outside the US, the question is usually where the data is stored and who can read it, so check each tool's data location and access settings against your own rules rather than relying on the HIPAA label.</p>

<h2>Teams</h2>
<p>Typeform's seats are tight on lower plans: 1 on Basic, 3 on Plus, 5 on Business. Jotform's team features grow with its plans. If several people build and read forms, count seats before comparing prices.</p>

<h2>Which to choose</h2>
{ul(["<b>Typeform</b> for brand-facing surveys, quizzes and applications where the experience drives completion, and volume is in the hundreds a month.",
     "<b>Jotform</b> for practical forms with payments, PDFs, approvals or signatures, for higher volumes, and for HIPAA at a mid-range price.",
     "<b>Look further</b> if you want Typeform's style at Jotform's volume."])}

<h2>A third option: Haikuform</h2>
<p>Haikuform shows forms one question at a time like Typeform, and includes logic, calculations, payments with no platform fee, signatures and bookings on its free plan, with fair use of 5,000 responses a month. Starter at $15 a month billed yearly removes the badge and adds 3 seats. It has fewer templates than Jotform, approval steps and document templates are new, and it doesn't offer HIPAA. Haikuform is our product.</p>
{hl(table(["", "Typeform", "Jotform", "Haikuform"], [
  ("Free responses", "10 a month", "100 a month", "5,000 a month, fair use"),
  ("Badge off from", "$56 a month yearly", "$34 a month yearly", "$15 a month yearly"),
  ("One question at a time", "Yes", "Cards", "Yes"),
  ("Payment platform fee", "Check its page", "Check its page", "0%"),
  ("HIPAA", "Enterprise", "Gold", "No"),
], hl=-1, caption=f"From each company's pages, checked {C}."))}

<h2>Moving between them</h2>
<p>There's no direct import between Typeform and Jotform that keeps logic intact, so plan to rebuild. Haikuform can import from Typeform (new). Export responses first, rebuild questions and logic, test every branch on a phone, then update links and embeds.</p>
'''
    faq = [
     ("Is Typeform better than Jotform?", "For design and the respondent's experience, yes. For payments, PDFs, approvals, templates and volume for the price, Jotform is stronger."),
     ("Which is cheaper, Typeform or Jotform?", f"Jotform gives more volume for the money: Bronze is $34 a month billed yearly for 1,000 submissions, while Typeform Basic is $28 for 100 responses. Checked {C}."),
     ("Does Jotform do one question at a time?", "Yes, with Jotform Cards."),
     ("Which has HIPAA?", "Jotform on Gold at $99 a month billed yearly. Typeform only on Enterprise."),
     ("Can Typeform take payments?", "Yes, through Stripe. Jotform supports many more payment gateways."),
     ("How many responses does Typeform's free plan allow?", "10 a month, without file uploads."),
     ("Is there a tool with Typeform's style and Jotform's volume?", "Haikuform shows one question at a time and has fair use of 5,000 responses a month on its free plan, with payments and logic included."),
    ]
    ypage(f"{BASE}/typeform-vs-jotform", G, "Typeform vs Jotform (2026): Design, Price per Response and Features | Haikuform",
      "Typeform vs Jotform compared on respondent experience, price per response, logic, payments, PDFs and approvals, analytics, HIPAA and teams, with which to choose, checked December 2026.",
      "Typeform vs Jotform: which form builder should you use?", "The nicest forms to fill in against the forms that do the most. Here's how to decide.",
      "Choose Typeform when the respondent's experience matters most and volume is modest: one question at a time, polished design, but 100 responses a month on Basic at $28 billed yearly. Choose Jotform for practical forms with payments, PDFs, approvals and signatures and more volume for the money: Bronze is $34 billed yearly for 1,000 submissions. Jotform also offers HIPAA on Gold.",
      body, faq, "Comparison", related=("typeform-vs-jotform-vs-google-forms", f"{BASE}/jotform-vs-google-forms", f"{BASE}/typeform-vs-tally", "typeform-alternatives"),
      lede_scene=figure(cards), items=["Typeform", "Jotform", "Haikuform"])
