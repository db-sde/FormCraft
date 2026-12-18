from zcommon import *

def build():
    fp = table(["Formbricks option", "Price", "What it means"], [
        ("Community Edition", "Free, self-hosted", "AGPLv3 open source, unlimited seats; you run and update the server"),
        ("Experience Suite", "By quote, yearly", "Paid features and support, priced by responses and workspaces"),
        ("Managed cloud", "Listed as coming soon", "No hosted plan to buy online when we checked"),
    ], hl=-1, caption=f"From Formbricks' pricing page, checked {C}. Older third-party articles quote cloud prices and caps that no longer appear on the page.")

    inapp = scene_site_embed("slide", "A short in-app survey sliding in after a user finishes a task. Formbricks is built around this; Haikuform's in-app SDK and triggers are new.",
        "Quick question", "How easy was it to set up your first project?", ("Very easy", "Okay", "Hard"))

    cmp = hl(table(["Tool", "Self-host", "Hosted free plan", "Paid from", "Best for"], [
        ("<b>Haikuform</b>", "No", "Fair use 5,000 a month", "$15 a month yearly", "Teams that want hosted surveys and forms with no server"),
        ("LimeSurvey", "Yes, open source", "Cloud free tier", "$39 a month (Cloud Basic)", "Open-source research surveys"),
        ("SurveyMonkey", "No", "10 questions per survey", "$39 a month yearly", "Classic customer surveys"),
        ("Typeform", "No", "10 a month", "$28 a month yearly", "Polished surveys"),
        ("Tally", "No", "Unlimited, fair use", "$24 a month", "Free simple surveys"),
        ("Qualtrics", "No", "No", "$420 a month", "Enterprise research"),
        ("Jotform", "No", "5 forms, 100 a month", "$34 a month yearly", "Template variety"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    nps = scene_bars("Example NPS split from 200 replies", [
        ("Promoters (9 to 10)", 104, "52%", True), ("Passives (7 to 8)", 60, "30%", False), ("Detractors (0 to 6)", 36, "18%", False)],
        "Bar chart of an example NPS survey with 52% promoters, 30% passives and 18% detractors, giving a score of 34",
        note="An illustrative example. NPS is promoters minus detractors: 52 minus 18 gives 34.")

    tools = "".join([
     hk(1, "Best Formbricks alternative if you don't want to run a server", [("Free plan", "Fair use 5,000 a month"), ("Paid from", "$15 a month yearly"), ("Hosting", "Sydney, managed"), ("In-app", "SDK and triggers" + NEW)],
      ["NPS, rating, matrix and every question type on the free plan", "Delay, scroll and exit-intent triggers" + NEW + " and recurring surveys" + NEW, "Cross-tabs and AI insights on Pro", "Nothing to install, update or back up"],
      ["Not open source and not self-hostable", "In-app SDK and triggers are new", "No SOC 2 report of its own yet; hosted on SOC 2 Type 2 infrastructure"],
      "you want product and customer surveys without running infrastructure.",
      "Haikuform is for Formbricks users whose real problem is the server, not the survey. You get NPS, rating and matrix questions on a managed service with prices on the page. Its in-app SDK and triggers are new, so Formbricks is still further along for surveys inside a product."),
     card(2, "LimeSurvey", about="LimeSurvey is the other mature open-source choice, so it keeps your data on your own servers. It is built for long questionnaires and academic research rather than short in-app prompts, and its hosted Cloud plans start at $39 a month.",
          verdict="you must stay open source and your surveys are questionnaires, not in-app prompts."),
     card(3, "SurveyMonkey", about="SurveyMonkey gives you a hosted survey tool with a published price, which solves Formbricks' quote-only pricing. It has no in-app surveys of the Formbricks kind, and its free plan stops at 10 questions per survey.",
          verdict="you run email and link surveys to customers and want a well-known name."),
     card(4, "Typeform", about="Typeform suits teams that used Formbricks link surveys and want them to look better. It is hosted only and priced by response, so a product with many active users can outgrow its plans quickly.",
          verdict="your surveys go out as links and the design reflects on your brand."),
     card(5, "Tally", about="Tally is the cheapest way off a self-hosted server for simple surveys, with unlimited responses under fair use. It has no in-app targeting, so it replaces Formbricks link surveys rather than its product surveys.",
          verdict="you mostly sent Formbricks link surveys and want them free."),
     card(6, "Qualtrics", about="Qualtrics is the tool Formbricks is often compared with. It has deep analysis and research panels, but the one plan sold online is $420 a month and everything else is by quote, so it is a different budget altogether.",
          verdict="you run a research programme with analysts and an enterprise budget."),
     card(7, "Jotform", about="Jotform is a forms tool first, which helps if your team also needs order forms, applications or bookings next to feedback. Its free plan is small, at 5 forms and 100 submissions a month.",
          verdict="you need many kinds of form, not just feedback surveys."),
    ])

    body = f'''
<h2>Why people look for a Formbricks alternative</h2>
<p>Formbricks is an open-source survey and experience tool, often described as an open alternative to Qualtrics for product teams. Its strengths are in-app surveys that appear inside your product, website surveys, link surveys, and the ability to host everything on your own servers under the AGPLv3 licence. People look for alternatives for a few clear reasons:</p>
{ul(["<b>Self-hosting is work.</b> The free Community Edition means you run the server, updates, backups and security.",
     "<b>Paid plans are by quote.</b> The Experience Suite isn't priced on the page, which makes budgeting harder for small teams.",
     "<b>The managed cloud was listed as coming soon.</b> Teams that want a hosted plan today may have to wait or talk to sales.",
     "<b>The AGPLv3 licence has conditions.</b> If you modify and offer it as a service, you may need to share your changes. Check with your lawyer.",
     "<b>Some teams need forms too.</b> Payments, bookings and lead forms sit outside a feedback tool's main job."])}

<h2>Formbricks pricing in December 2026</h2>
{fp}
<p>If you've read older comparison articles, you may have seen Formbricks cloud prices and free-plan caps. Those weren't on the pricing page when we checked. Today the choice is between hosting the free edition yourself and asking sales for the paid suite.</p>
{figure(inapp)}

<h2>Formbricks alternatives compared</h2>
{cmp}

{how_chosen("Formbricks", ["<b>Hosting</b>: self-hosted, managed, or both.",
     "<b>In-app and website surveys</b> with targeting and triggers.",
     "<b>Analysis</b>: NPS, cross-tabs and text insights.",
     "<b>Transparent pricing</b> you can buy online.",
     "<b>Data location and compliance</b> for your customers."])}

<h2>The best Formbricks alternatives in detail</h2>
{tools}

<h2>Open source or managed: how to decide</h2>
{table(["Question", "If yes", "If no"], [
  ("Must data stay on your own servers?", "Self-host Formbricks or LimeSurvey", "A managed tool is simpler"),
  ("Do you have someone to run updates and backups?", "Self-hosting is realistic", "Choose managed"),
  ("Do you need to change the source code?", "Open source fits; check the licence", "Any tool works"),
  ("Do you need a price today, without a sales call?", "Haikuform, Typeform, Tally, SurveyMonkey", "Formbricks Experience Suite or Qualtrics"),
], hl=-1, caption="A quick test. Data rules for your sector come first.")}
{figure(nps)}

<p>Two more open-source form builders have guides of their own: <a href="/guides/opnform-alternatives">OpnForm alternatives</a> and <a href="/guides/heyform-alternatives">HeyForm alternatives</a>.</p>

<h2>Which alternative for which job?</h2>
{table(["Job", "Good choice", "Why"], [
  ("In-app surveys with data on your servers", "Formbricks", "Open source, built for it"),
  ("Academic surveys on your own server", "LimeSurvey", "Mature open-source survey tool"),
  ("NPS and customer feedback, no server", "Haikuform", "Managed, with recurring surveys" + NEW),
  ("Enterprise research programmes", "Qualtrics", "Depth of analysis"),
  ("One-off free surveys", "Tally", "Unlimited under fair use"),
], hl=-1, caption="Our suggestions by job.")}
<p>Many teams use Formbricks for two different jobs: short prompts inside the product and longer link surveys sent by email. Those jobs don't have to move together. You can keep Formbricks for in-app prompts and move link surveys to a hosted tool, or the other way round, and decide on the rest later.</p>
{team_advice([
  ("Product teams", "Survey after a task, not on page load. Haikuform's delay, scroll and exit-intent triggers" + NEW + " and Formbricks' targeting both help. Before you switch, list the targeting rules you actually use, because a rule you can't rebuild is a reason to stay."),
  ("Startups", "Self-hosting saves money only if someone's time is free. Count an hour a month of upkeep at least, and more when an update breaks something on the day you need results."),
  ("Regulated companies", "If policy requires your own servers, stay open source. Haikuform is hosted in Sydney and isn't self-hostable, and its in-app tools are new, so it's a poor fit for strict data rules today."),
])}

{privacy("In-app surveys can link answers to user IDs, which turns anonymous feedback into personal data. Tell users if you do, and decide whether your analysis really needs the link. Moving from a self-hosted Formbricks to any hosted tool also moves that data off your servers, so update your privacy notice.")}

{mistakes("Formbricks", ["<b>Losing survey history.</b> Export all responses before turning off your instance.",
     "<b>Forgetting the SDK.</b> Remove the old in-app snippet so two tools don't survey the same user."])}

{migrate("Formbricks", "Export responses as CSV from each survey's summary in Formbricks.",
   ["<b>Rebuild targeting rules</b> as triggers and test them in a staging app.",
    "<b>Keep the same question wording</b> so NPS trends stay comparable."])}

<h2>When to stay with Formbricks</h2>
<p>Stay if you need open source, need data on your own servers, or have a team that already runs your instance well. Stay too if in-app surveys are most of what you do, because that is what Formbricks is built around and the managed tools here, Haikuform included, are newer at it. Formbricks is a strong product for that job, and the main reason to leave is the work of running it.</p>

<h2>Our verdict</h2>
<p>The best Formbricks alternative depends on why you'd leave. If you want to stay open source, LimeSurvey is the most established option. If you want a managed tool with prices you can see, Haikuform gives NPS, rating and every question type free, with in-app triggers and recurring surveys new. For enterprise research, Qualtrics.</p>
'''
    faq = [
     ("What is the best alternative to Formbricks?", "For open source, LimeSurvey. For a managed tool with public prices, Haikuform, Typeform or SurveyMonkey. For enterprise research, Qualtrics."),
     ("Is Formbricks free?", "The Community Edition is free to self-host under the AGPLv3 licence. The paid Experience Suite is by quote."),
     ("Does Formbricks have a cloud plan?", f"Its pricing page listed managed cloud as coming soon when we checked on {C}."),
     ("Is Haikuform open source?", "No, and it isn't self-hostable. It's a managed service hosted in Sydney."),
     ("Can Haikuform run in-app surveys?", "Haikuform has an in-app SDK and delay, scroll and exit-intent triggers" + NEW + ". They're new, so test them in a staging app."),
     ("What does AGPLv3 mean for my company?", "AGPLv3 lets you use and change the code, but if you modify it and offer it over a network, you may have to share your changes. Ask your lawyer about your case."),
     ("Which tool is best for NPS surveys?", "Any of these can run NPS. Haikuform includes the NPS question on its free plan and recurring surveys" + NEW + "."),
    ]
    alt_page("formbricks-alternatives", "7 best Formbricks alternatives in 2026 (open source and managed) | Haikuform",
      "Formbricks alternatives compared on self-hosting, in-app surveys and price: LimeSurvey, SurveyMonkey, Typeform, Tally, Qualtrics, Jotform and Haikuform, checked December 2026.",
      "The best Formbricks alternatives in 2026", "Open source or managed? Choose by who runs the server and whether you need a price today.",
      "If you want to stay open source, the best Formbricks alternative is LimeSurvey. If you'd rather not run a server, Haikuform is a managed survey and form builder with NPS and every question type free, public prices from $15 a month billed yearly, and new in-app triggers. Formbricks' Community Edition is free to self-host; its paid suite is by quote.",
      body, faq, items=["Haikuform", "LimeSurvey", "SurveyMonkey", "Typeform", "Tally", "Qualtrics", "Jotform"],
      related=(f"{BASE}/limesurvey-alternatives", f"{BASE}/surveysparrow-alternatives", "qualtrics-alternatives", "surveymonkey-alternatives"),
      lede_scene=figure(inapp))
