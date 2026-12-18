from zcommon import *

def build():
    split = scene_split("Typeform and Tally can both show one question at a time. Tally also builds by typing, like a document; Typeform builds with blocks in a visual editor.")

    resp = scene_bars("Responses a month on each free plan", [
        ("Tally Free", 100, "Unlimited (fair use)", False), ("Haikuform Free", 100, "5,000 (fair use)", True), ("Typeform Free", 2, "10", False)],
        "Bar chart of free monthly responses: Tally unlimited under fair use, Haikuform 5,000 under fair use, Typeform 10",
        note=f"From each pricing page, checked {C}. Tally doesn't publish its fair-use threshold, so its bar is drawn full.")

    cost = scene_bars("Yearly cost to remove branding", [
        ("Haikuform Starter", 180, "$180", True), ("Tally Pro", 240, "$240", False), ("Typeform Plus", 672, "$672", False)],
        "Bar chart of yearly cost to remove branding: Haikuform Starter $180, Tally Pro $240, Typeform Plus $672",
        note=f"Tally Pro: $24 a month with 2 months off yearly, so 10 × $24. Typeform Plus: $56 a month billed yearly. Haikuform Starter: $15 a month billed yearly. Checked {C}.")

    head = table(["", "Typeform", "Tally"], [
        ("Free plan", "10 responses a month", "Unlimited forms and responses, fair use"),
        ("Cheapest paid plan", "Basic, $28 a month yearly ($39 monthly), 100 responses", "Pro, $24 a month, 2 months off yearly"),
        ("Remove branding", "Plus, $56 a month yearly", "Pro"),
        ("Drop-off analytics", "Business, $91 a month yearly", "Pro"),
        ("Partial submissions", "Check your plan", "Pro"),
        ("Custom domain", "Check your plan", "Pro"),
        ("Team members", "Varies by plan", "Unlimited on Pro, in shared workspaces"),
        ("Logic", "Logic jumps, variables, scores", "Conditional logic and calculations, free"),
        ("Payments", "Through Stripe", "Free plan, through Stripe"),
        ("File uploads", "Yes", "Free, 10 MB per file; no limit on Pro"),
        ("Signatures", "Check your plan", "Free"),
        ("Zapier and Make", "Yes", "Free"),
        ("Building style", "Visual block editor", "Type like a document, slash commands"),
        ("Design", "Polished, strong themes", "Clean and simple; custom CSS on Pro"),
    ], hl=-1, caption=f"From Typeform's and Tally's pricing pages, checked {C}. Where a page didn't say clearly, we say check your plan.")

    phone = scene_phone_custom([
        q(1, "What kind of event are you planning?", opts("Workshop", "Conference", "Team offsite", pick=0)),
        q(2, "How many people?", field("35")),
        q(3, "Estimated price", '<div class="field" style="font-size:24px;font-weight:700">$1,050</div>'),
        done("Quote sent", "We've emailed your estimate."),
    ], "A quote form on a phone that asks event type and size, then shows a calculated price",
       cap="A calculated quote form. Tally and Haikuform both include calculations free; Typeform uses variables and scores.")

    body = f'''
<h2>Typeform vs Tally in one minute</h2>
<p>Typeform is the original one-question-at-a-time form builder, known for polished design. Tally is a newer builder that you use like a document, with a free plan that allows unlimited forms and responses under fair use. The choice usually comes down to two things: how many responses you need for free, and how much you care about design polish.</p>
{ul(["<b>Choose Tally</b> if you want a generous free plan, fast building, and features such as logic, payments, uploads and signatures without paying.",
     "<b>Choose Typeform</b> if your form is brand-facing, volume is modest, and you want the most polished design and themes.",
     "<b>Consider a third option</b> if you want Typeform's style with a higher free limit, or bookings, team results and CRM sync in one tool."])}
{figure(resp)}

<h2>Side-by-side comparison</h2>
{head}

<h2>Pricing compared</h2>
<p>This is where the two tools differ most. Typeform prices by responses: the free plan allows 10 a month, Basic allows 100 a month for $28 billed yearly, Plus allows 1,000 for $56, and Business allows 10,000 for $91. Removing Typeform branding needs Plus, and drop-off analytics need Business.</p>
<p>Tally's free plan allows unlimited forms and responses under a fair-use policy that its pricing page doesn't quantify. Pro is $24 a month, with two months off when billed yearly, and Business is $74 a month. Pro removes branding and adds custom domains, partial submissions, drop-off analytics and unlimited team members in shared workspaces.</p>
{figure(cost)}
<p>For most small teams, Tally costs less at every level. Typeform's pricing makes sense when a form gets modest traffic and design is worth paying for.</p>

<h2>Building forms</h2>
<p>Typeform uses a visual editor: you add a question block, choose its type and style it. It's easy to learn and produces polished results quickly. Tally works like a document editor. You type questions, use slash commands to insert blocks, and the form takes shape as you write. People who like Notion tend to find Tally fast; people who prefer a visual canvas tend to prefer Typeform.</p>
{figure(split)}

<h2>Design and the respondent experience</h2>
<p>Typeform's strength is design: themes, layouts, background images and video, and smooth transitions between questions. It's why brands use it for customer-facing forms. Tally's forms are clean and minimal by default and can show one question at a time or all on a page. Pro adds custom CSS and advanced design options. If your form is part of a brand campaign, Typeform has the edge. For everything else, both look professional.</p>

<h2>Logic, calculations and scoring</h2>
<p>Both handle branching well. Typeform has logic jumps, variables and scores, which suit quizzes and recommendations. Tally includes conditional logic and calculations on its free plan, which covers quote forms, simple calculators and scored quizzes.</p>
{figure(phone)}

<h2>Payments, uploads and signatures</h2>
<p>Both take payments through Stripe. Tally includes payments, file uploads up to 10 MB per file and signatures on its free plan, and removes the upload size limit on Pro. Typeform supports uploads and payments too; check which plan your use needs, because Typeform's response caps apply to paying forms as well.</p>

<h2>Analytics and results</h2>
<p>Typeform shows completion and per-question summaries, with drop-off analytics on Business. Tally's Pro plan adds extended visit analytics and drop-off analytics, and Business adds automatic deletion of old submissions and email verification. If seeing where people leave your form matters, Tally reaches it at a lower price.</p>


<h2>What you'd pay at three volumes</h2>
<p>Because Typeform prices by response and Tally doesn't, the gap grows with volume. Here's the cheapest plan that covers each monthly volume, billed yearly where offered.</p>
{table(["Responses a month", "Typeform", "Tally", "Haikuform"], [
  ("Up to 10", "Free", "Free", "Free"),
  ("Up to 100", "Basic, $28 a month", "Free", "Free"),
  ("Up to 1,000", "Plus, $56 a month", "Free, under fair use", "Free"),
  ("Up to 5,000", "Business, $91 a month (10,000 included)", "Free, under fair use; Pro if you need its features", "Free, under fair use"),
  ("Up to 10,000", "Business, $91 a month", "Pro or Business, depending on fair use", "Starter, $15 a month"),
], hl=-1, caption=f"List prices checked {C}. Tally doesn't publish a fair-use number, so high-volume users should confirm with Tally. Branding and features differ by plan.")}
<p>If your forms get a few dozen responses a month, price hardly matters, so choose on design and workflow. Past a few hundred a month, Typeform's pricing becomes the main factor.</p>

<h2>On phones</h2>
<p>Most form traffic is on phones, and both tools are built for it. Typeform's one-question layout is designed mobile-first and feels natural with a thumb. Tally's forms are responsive and can also show one question per page. Test your own form on a real phone in either tool, especially long text questions and file uploads, which are where mobile forms most often struggle.</p>

<h2>Templates</h2>
<p>Typeform has a large, polished template gallery covering lead generation, feedback, quizzes and HR. Tally's templates are fewer but quick to adapt, and because building is fast, many people start from a blank form. Haikuform has 900+ templates across 22 categories if you'd rather start from a finished example.</p>

<h2>Integrations</h2>
<p>Both connect to the tools most teams use. Tally includes Google Sheets, Notion, Airtable, Zapier, Make and webhooks on its free plan, and adds Google Analytics and Meta Pixel on Pro. Typeform has a large integration library, including CRMs and email tools.</p>


<h2>Typeform vs Tally for common jobs</h2>
<h3>Lead generation forms</h3>
<p>Lead forms need to convert and to reach your CRM. Typeform's design and one-question flow help conversion on brand campaigns, and its integrations reach most CRMs. Tally converts well too, and its free plan means a high-traffic lead form doesn't hit a response cap. Watch Typeform's response limits if a campaign takes off: on Basic, 100 responses a month goes quickly.</p>
<h3>Customer surveys</h3>
<p>Surveys often run continuously and collect many responses, which favours Tally's free plan. Typeform's survey experience is excellent, but response-based pricing adds up for NPS or feedback forms that run all year.</p>
<h3>Quizzes</h3>
<p>Typeform's variables and scores make personality and recommendation quizzes straightforward, and its design suits shareable quizzes. Tally's calculations handle scored quizzes on the free plan. For a lead-generation quiz, check how each passes the score and answers to your email tool.</p>
<h3>Job applications</h3>
<p>Applications need file uploads and often a long-text answer. Tally includes uploads free, with a 10 MB limit per file that Pro removes. Typeform handles uploads too; check the size limit and plan you need. Both can branch by role.</p>
<h3>Event registrations</h3>
<p>Registrations need a date, often a payment and a confirmation email. Both take Stripe payments. Tally's free plan covers paid registrations without a monthly cap, and Pro adds emails to respondents. If you also need time slots, neither includes bookings; Haikuform does.</p>

<h2>Working as a team</h2>
<p>Tally Pro allows unlimited team members in shared workspaces, which is unusually generous. Typeform's seats vary by plan, so check what your team size needs before you compare prices. If your team handles responses together, such as assigning leads or adding notes, look at what each tool offers inside the results view, not just who can edit forms.</p>

<h2>Data handling</h2>
<p>Tally Business adds automatic deletion of submissions after a set period, which helps with data retention policies, and email address verification. Typeform has its own privacy and security documentation. If you collect personal or sensitive data, read each provider's data processing terms and check where data is stored before you choose.</p>

<h2>Learning curve and support</h2>
<p>Both are quick to learn. Typeform's editor is visual and guided, so first-time users get a good-looking form fast. Tally's document-style editor is fastest for people who already work in tools like Notion, and slightly less obvious for people who don't. Both publish help centres and templates.</p>

<p>If Fillout is also on your list, see our <a href="/guides/fillout-vs-tally">Fillout vs Tally</a> comparison.</p>

<h2>Which should you choose?</h2>
{table(["Your situation", "Choose", "Why"], [
  ("Brand campaign with modest traffic", "Typeform", "Best design"),
  ("Lots of responses on a free plan", "Tally", "Unlimited under fair use"),
  ("You build in Notion all day", "Tally", "Same way of writing"),
  ("Quizzes and recommendations with scoring", "Typeform or Tally", "Variables in Typeform; calculations in Tally"),
  ("Lead forms with bookings and CRM sync", "Haikuform", "Bookings and HubSpot or Salesforce sync"),
  ("A team that shares and assigns responses", "Haikuform", "Assignees and comments on results"),
], hl=-1, caption="Our suggestions by situation.")}

<h2>A third option: Haikuform</h2>
<p>Haikuform sits between the two. Like Typeform, it shows one question at a time, or a classic page if you prefer. Like Tally, its free plan is generous: fair use of 5,000 responses a month, with logic, calculations, scoring, uploads, signatures, payments with no Haikuform fee, and bookings. Starter removes the badge for $15 a month billed yearly and adds HubSpot, Mailchimp, Airtable and Notion. Results come with filters, saved views, assignees and comments, which helps when a team handles responses together.</p>
<p>Where it's weaker: Typeform's design range and template polish are greater, and Tally's free plan has no published monthly cap. Zapier and Make connections for Haikuform come after launch, while n8n, webhooks and the REST API work today.</p>
{table(["", "Typeform", "Tally", "Haikuform"], [
  ("Free responses", "10 a month", "Unlimited, fair use", "5,000 a month, fair use"),
  ("Remove branding", "$56 a month yearly", "$24 a month", "$15 a month yearly"),
  ("Bookings in the form", "No", "No", "Yes, free"),
  ("Drop-off analytics", "Business", "Pro", "Summary charts and drop-off per question"),
  ("CRM sync", "Yes", "Through Zapier or Make", "HubSpot from Starter, Salesforce from Pro"),
], hl=-1, caption=f"From each company's pages, checked {C}.")}

<h2>Switching between them</h2>
<p>Neither tool imports the other's forms directly, so a move means rebuilding. Export responses as CSV first, rebuild the questions and logic, test every path, then swap links and embeds. Keep the old form closed but not deleted for a few weeks in case you need to check something.</p>
'''
    faq = [
     ("Is Tally better than Typeform?", "For a generous free plan and lower prices, yes. For design polish on brand-facing forms, Typeform is stronger."),
     ("Is Tally really free?", "Tally's free plan has unlimited forms and responses under a fair-use policy, with logic, calculations, payments, uploads up to 10 MB and signatures."),
     ("How much is Typeform compared with Tally?", f"Typeform Basic is $28 a month billed yearly for 100 responses a month; Tally Pro is $24 a month with 2 months off yearly. Checked {C}."),
     ("Can Tally do one question at a time like Typeform?", "Yes. Tally can show one question per page or all questions on one page."),
     ("Which is better for quizzes?", "Both work. Typeform uses variables and scores; Tally uses calculations. Haikuform also includes quiz scoring free."),
     ("Which has drop-off analytics?", "Tally includes drop-off analytics on Pro. Typeform includes them on Business."),
     ("Is there an alternative to both?", "Haikuform shows one question at a time like Typeform, has a free plan with fair use of 5,000 responses a month, and adds bookings and team results."),
    ]
    ypage(f"{BASE}/typeform-vs-tally", G, "Typeform vs Tally (2026): Price, Free Plan, Design and Features | Haikuform",
      "Typeform vs Tally compared on free plans, pricing, building, design, logic, payments, analytics and integrations, with which to choose for your situation, checked December 2026.",
      "Typeform vs Tally: which form builder should you use?", "Polished and priced by response against generous and fast. Here's how they compare, and when a third option fits.",
      "Choose Tally if you want a generous free plan and lower prices: unlimited forms and responses under fair use, with logic, payments, uploads and signatures free, and Pro at $24 a month. Choose Typeform for brand-facing forms where design matters and volume is modest: its free plan allows 10 responses a month and Basic is $28 a month billed yearly for 100.",
      body, faq, "Comparison", related=(("/compare/tally", "Haikuform vs Tally", "Free plans, results and price side by side."), ("/compare/typeform", "Haikuform vs Typeform", "Design and price side by side."), "tally-alternatives", "typeform-alternatives", f"{BASE}/typeform-vs-google-forms"),
      lede_scene=figure(split), items=["Typeform", "Tally", "Haikuform"])
