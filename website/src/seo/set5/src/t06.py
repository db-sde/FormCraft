from vcommon import *

def build():
    slide = scene_site_embed("slide", cap="A two-question quiz sliding in on a product page. ConvertFlow, OptinMonster, Poptin and Haikuform can all show a form this way; they differ on targeting and price.",
        head="Not sure which plan fits?", q1="How many people are on your team?", o=("Just me", "2 to 10", "More than 10"))

    price = scene_bars("Monthly price for logic and A/B tests", [
        ("Haikuform Pro", 39, "$39 yearly", True), ("OptinMonster Plus", 57, "$57", False),
        ("ConvertFlow Pro", 250, "$250 yearly", False)],
        "Bar chart of the cheapest plan with both conditional logic and A/B tests: Haikuform Pro $39 a month billed yearly, OptinMonster Plus $57 a month, ConvertFlow Pro $250 a month billed yearly",
        note=f"Checked {C}. OptinMonster's A/B tests are on Plus and its prices are monthly. Haikuform has logic on every plan and A/B tests on Pro.")

    fun = scene_funnel([("Saw the slide-in", 100, 100), ("Answered question 1", 34, 72), ("Answered question 2", 27, 60), ("Left an email", 19, 46)],
        "Funnel from people who saw a slide-in quiz to people who left an email", "Illustrative numbers, not measured data.",
        cap="Short quizzes keep more people to the end. Look at drop-off per question in whichever tool you choose; Haikuform shows it on every plan.")

    cf = table(["ConvertFlow", "Yearly", "Monthly", "Views", "Key additions"], [
        ("Free", "$0", "$0", "Limited", "5 campaigns, no integrations"),
        ("Personal", "$25", "$29", "10,000", "Integrations"),
        ("Prime", "$83", "$99", "30,000", "Removes 'powered by', Zapier"),
        ("Pro", "$250", "$299", "Higher", "A/B tests, conditional logic"),
    ], caption=f"From ConvertFlow's own pricing page, checked {C}.")

    cmp = hl(table(["Tool", "What it shows", "Free plan", "Logic", "Priced by"], [
        ("<b>Haikuform</b>", "Forms, quizzes, popups, slide-ins, side tabs", "Fair use 5,000 responses", "Free", "Seats and features"),
        ("OptinMonster", "Popups, bars, slide-ins, inline", "None", "Yes", "Pageviews and sites"),
        ("Poptin", "Popups and embedded forms", "1,000 visitors", "Yes", "Visitors and domains"),
        ("Heyflow", "Multi-step funnels", "None, 14-day trial", "Yes", "Responses"),
        ("involve.me", "Quizzes, calculators, funnels", "50 a month, 1 funnel", "Yes", "Funnels"),
        ("Leadformly", "Lead forms", "None (listing)", "Yes", "Leads"),
    ], hl=-1, caption=f"From each tool's pricing page or a listing where noted, checked {C}."))

    tools = "".join([
     card(1, "OptinMonster", about="OptinMonster is the closest like-for-like swap for ConvertFlow's popups and bars, with detailed targeting by page, referrer and behaviour. A/B tests start on Plus at $57 a month, but exit intent and removing the badge need Pro at $87, and Shopify needs Growth at $147. There's no free plan, only a 14-day money-back promise.",
          verdict="popups and bars were most of what you used ConvertFlow for."),
     hk(2, "Best ConvertFlow alternative when the form is the funnel", [("Free plan", "Fair use 5,000 a month"), ("Logic", "Free"), ("A/B tests", "Pro, $39 yearly"), ("Embeds", "Inline, popup, slide-in, side tab, button")],
      ["Conditional logic, scoring and calculations on every plan", "Popup, slide-in and side tab embeds free", "A/B tests on Pro, far below ConvertFlow Pro", "Take payments and bookings inside the funnel"],
      ["Exit-intent, delay and scroll triggers are new", "No sticky bars or site-wide personalisation", "Native CRM syncs start on Starter (HubSpot) and Pro (Salesforce)"],
      "your funnel is a quiz or multi-step form and you want logic without paying $250.",
      "ConvertFlow puts conditional logic and A/B tests on Pro at $250 a month billed yearly. Haikuform has logic on every plan, including free, and A/B tests on Pro at $39. The form can appear inline, as a popup, a slide-in or a side tab on your site. What it isn't is a site personalisation tool: there are no sticky bars and no swapping page content by visitor segment."),
     card(3, "Poptin", about="Poptin is the budget popup tool: a free plan for 1,000 visitors a month on one domain, then $25 a month billed yearly for 10,000. It covers popups, embedded forms and simple targeting, with less depth than ConvertFlow on funnels.",
          verdict="you need popups on a small budget."),
     card(4, "Heyflow", about="Heyflow builds polished multi-step funnels for paid traffic, the job ConvertFlow's landing pages and quizzes often do. It's priced by responses, starting at EUR 19 a month, with a 14-day trial instead of a free plan.",
          verdict="you send ad traffic to a standalone funnel page."),
     card(5, "involve.me", about="involve.me covers quizzes, calculators and payment funnels, with unlimited submissions on paid plans from $29 a month billed yearly. It doesn't do site-wide popups and bars as ConvertFlow does.",
          verdict="your funnels are quizzes or calculators."),
     card(6, "Leadformly", about="Leadformly is a lead form tool priced by the number of leads, from $37 a month for 250 leads to $749 for 15,000, per its G2 listing. Its pricing makes sense when each lead is worth a lot and volume is modest.",
          verdict="you care about lead quality on a single form."),
    ])

    body = f'''
<h2>What ConvertFlow costs as you grow</h2>
{cf}
<p>ConvertFlow is a solid tool for on-site funnels: popups, sticky bars, embedded quizzes, landing pages and personalised content, all aimed at turning visitors into leads. The pricing is where people stall. It rises with views, and the two features most marketers want early, conditional logic and A/B testing, are held back to Pro at $250 a month billed yearly.</p>

<h2>Six alternatives side by side</h2>
{cmp}

<h2>The cost of logic and testing</h2>
{figure(price)}
<p>If you only need popups without branching, the cheaper plans of any tool here will do. The gap opens when a funnel has to branch (show pricing to agencies, a demo link to larger teams) and you want to test which version converts. That's where ConvertFlow's Pro price sets it apart from the rest.</p>

<h2>Reviews of each alternative</h2>
<p>We read each vendor's pricing and help pages on {C}. Haikuform is our product; its card lists what it lacks next to ConvertFlow.</p>
{tools}

<h2>Where each ConvertFlow feature goes</h2>
{table(["ConvertFlow feature", "Closest replacement", "Notes"], [
  ("Popups and modals", "OptinMonster, Poptin, Haikuform", "Haikuform shows forms and quizzes as popups"),
  ("Sticky bars", "OptinMonster, Poptin", "Not in Haikuform"),
  ("Embedded multi-step forms", "Haikuform, Heyflow, involve.me", "Logic free in Haikuform"),
  ("Quizzes with outcomes", "Haikuform, involve.me", "Scoring and multiple endings"),
  ("Landing pages", "Heyflow, involve.me, Haikuform", "Haikuform hosts each form on its own page"),
  ("A/B tests", "Haikuform Pro, OptinMonster Plus", "Both well below ConvertFlow Pro"),
  ("Site personalisation for CRM contacts", "No direct match here", "The main reason to stay"),
], caption="Our mapping from each product's own feature pages.")}
<p>Most teams find that two tools cover everything: one for popups and bars, one for the forms and quizzes behind them. That can still cost less than ConvertFlow Pro, but check that the two don't double-count the same visitors on your bill.</p>

<h2>What you lose by leaving</h2>
<p>Be honest about what ConvertFlow does that others don't. It can personalise parts of your site for known contacts from your CRM, show different calls to action by funnel stage, and run several campaign types from one editor and one visitor record. OptinMonster comes closest on targeting; none of the others replace site personalisation. If that's what earns you leads, compare carefully before you move.</p>

<h2>A sensible way to switch</h2>
{ol(["List live campaigns with views and leads for the last 90 days. Most sites find two or three do nearly all the work.",
     "Rebuild those first in the new tool, matching triggers: which pages, after how long, on exit or scroll.",
     "Reconnect your email tool or CRM and send three test leads through each campaign.",
     "Run old and new side by side on different pages for two weeks before turning ConvertFlow off.",
     "Remove the ConvertFlow script from your site once nothing depends on it, so it isn't loading for no reason."])}
{figure(fun)}

<h2>Pageviews or responses: a worked example</h2>
<p>Two sites, both using a slide-in quiz. Site A is a blog with 80,000 pageviews a month and 300 leads. Site B is a software company with 12,000 pageviews and 400 leads. On view-priced tools, Site A pays for a high tier because of traffic, even though few visitors convert. Site B fits a low tier. On response-priced tools the picture flips: Site A is cheap and Site B pays a little more. Haikuform prices by seats and features, with fair use of responses, so both sites can start free and pay $39 a month billed yearly only when they want A/B tests.</p>
<p>Work out your own numbers from analytics before you compare plans. It takes ten minutes and often changes which tool looks cheapest.</p>

<h2>Questions to ask before you choose</h2>
{ul(["<b>How are you counted?</b> Pageviews, visitors, responses and leads each grow at different rates. A busy blog with few leads suits response pricing; a quiet site with many leads suits view pricing.",
     "<b>Where does the lead go?</b> Check the native connection to your CRM on the plan you'll actually buy, not the top plan.",
     "<b>Who removes the badge?</b> ConvertFlow removes 'powered by' on Prime, OptinMonster on Pro, Haikuform on Starter at $15."])}

<h2>Verdict</h2>
<p>OptinMonster is the best ConvertFlow alternative for popups and bars with detailed targeting. Haikuform is the best value when the funnel is a quiz or multi-step form: logic is free and A/B tests cost $39 a month rather than $250. Poptin suits small budgets, Heyflow suits ad funnels, and Leadformly suits single high-value lead forms.</p>
'''
    faq = [
     ("What is the best ConvertFlow alternative?", "OptinMonster for popups and bars, and Haikuform when the funnel is a form or quiz, since it includes conditional logic free and A/B tests on Pro at $39 a month billed yearly."),
     ("How much does ConvertFlow cost?", f"Personal is $25 a month billed yearly, Prime $83 and Pro $250, per its pricing page checked {C}. There's a free plan with 5 campaigns."),
     ("Which ConvertFlow plan has conditional logic?", "Pro, at $250 a month billed yearly or $299 monthly, which also adds A/B tests."),
     ("Does Haikuform do exit-intent popups?", "Exit-intent, delay and scroll triggers are new in Haikuform. Popup, slide-in and side tab embeds are available on every plan."),
     ("Is there a free ConvertFlow alternative?", "Haikuform's free plan includes logic and popup embeds with fair use of 5,000 responses a month. Poptin is free for 1,000 visitors a month."),
     ("Can ConvertFlow personalise my website?", "Yes, it can change calls to action and content for known contacts. Of the tools here, none replaces that fully."),
     ("Which tool is priced by leads?", "Leadformly, from $37 a month for 250 leads per its G2 listing."),
    ]
    alt_page("convertflow-alternatives", "6 ConvertFlow alternatives in 2026 (logic without the $250 plan) | Haikuform",
      "ConvertFlow alternatives compared on popups, funnels, logic, A/B tests and price: OptinMonster, Haikuform, Poptin, Heyflow, involve.me and Leadformly, checked December 2026.",
      "The best ConvertFlow alternatives in 2026", "Popups, quizzes and funnels, with logic and testing at a lower price.",
      "The best ConvertFlow alternative for popups and sticky bars is OptinMonster, with A/B tests from $57 a month. For quiz and multi-step form funnels, Haikuform includes conditional logic on its free plan and A/B tests on Pro at $39 a month billed yearly, against $250 on ConvertFlow Pro. Poptin has the most generous free popup plan.",
      body, faq, items=["OptinMonster", "Haikuform", "Poptin", "Heyflow", "involve.me", "Leadformly"],
      related=(f"{BASE}/digioh-alternatives", f"{BASE}/heyflow-alternatives", "lead-generation-form-examples", f"{BASE}/growform-alternatives"),
      lede_scene=figure(slide))
