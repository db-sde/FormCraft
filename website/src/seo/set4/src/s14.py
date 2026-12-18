from zcommon import *

def build():
    sp = table(["SurveyHero plan", "Yearly billing", "Monthly billing", "Adds"], [
        ("Basic (free)", "$0", "$0", "Unlimited surveys and responses; each survey open 30 days after its first response; no branching or export"),
        ("Professional", "$25 a month", "$35 a month", "Surveys stay open, exports"),
        ("Business", "$45 a month", "$59 a month", "3 users, skip logic, branding removal"),
        ("Enterprise", "$125 a month", "$255 a month", "Larger teams and limits"),
    ], hl=-1, caption=f"From SurveyHero's pricing page, checked {C}. Students get a free account and educators 50% off, as listed.")

    timeline = scene_bars("How long a free survey stays open", [
        ("Haikuform Free", 365, "No time limit", True), ("Google Forms", 365, "No time limit", False),
        ("SurveyHero Basic", 30, "30 days after first reply", False)],
        "Bar chart comparing how long a free survey stays open: Haikuform Free and Google Forms have no time limit, SurveyHero Basic closes 30 days after the first response",
        note=f"From each tool's pricing or help pages, checked {C}. Haikuform's free plan has fair use of 5,000 responses a month.")

    branch = scene_phone_custom([
        q(1, "Did you attend the open day?", opts("Yes", "No", pick=0)),
        q(2, "How useful was the campus tour?", '<div class="field">★★★★☆</div>'),
        q(3, "What would have helped more?", field("Meeting current students")),
        done("Thank you", "Your answers help us plan next term's open day."),
    ], "A feedback survey on a phone that asks attendees about the campus tour and skips those questions for people who didn't attend",
       cap="A survey that branches on the first answer. On SurveyHero, skip logic needs Business; on Haikuform it's free.")

    cmp = hl(table(["Tool", "Free plan", "Logic free?", "Paid from (yearly)", "Best for"], [
        ("<b>Haikuform</b>", "Fair use 5,000 a month, no time limit", "Yes", "$15 a month", "Surveys that branch, with charts and drop-off"),
        ("Google Forms", "Free", "Section jumps", "Free", "Quick free surveys"),
        ("Microsoft Forms", "With Microsoft 365", "Branching", "With Microsoft 365", "Schools and offices on Microsoft"),
        ("SurveyMonkey", "10 questions per survey", "Paid", "$39 a month", "Classic customer surveys"),
        ("Zoho Survey", "10 questions, 100 per survey", "Check plans", "Check plans", "Teams on Zoho"),
        ("LimeSurvey", "Self-host free, cloud free tier", "Yes", "$39 a month (Cloud Basic)", "Academic and open-source surveys"),
        ("SmartSurvey", "100 a month, 15 questions", "Check plans", "GBP 70 a month", "UK councils and charities"),
    ], hl=-1, caption=f"From each company's pages, checked {C}."))

    tools = "".join([
     hk(1, "Best SurveyHero alternative for surveys that need logic", [("Free plan", "Fair use 5,000 a month"), ("Time limit", "None"), ("Logic", "Free"), ("Paid from", "$15 a month yearly")],
      ["Branching, piping" + NEW + " and every question type free", "No time limit on free surveys", "Summary charts and drop-off per question", "CSV export and Google Sheets"],
      ["Not a Swiss company; hosted in Sydney", "No student or educator discount listed", "Cross-tabs need Pro" + NEW],
      "your surveys branch, run longer than a month, or need exports without a paid plan.", HK_ABOUT),
     card(2, "Google Forms"), card(3, "Microsoft Forms"), card(4, "SurveyMonkey"), card(5, "Zoho Survey"), card(6, "LimeSurvey"), card(7, "SmartSurvey"),
    ])

    body = f'''
<h2>Why people look for a SurveyHero alternative</h2>
<p>SurveyHero is a Swiss survey tool known for its clean design and a free plan with unlimited surveys and responses. Students get a free account and educators a discount, so it's popular for coursework and research. The reasons people switch are usually specific limits on the free plan:</p>
{ul(["<b>Free surveys close after 30 days.</b> Each survey on the Basic plan stays open for 30 days after its first response.",
     "<b>No branching on free.</b> Skip logic needs Business at $45 a month billed yearly.",
     "<b>No export on free.</b> Getting your data into a spreadsheet needs a paid plan.",
     "<b>Branding removal needs Business.</b> The same $45 plan.",
     "<b>Three users on Business.</b> Larger teams need Enterprise."])}
{figure(timeline)}

<h2>SurveyHero pricing</h2>
{sp}
<p>SurveyHero's free plan is fine for a short survey you'll read on screen. For a survey that runs a term, needs skip logic or needs a spreadsheet at the end, you're on Professional or Business. That's when free alternatives with logic and export start to look better.</p>

<h2>SurveyHero alternatives compared</h2>
{cmp}

{how_chosen("SurveyHero", ["<b>Free plan limits</b>: time limits, question caps and response caps.",
     "<b>Skip logic</b> and which plan includes it.",
     "<b>Export</b> to CSV or Google Sheets.",
     "<b>Results</b>: charts, filters and cross-tabs.",
     "<b>Discounts for students and educators</b>, if that's you."])}
{figure(branch)}

<h2>The best SurveyHero alternatives in detail</h2>
{tools}

<h2>For students and researchers</h2>
<p>If you're a student, SurveyHero's free student account is a good reason to stay, so check what it includes first. If you need branching for a dissertation survey and don't qualify, Google Forms, Microsoft Forms through your university, LimeSurvey and Haikuform all have free options with some form of logic. Check your ethics approval for rules on where data is stored before you choose: SurveyHero is a Swiss company, LimeSurvey can run on your university's server, and Haikuform is hosted in Sydney.</p>
{table(["Need", "Good free option", "Watch out for"], [
  ("Branching survey for a dissertation", "Haikuform, LimeSurvey or Google Forms", "Data location rules"),
  ("University-approved tool", "Microsoft Forms or Qualtrics via your university", "Check your licence"),
  ("Survey open all term", "Haikuform or Google Forms", "Response caps"),
  ("Exports for SPSS or R", "LimeSurvey or Haikuform CSV", "Variable names"),
], hl=-1, caption="Our suggestions. Your university's guidance comes first.")}

{team_advice([
  ("Schools and colleges", "If your institution already pays for Microsoft 365 or Google Workspace, start there; move to a builder when you need better design or logic."),
  ("UK charities and councils", "SmartSurvey is common in UK public bodies; compare it with a free builder for small surveys."),
  ("Small businesses", "Customer surveys usually run for months, so a 30-day limit doesn't fit. Choose a tool without one."),
])}

{privacy("For surveys with personal data, explain on the first screen who will see answers and how long you'll keep them.")}

{mistakes("SurveyHero", ["<b>Losing data from closed surveys.</b> Upgrade or copy results before a free survey closes, since export needs a paid plan.",
     "<b>Changing questions mid-study.</b> Keep the wording identical so results stay comparable."])}

{migrate("SurveyHero", "On a paid plan, export responses from SurveyHero as CSV or Excel. On the free plan, export isn't included.",
   ["<b>Rebuild the survey</b>, adding the skip logic you couldn't use before.",
    "<b>Share a new link</b> and close the old survey."])}

<h2>When to stay with SurveyHero</h2>
<p>Stay if you're a student with a free account, an educator using the discount, or you like its design and your surveys are short. It's a pleasant tool for that.</p>

<h2>Our verdict</h2>
<p>SurveyHero's free plan is generous on volume but closes surveys after 30 days and keeps logic and export on paid plans. Haikuform's free plan includes branching, export and charts with no time limit. Google Forms and Microsoft Forms are good free choices if your organisation already uses them, and LimeSurvey suits researchers who want to self-host.</p>
'''
    faq = [
     ("What is the best alternative to SurveyHero?", "Haikuform, for free branching surveys with export and no time limit. Google Forms or Microsoft Forms if your organisation already uses them, and LimeSurvey for self-hosted research."),
     ("Is SurveyHero free?", "Yes, with unlimited surveys and responses, but each free survey stays open 30 days after its first response, and branching and export are paid."),
     ("How much does SurveyHero cost?", f"Professional is $25 a month billed yearly ($35 monthly), Business $45 ($59) and Enterprise $125 ($255), checked {C}."),
     ("Which SurveyHero plan has skip logic?", "Business, which also removes branding and includes 3 users."),
     ("Is SurveyHero free for students?", "SurveyHero lists a free account for students and 50% off for educators."),
     ("Do Haikuform surveys close after 30 days?", "No. Free surveys have no time limit, within fair use of 5,000 responses a month. You can set your own close date with open and close on set dates" + NEW + "."),
     ("Can I export survey data for free?", "Yes on Haikuform, as CSV or to Google Sheets. On SurveyHero, export needs a paid plan."),
    ]
    alt_page("surveyhero-alternatives", "7 best SurveyHero alternatives in 2026 (free logic and export) | Haikuform",
      "SurveyHero alternatives compared on free plan limits, skip logic and export: Haikuform, Google Forms, Microsoft Forms, SurveyMonkey, Zoho Survey, LimeSurvey and SmartSurvey, checked December 2026.",
      "The best SurveyHero alternatives in 2026", "Free surveys that close after 30 days, with no logic or export, don't suit every project. Here are better fits.",
      "The best SurveyHero alternative for surveys that branch or run longer than a month is Haikuform: skip logic, export and charts are on the free plan, with no time limit. Google Forms and Microsoft Forms suit organisations that already use them, and LimeSurvey suits self-hosted research. SurveyHero's free surveys close 30 days after the first response, and skip logic needs Business.",
      body, faq, items=["Haikuform", "Google Forms", "Microsoft Forms", "SurveyMonkey", "Zoho Survey", "LimeSurvey", "SmartSurvey"],
      related=("surveymonkey-alternatives", f"{BASE}/smartsurvey-alternatives", f"{BASE}/limesurvey-alternatives", "google-forms-vs-microsoft-forms"),
      lede_scene=figure(branch))
