from common import *

ZUKO = src("Zuko's form benchmarking data", "https://www.zuko.io/blog/25-conversion-rate-statistics-you-need")
ZUKO2 = src("Zuko's benchmarking FAQ", "https://www.zuko.io/blog/zuko-benchmarking-data-how-does-your-form-compare")

def build():
    types = scene_bars("Share of form views that end in a completed form", [
        ("Registration", 46.6, "46.6%", False), ("Purchase", 40.0, "40.0%", False), ("Application", 37.7, "37.7%", False),
        ("All forms", 34.6, "34.6%", True), ("Comparison", 28.6, "28.6%", False), ("Enquiry", 18.0, "18.0%", False), ("Contact", 14.5, "14.5%", False)],
        "Bar chart of view-to-completion rates by form type from Zuko: registration 46.6%, purchase 40.0%, application 37.7%, all forms 34.6%, comparison 28.6%, enquiry 18.0%, contact 14.5%",
        note="Source: Zuko, 739 forms, January 2022 to April 2025.")
    funnel = scene_funnel([("100 people see the form", "100", 100), ("About 67 start it", "≈67", 67), ("About 35 finish it", "≈35", 35)],
        "A funnel: of 100 people who see a form, about 67 start it and about 35 finish it",
        note="Derived from Zuko's averages: 34.6% view to completion and 51.7% start to completion. Rounded.",
        cap="The two numbers that matter: how many people start your form, and how many of those finish.")
    dev = scene_bars("Form conversion rate by device", [
        ("Desktop", 54.48, "54.5%", False), ("Tablet", 49.31, "49.3%", False), ("Mobile", 47.53, "47.5%", True)],
        "Bar chart of Zuko's form conversion rate by device: desktop 54.5%, tablet 49.3%, mobile 47.5%",
        note="Source: Zuko. Zuko labels these only as conversion rate.")
    fields = scene_bars("Share of people who leave a form at each field", [
        ("Password", 10.50, "10.5%", True), ("Email", 6.41, "6.4%", False), ("Phone", 6.28, "6.3%", False),
        ("Name", 5.27, "5.3%", False), ("Postcode", 4.82, "4.8%", False), ("Address", 4.32, "4.3%", False)],
        "Bar chart of average abandonment by field from Zuko: password 10.5%, email 6.4%, phone 6.3%, name 5.3%, postcode 4.8%, address 4.3%",
        note="Source: Zuko field research, 1,362 forms, May 2023 to April 2024.")

    body = f'''
<h2>The short answer</h2>
<p>Across 739 forms that Zuko tracked between January 2022 and April 2025, the average form turned <b>34.6% of views</b> into completed forms, and <b>51.7% of people who started</b> a form finished it. So roughly one in three people who see a form submit it, and about half of the people who start one finish. Those are averages across many industries; the right benchmark for you depends on what kind of form it is.</p>

<h2>What “form conversion rate” means</h2>
<p>People use the phrase for different things, which is why figures quoted online vary so much. There are three common measures:</p>
{table(["Measure", "What it counts", "Typical use"], [
  ("View to completion", "Completed forms divided by people who saw the form", "How well the page and form work together"),
  ("Start to completion", "Completed forms divided by people who began filling it in", "How well the form itself works"),
  ("Visit to conversion", "Completed forms divided by everyone who visited the website or page", "Marketing reports; much lower numbers"),
], hl=-1, caption="Three ways to measure form conversion. Always say which one you mean.")}
<p>The third measure explains why you'll see figures like 5% quoted. WPForms, for example, cites research from Ruler Analytics putting average website conversion at 5.13%. That counts every visitor, most of whom never look at the form, so it isn't comparable with Zuko's form-level figures. When you compare yourself with a benchmark, make sure you're measuring the same thing.</p>

<p>The people who start a form but do not finish it are the subject of our glossary entry on <a href="/glossary/form-abandonment">form abandonment</a>, which covers how to measure it and the usual causes.</p>

<h2>Benchmarks by type of form</h2>
<p>Form type makes the biggest difference. People who arrive at a registration or checkout form usually intend to finish; people who open a contact form are often just looking.</p>
{figure(types)}
{table(["Form type", "View to completion", "Start to completion"], [
  ("Registration", "46.6%", "60.7%"),
  ("Purchase", "40.0%", "54.4%"),
  ("Application", "37.7%", "51.6%"),
  ("All forms (average)", "34.6%", "51.7%"),
  ("Comparison", "28.6%", "46.4%"),
  ("Enquiry forms of all types", "18.0%", "42.7%"),
  ("Contact", "14.5%", "47.4%"),
], hl=-1, caption=f"From {ZUKO} and {ZUKO2}, read on 12 December 2026. Data from January 2022 to April 2025.")}
<p>Two things stand out. Contact forms convert only 14.5% of views, yet nearly half the people who start one finish. The problem with contact forms is getting people to start, not the form itself. Registration forms do best on both measures, because the visitor has already decided to sign up.</p>

<h2>Benchmarks by industry</h2>
{table(["Industry", "View to completion", "Start to completion"], [
  ("Insurance", "41.3%", "55.8%"),
  ("Ecommerce", "35.8%", "51.0%"),
  ("Financial services", "35.7%", "58.4%"),
  ("Charity", "29.7%", "56.9%"),
  ("Media", "16.1%", "36.3%"),
], hl=-1, caption=f"From {ZUKO}, read on 12 December 2026.")}
<p>Financial services forms are often long, yet 58.4% of starters finish them. Motivated people will complete long forms. Media forms, often newsletter or account sign-ups that people weren't looking for, have the lowest rates.</p>

<h2>Benchmarks by device</h2>
{figure(dev)}
<p>Zuko's data shows desktop forms converting at 54.5%, tablets at 49.3% and phones at 47.5%, a gap of about 7 points. Zuko notes that audience, traffic source and form type may explain part of the gap. Even so, most forms are now opened on phones, so a 7-point gap on mobile is often the largest single loss on a form.</p>
<p>Interestingly, Zuko's separate Shopify checkout research found mobile starters slightly more likely to finish than desktop starters (56.5% against 53.5%). A form built for phones from the start can close the gap.</p>

<h2>Which fields lose people</h2>
<p>Zuko's field research across 1,362 forms shows where people give up:</p>
{figure(fields)}
{ul(["<b>Password fields</b> lose the most people, at 10.5%, and people return to them most often to fix mistakes.",
     "<b>Email and phone</b> lose about 6% each. People worry about spam and sales calls.",
     "<b>Address</b> takes the longest to fill in, 7.4 seconds on average, but loses the fewest people.",
     "<b>Autofill helps.</b> Forms where browser autofill was used completed at 62.2%, against 30.2% without. Zuko cautions that this is a link, not proof that autofill causes it."])}

<h2>Checkout form benchmarks</h2>
<p>Zuko also studied Shopify checkouts between July 2025 and March 2026. Overall, 38.5% of checkout views and 56.1% of people who started checkout completed it. Two findings are useful for any form that takes payment:</p>
{ul(["<b>Discount codes are a risk.</b> When a discount code worked, 94% of people completed checkout. When no code was tried, 64% did. When a code failed, only 35% did. A failed code costs more sales than having no code box at all.",
     "<b>People who leave do so quickly.</b> Successful checkouts took 239 seconds on average; abandoned ones ended after 159 seconds."])}
<p>If your form takes a payment, deposit or order, keep the payment step short, show the total early, and test any discount code box carefully.</p>

<h2>Lead generation and quote forms</h2>
<p>Zuko's figure for enquiry forms of all types is 18.0% of views and 42.7% of starters. That's the closest published benchmark for lead generation and quote forms. It's low compared with registration because visitors are often still comparing options. The biggest gains usually come from:</p>
{ul(["putting the form on pages where people are already deciding, such as pricing and service pages,",
     "asking a qualifying choice first, which feels lighter than a blank name field,",
     "showing a price range or estimate as part of the form,",
     "and asking for contact details last, once people have invested a few answers."])}
<p>Our <a href="/guides/lead-generation-form-examples">lead generation form examples</a> and <a href="/guides/quote-request-form">quote request form guide</a> show these ideas in real form layouts.</p>

<h2>A worked example</h2>
<p>Say your quote form gets 2,000 views a month, 700 people start it and 300 finish. Your rates are:</p>
{table(["Measure", "Calculation", "Your rate", "Enquiry benchmark"], [
  ("View to start", "700 ÷ 2,000", "35%", "Not published"),
  ("Start to completion", "300 ÷ 700", "43%", "42.7%"),
  ("View to completion", "300 ÷ 2,000", "15%", "18.0%"),
], hl=-1, caption="A made-up example to show the calculation.")}
<p>Here the form itself is in line with the benchmark once people start. The gap is in getting people to start: the page, the offer or the first question. Raising the start rate from 35% to 45%, with the same finish rate, would bring about 86 more completed forms a month.</p>

<h2>Common measurement mistakes</h2>
{ul(["<b>Counting page visits as form views</b> when the form is far down the page and most visitors never see it.",
     "<b>Counting spam as completions.</b> Turn on spam protection and exclude test entries before you calculate rates.",
     "<b>Mixing devices.</b> A change that helps phones may hurt desktop. Look at each separately.",
     "<b>Judging too early.</b> A few dozen views can swing a rate by 10 points either way.",
     "<b>Comparing with the wrong benchmark,</b> such as a website-wide conversion rate against a form-level one."])}

<h2>What “good” looks like for your form</h2>
<p>Use the benchmarks as a starting point, not a target. A reasonable way to judge your form:</p>
{ol(["<b>Measure both rates.</b> Track how many people see, start and finish the form.",
     "<b>Compare like with like.</b> Use the benchmark for your form type, not the overall average.",
     "<b>Look at the start rate first if it's low.</b> If few people start, fix the page, the offer or the first question.",
     "<b>Look at the finish rate if people start but leave.</b> Find the question where most people stop.",
     "<b>Compare with yourself over time.</b> Your own trend is a better guide than anyone's average."])}
{callout("Haikuform's own data", "We'll publish benchmarks from Haikuform forms once we have enough data to make them meaningful. " + tbd("Haikuform benchmark figures to add after launch") )}

<h2>Tips by form type</h2>
<h3>Contact forms</h3>
<p>Contact forms have the lowest view-to-completion rate, 14.5%, but a reasonable finish rate of 47.4%. Focus on the start. Tell people how quickly you reply, offer a choice of topic as the first question so they feel guided, and put the form on service pages, not only on a separate contact page. See our <a href="/guides/contact-form-template">contact form template guide</a>.</p>
<h3>Registration and sign-up forms</h3>
<p>Registration forms convert best, at 46.6% of views and 60.7% of starters. Protect that. Ask only what you need to create the account or place, leave profile questions for later and avoid a password field where a sign-in link or code would do, since password fields lose more people than any other field in Zuko's research.</p>
<h3>Application forms</h3>
<p>Applications average 37.7% of views and 51.6% of starters, even though they're often long. Split them into short pages, show progress, let people save and return, and list the documents they'll need before they begin, so nobody gets stuck halfway looking for a file.</p>
<h3>Purchase and order forms</h3>
<p>Purchase forms average 40.0% of views and 54.4% of starters. Show the total as early as you can, keep delivery and payment on as few steps as possible and test discount code boxes, which Zuko's checkout research found can lower completion when a code fails.</p>

<h2>How to improve your form conversion rate</h2>
<h3>Raise the start rate</h3>
{ul(["Say clearly what people get by filling in the form, right above it.",
     "Make the first question easy and interesting, such as a choice rather than a name field.",
     "Put the form where people are ready to act, not only on a contact page.",
     "Show how long it takes, honestly."])}
<h3>Raise the finish rate</h3>
{ul(["Remove any field you don't act on. Every field should earn its place.",
     "Ask for email and phone only when you need them, and say why.",
     "Avoid asking people to create a password inside a form.",
     "Use logic so people only see questions that apply to them.",
     "Show one question at a time on phones, with large tap targets.",
     "Let people save and come back to long forms.",
     "Turn on autofill-friendly fields for name, email, phone and address."])}
<h3>Recover people who leave</h3>
<p>Some people will always stop halfway. If they've given an email and agreed to hear from you, a short follow-up can bring a share of them back. Haikuform saves answers as people go, and paid plans show unfinished responses, so you can see what they'd entered. Our <a href="/guides/completion-rate">guide to improving completion rates</a> goes into more detail.</p>

<p>Our guide to <a href="/guides/form-analytics">form analytics</a> explains which numbers to track for each form and how to read them.</p>

<h2>How to measure your own rates</h2>
<p>You need three numbers: views, starts and completions. Most form builders report completions; fewer report views and starts. In Haikuform, every form shows drop-off by question, so you can see exactly where people stop. You can also send view, start and submit events to Google Analytics or Tag Manager to compare forms across your site. Measure over at least a few hundred views before drawing conclusions; small samples swing a lot.</p>

<h2>Testing changes</h2>
<p>When you change a form, test the new version against the old one rather than comparing this month with last month, which mixes in seasonal and traffic changes. Haikuform Pro includes A/B tests for forms. Change one thing at a time, such as the first question or the number of fields, and let each test run long enough to be meaningful.</p>

<h2>About these figures</h2>
<p>All figures on this page are from Zuko's published benchmarking data unless we say otherwise. Zuko is a form analytics company, so its data comes from forms on sites that use its tracking, which may lean towards larger businesses. Figures are averages across many forms; yours may differ widely. We read Zuko's pages on 12 December 2026.</p>
'''
    faq = [
     ("What is a good form conversion rate?", "Across 739 forms tracked by Zuko from 2022 to 2025, the average was 34.6% of views and 51.7% of starters. A good rate depends on the form type: registration forms averaged 46.6% of views, contact forms 14.5%."),
     ("What is the average contact form conversion rate?", "Zuko's data shows contact forms converting 14.5% of views and 47.4% of people who start them."),
     ("Why do people abandon forms?", "Common reasons are too many fields, being asked for a password, phone number or email without a clear reason, forms that are hard to use on a phone, and errors that are hard to fix."),
     ("Do forms convert worse on mobile?", "Zuko's data shows phones converting at 47.5% against 54.5% on desktop, although audience and traffic source explain part of the gap."),
     ("Why do some sources say form conversion is 5%?", "Those figures usually measure every website visitor, not just people who saw the form. WPForms cites Ruler Analytics at 5.13% on that basis. They aren't comparable with form-level benchmarks."),
     ("How do I measure my form conversion rate?", "Track views, starts and completions. Divide completions by views for the view-to-completion rate, and by starts for the start-to-completion rate."),
    ]
    pillar("form-conversion-rate-benchmarks", "Form conversion rate benchmarks (2026): averages by form type | Haikuform",
      "Average form conversion rates by form type, industry, device and field, from Zuko's data on 739 forms, with what good looks like and how to improve yours.",
      "Form conversion rate benchmarks", "What a normal form conversion rate is, by form type, industry, device and field, and how to tell whether yours is good.",
      "The average web form converts 34.6% of views and 51.7% of people who start it, according to Zuko's data on 739 forms from January 2022 to April 2025. Registration forms do best (46.6% of views) and contact forms worst (14.5% of views). Phones convert about 7 points lower than desktop.",
      body, faq, kind="Guide", related=("lead-generation-form-examples", "conversational-forms", "contact-form-template", "quote-request-form"),
      lede_scene=funnel)
