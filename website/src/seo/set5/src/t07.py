from vcommon import *

def build():
    check = scene_checklist("Before you shortlist a survey tool", [
        "Where is response data stored, and can you choose the region?",
        "Does it meet WCAG 2.1 AA for respondents?",
        "Can you buy it through your procurement framework?",
        "Does it export to SPSS or R for analysis?",
        "Can several departments share one contract?"],
        "A checklist of five questions public bodies and universities ask before choosing a survey tool",
        cap="The questions that decide most Webropol replacements in universities and public bodies. Price usually comes after these.")

    cost = scene_bars("Starting yearly price for one user or licence", [
        ("Haikuform Starter", 180, "$180 (3 seats)", True), ("SurveyMonkey", 468, "$468", False),
        ("LimeSurvey Cloud", 468, "$468 ($39 a month)", False), ("Webropol", 395, "£395", False),
        ("SmartSurvey", 840, "£840", False), ("Qualtrics Online", 5040, "$5,040", False)],
        "Bar chart of starting yearly price: Haikuform Starter $180 with 3 seats, SurveyMonkey $468, LimeSurvey Cloud $468, Webropol £395 per licence, SmartSurvey £840, Qualtrics online plan $5,040",
        note=f"Checked {C}. Prices are in each vendor's own currency and not converted; bar lengths are a rough guide. Webropol's price is from its UK G-Cloud listing. LimeSurvey's Community Edition is free to host yourself. SmartSurvey prices exclude VAT.")

    regions = hl(table(["Tool", "Where data is stored", "Self-host option", "Accessibility statement"], [
        ("Webropol", "EEA", "No", "WCAG 2.1 AA"),
        ("LimeSurvey", "Your server, or its cloud in a country you pick", "Yes, Community Edition", "Check its own page"),
        ("SmartSurvey", "UK", "No", "Check its own page"),
        ("Qualtrics", "Check its own page", "No", "Check its own page"),
        ("SurveyMonkey", "Check its own page", "No", "Check its own page"),
        ("QuestionPro", "Check its own page", "No", "Check its own page"),
        ("<b>Haikuform</b>", "Sydney by default; other regions on Business, to confirm", "No", "Keyboard and screen reader tested"),
    ], hl=-1, caption=f"From each vendor's own pages where we could find them, checked {C}. Where a page didn't say, we've written 'check its own page'. Ask every vendor to confirm in writing before you sign."))

    tools = "".join([
     card(1, "LimeSurvey", about="LimeSurvey is the open-source pick. Host the Community Edition on your own servers and the data never leaves your country, which is why many European universities use it. The hosted cloud starts at $39 a month, and you choose the country your data lives in when you set it up: Finland, Germany, the UK, the USA, Canada, Australia or Singapore, per its help centre. It's powerful for research surveys with quotas and complex branching, though the editor is less polished than Webropol's.",
          verdict="data must stay on your own servers, or you have IT staff to run it."),
     card(2, "SmartSurvey", about="SmartSurvey is a UK company whose customer data guide says all survey data is stored and processed in UK data centres, and it sells to public bodies and universities. Plans start at £70 a month billed yearly, excluding VAT, with a free plan for 100 responses and 15 questions. It's the closest match to Webropol for UK buyers who need local storage and a familiar procurement route.",
          verdict="you're a UK organisation that wants UK storage."),
     card(3, "Qualtrics", about="Qualtrics is the research standard at large universities, with advanced analysis, panels and enterprise controls. The online plan is $420 a month billed yearly with 1,000 responses shared; most institutions buy a campus licence by quote.",
          verdict="your institution already has a campus licence or needs advanced research tools."),
     card(4, "SurveyMonkey", about="SurveyMonkey is easy for staff to pick up and has a respondent panel for buying responses. Paid plans start at $39 a month billed yearly with 15,000 responses a year. Ask which data region your plan uses before you commit.",
          verdict="staff need something familiar and quick to learn."),
     card(5, "QuestionPro", about="QuestionPro is a research platform priced per user, from $99 a month, with 25,000 responses a year and a free plan for 200 responses per survey. It has academic programmes worth asking about.",
          verdict="you want research features at less than Qualtrics prices."),
     hk(6, "Best for feedback and registration forms outside strict EEA rules", [("Free plan", "Fair use 5,000 a month"), ("Logic and piping", "Free"), ("Data", "Sydney by default"), ("Paid from", "$15 a month yearly")],
      ["Branching, scoring and hidden fields on the free plan", "Tested with keyboard and screen readers", "Exports to CSV, Excel and PDF", "Cheap enough for a department to buy without a tender"],
      ["Data is stored in Sydney by default, so it won't meet an EEA storage rule", "No SPSS export and no quotas", "No academic or public sector framework listing that we can confirm"],
      "a department needs quick forms and feedback surveys and EEA storage isn't required.",
      "We'll be direct: Haikuform isn't the replacement for a university-wide Webropol contract. Response data is stored in Sydney by default, and Business customers can choose another region when they create a workspace, but you should confirm the region you need with us in writing first. Where Haikuform fits is the edge of the institution: a student society's sign-ups, an event registration, a short course feedback form, where a $15 tool beats a licence."),
    ])

    body = f'''
<h2>Webropol in a few lines</h2>
<p>Webropol is a Finnish survey company founded in 2001, used widely by Nordic universities, municipalities and UK public bodies. It stores data in the EEA, states WCAG 2.1 AA accessibility, and has the research features those buyers need: branching, piping, quotas and SPSS export. Its UK G-Cloud listing shows £395 per licence per year with education discounts. It has only 2 reviews on Capterra, where pricing reads "contact vendor", so most buyers learn its price through procurement.</p>
<p>People look for alternatives when a contract is up for renewal, when a department wants something it can buy without central IT, or when staff find the editor slow for simple forms.</p>

<h2>Storage, self-hosting and accessibility</h2>
{regions}
<p>For most Webropol customers this table decides the shortlist. If your data protection officer requires EEA or UK storage, LimeSurvey (self-hosted, or its cloud set to Finland, Germany or the UK) and SmartSurvey stay in; ask Qualtrics, SurveyMonkey and QuestionPro to confirm the region for your plan in writing. Haikuform, with Sydney as its default, drops out for anything covered by that rule.</p>

<h2>The six alternatives</h2>
<p>We read each vendor's own pricing, data and accessibility pages on {C}. Haikuform is our product; its card says plainly where it doesn't fit.</p>
{tools}

<h2>What it costs to start</h2>
{figure(cost)}
<p>Starting prices only tell part of the story for institutions. Ask for the price at your real scale: number of staff accounts, faculties and expected responses a year. Ask too whether the price holds at renewal, and whether unused licences can move between departments.</p>

<h2>Research features you may be relying on</h2>
{table(["Feature", "Webropol", "LimeSurvey", "Qualtrics", "SmartSurvey", "Haikuform"], [
  ("Branching", "Yes", "Yes", "Yes", "Yes", "Yes"),
  ("Piping answers into questions", "Yes", "Yes", "Yes", "Yes", "Yes"),
  ("Quotas", "Yes", "Yes", "Yes", "Check", "No"),
  ("SPSS export", "Yes", "Yes", "Yes", "Check", "No, CSV and Excel"),
  ("Panels to buy responses", "Check", "No", "Yes", "Check", "No"),
], caption=f"From each vendor's own feature pages, checked {C}. 'Check' means the page we read didn't say.")}
<p>If a research team needs quotas and SPSS, that narrows the field to LimeSurvey and Qualtrics, with SmartSurvey worth asking. For administrative surveys (course feedback, staff pulse checks, event sign-ups) none of those features matter much and a simpler tool will be faster for staff.</p>

<h2>Planning the move</h2>
{ol(["Ask Webropol for a full export of every survey you need to keep, with response data, before the contract ends.",
     "Check your records policy: some responses must be kept for a set number of years, and that applies to the export too.",
     "Rebuild only the surveys still in use. Most institutions find a large share of old surveys are closed for good.",
     "Test new surveys with a screen reader and a keyboard before launch, whatever the vendor's statement says.",
     "Update links in course pages, emails and intranet before you switch off the old surveys."])}
<h2>Pick by the survey, not the institution</h2>
<p>Large organisations rarely need one tool for everything. Split surveys by what they hold and who reads the results:</p>
{ul(["<b>Research with personal or sensitive data:</b> the tool your ethics board and data protection officer approve, often LimeSurvey self-hosted or a Qualtrics campus licence.",
     "<b>Student and staff experience surveys:</b> a tool with good reporting and the right data region, such as SmartSurvey or LimeSurvey Cloud.",
     "<b>Event sign-ups, room bookings and simple feedback:</b> a quick form builder a department can run itself, where storage rules allow it.",
     "<b>Public consultations:</b> a tool with a published accessibility statement and a region your legal team accepts."])}
<p>Two or three tools with clear rules about which survey goes where are often cheaper and easier for staff than one platform stretched to cover every case.</p>

<h2>Verdict</h2>
<p>For institutions that need data in their own country, LimeSurvey is the strongest Webropol alternative, self-hosted or in its cloud with Finland, Germany or the UK as the data country. SmartSurvey suits UK buyers who want UK storage, Qualtrics suits research-heavy universities with a campus licence, and SurveyMonkey or QuestionPro suit teams wanting something quick to learn. Haikuform fits departmental forms where EEA storage isn't required.</p>
'''
    faq = [
     ("What is the best Webropol alternative?", "LimeSurvey for institutions that need data kept on their own servers or in Europe. SmartSurvey for UK organisations that want UK storage. Qualtrics for research-heavy universities."),
     ("How much does Webropol cost?", f"Its UK G-Cloud listing shows £395 per licence per year, with education discounts, checked {C}. Capterra lists the price as 'contact vendor'."),
     ("Where does Webropol store data?", "In the EEA, according to its listing."),
     ("Where does LimeSurvey Cloud store data?", "In the country you choose when you create your survey site: Australia, Canada, Finland, Germany, Singapore, the UK or the USA, per its help centre. An existing site can't be moved."),
     ("Is LimeSurvey free?", "The Community Edition is free to host yourself. LimeSurvey's hosted cloud starts at $39 a month."),
     ("Which survey tools export to SPSS?", "Webropol, LimeSurvey and Qualtrics do. Haikuform exports CSV, Excel and PDF, which SPSS can import."),
     ("Can Haikuform store data in the EU?", "Data is stored in Sydney by default. Business customers can choose another region when they create a workspace; confirm the region you need with us before you rely on it."),
     ("Is SmartSurvey a UK company?", "Yes, it's UK based and stores data in the UK. Its prices exclude VAT."),
    ]
    alt_page("webropol-alternatives", "6 Webropol alternatives for universities and public bodies (2026) | Haikuform",
      "Webropol alternatives compared on data storage, accessibility, research features and price: LimeSurvey, SmartSurvey, Qualtrics, SurveyMonkey, QuestionPro and Haikuform, checked December 2026.",
      "The best Webropol alternatives in 2026", "Start with where the data lives, then compare features and price.",
      "The best Webropol alternative for institutions that must keep data in Europe is LimeSurvey, which you can host yourself or use in its cloud. SmartSurvey suits UK buyers who want UK storage, and Qualtrics suits research-heavy universities. Webropol's UK G-Cloud listing shows £395 per licence a year with EEA data storage.",
      body, faq, items=["LimeSurvey", "SmartSurvey", "Qualtrics", "SurveyMonkey", "QuestionPro", "Haikuform"],
      related=(f"{BASE}/smartsurvey-alternatives", f"{BASE}/qualtrics-alternatives", f"{BASE}/limesurvey-alternatives", "best-free-form-builders"),
      lede_scene=figure(check))
