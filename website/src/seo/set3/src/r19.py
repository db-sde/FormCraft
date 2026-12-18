from ycommon import *

def build():
    route = scene_route("Demo request", [
        ("Work email", "maya@northwind.co"), ("Team size", "11 to 50"),
        ("utm_source", "linkedin"), ("utm_medium", "paid_social"), ("utm_campaign", "q1_demo_push")],
        [("grid", "Google Sheets", "Row with campaign columns"), ("chat", "CRM", "Lead source: linkedin / paid_social"), ("mail", "Email alert", "New demo lead from q1_demo_push")],
        cap="The visitor never sees the three UTM fields. They're read from the link and saved with the answers.")

    bars = scene_bars("Leads by campaign, one month (example)", [
        ("q1_demo_push", 100, "46 leads", True), ("newsletter_jan", 61, "28 leads", False),
        ("google_brand", 43, "20 leads", False), ("(no UTM)", 24, "11 leads", False)],
        "Example chart of leads by campaign: q1_demo_push 46, newsletter_jan 28, google_brand 20, no UTM 11",
        note="Example figures to show the report you get. Not real data.")

    body = f'''
<h2>What UTM tracking in forms means</h2>
<p>UTM parameters are the tags you add to the end of a link, such as <code>?utm_source=linkedin&amp;utm_medium=paid_social&amp;utm_campaign=q1_demo_push</code>. Analytics tools like Google Analytics read them to report which campaigns brought visitors. UTM tracking in forms goes one step further: it saves those tags with each form response, so you know which campaign brought each lead, sign-up or order, not just each visit.</p>
<p>That matters because analytics tells you about traffic, and your form tells you about people. When a sales rep opens a new lead in the CRM, they can see that it came from the January newsletter, and when you review spend, you can count leads and revenue by campaign rather than guess.</p>
{figure(route)}

<h2>The five UTM parameters</h2>
{table(["Parameter", "What it records", "Example"], [
  ("utm_source", "Where the visitor came from", "linkedin, google, newsletter"),
  ("utm_medium", "The type of channel", "paid_social, cpc, email"),
  ("utm_campaign", "The campaign name", "q1_demo_push, spring_sale"),
  ("utm_term", "The paid keyword, mostly for search ads", "online+form+builder"),
  ("utm_content", "Which ad or link was clicked", "video_ad_a, footer_link"),
], caption="Source, medium and campaign are the ones most teams use on every link.")}

<h2>How it works: hidden fields</h2>
<p>Most form builders capture UTMs with hidden fields. A hidden field is a question the visitor never sees. When someone opens your form from a link that carries UTM tags, the form reads each tag from the address and fills the matching hidden field. When they submit, the values are saved with their answers and sent wherever your answers go. Our glossary entry on <a href="/glossary/hidden-fields">hidden fields</a> explains them in more detail.</p>
{ol(["<b>Add hidden fields</b> named exactly like your tags: utm_source, utm_medium, utm_campaign, and utm_term and utm_content if you use them.",
     "<b>Tag your links</b> in ads, emails and posts with the same names.",
     "<b>Send a test</b> by opening the form from a tagged link and submitting it.",
     "<b>Check the response</b> shows the tags, then check they reached your Sheet or CRM.",
     "<b>Map the fields</b> to lead source fields in your CRM so reports can use them."])}

<h2>Setting it up in Haikuform</h2>
<p>Haikuform has hidden fields, UTM capture and prefill from the link as part of its logic features, which come with the Free plan. Add a hidden field for each tag you use, named exactly like the tag, and Haikuform fills it from the link. You can add your own hidden fields too, such as a referral code, a partner ID or a customer ID, and prefill visible questions from the link so people don't retype what you already know. The values arrive with each response in Google Sheets, your CRM (HubSpot on Starter; Salesforce, Zoho CRM and Pipedrive on Pro), signed webhooks, n8n and the REST API.</p>
{callout("Tip", "Hidden field values are saved like any other answer, so you can filter the response table by campaign and save that view for weekly checks.")}

<h2>UTM tracking in other form tools</h2>
{table(["Tool", "How UTMs are captured", "Plan"], [
  ("Typeform", "Hidden fields filled from the link", "Check your plan"),
  ("Jotform", "Hidden fields or a UTM widget", "All plans"),
  ("Tally", "Hidden fields filled from the link", "Free"),
  ("Google Forms", "No hidden fields; a prefilled link to a visible question is the workaround", "Free"),
  ("WPForms", "Hidden fields with smart tags; some tracking on paid plans", "Varies by plan"),
  ("Haikuform", "UTM capture, hidden fields and prefill", "Free"),
], hl=-1, caption=f"From each company's help pages, checked {C}. Plans change, so check before you rely on one.")}

<h2>The Google Forms workaround</h2>
<p>Google Forms has no hidden fields. The usual workaround is to add a short-answer question such as "Campaign", get a prefilled link from the form's menu with a value in that question, and use a different prefilled link in each campaign. It works, but the visitor can see and change the value, you must make a new link for every campaign, and nothing reads real UTM tags from your ads. If tracking matters, a tool with hidden fields is far less work. Our <a href="/guides/google-forms-alternatives">Google Forms alternatives</a> guide covers tools that have them.</p>

<h2>Forms embedded on your website</h2>
<p>This is where most UTM setups break. Your ad link points to your website page, such as <code>yoursite.com/demo?utm_source=linkedin</code>, and the form is embedded on that page. The tags are in the page's address, not the form's, so the form may never see them. Check how your tool handles it:</p>
{ul(["<b>Pass-through embeds.</b> Some embed codes copy the page's tags into the form for you; others need a setting or a line of script. Whatever tool you use, open the page from a tagged link, submit a test and check the response before you launch.",
     "<b>Visitors who browse first.</b> If someone lands on your home page from an ad, then clicks to the contact page, the tags are gone from the address. To keep them, store the first tags in a cookie or local storage and pass them to the form. Your developer can do this with a few lines of script.",
     "<b>Popups and slide-ins.</b> Test them separately; they load at a different time from the page."])}

<h2>First touch or last touch</h2>
<p>A visitor might find you from a LinkedIn ad, leave, come back from a newsletter and fill in the form. Which campaign gets the credit? Saving the tags in the link they used to reach the form records the last touch, here the newsletter. Saving the tags from their first visit, using a cookie, records the first touch, the LinkedIn ad. Many teams save both, in fields such as first_utm_source and last_utm_source, because first touch shows what finds new people and last touch shows what moves them to act.</p>
{table(["Model", "Credits", "Good for"], [
  ("Last touch", "The campaign just before the form", "Seeing what triggers action"),
  ("First touch", "The campaign that brought them first", "Seeing what finds new people"),
  ("Both saved", "Both campaigns, in separate fields", "Fair reporting across channels"),
], caption="You don't need special software to start: two sets of hidden fields will do.")}

<h2>Reading the results</h2>
<p>Once tags arrive with every response, you can count leads by campaign, compare channels and, if you pass the tags to your CRM, follow each lead through to a sale. The question to answer is not which campaign brings the most visits, but which brings the most qualified leads and customers for the money.</p>
{figure(bars)}
<p>Watch the "no UTM" group. Some is real direct traffic, but a large share usually means links somewhere aren't tagged, such as a bio link or an email signature.</p>

<h2>Beyond UTMs: other values worth capturing</h2>
<p>The same hidden-field method can save other values from the link. These help sales and finance as much as marketing:</p>
{table(["Field", "Where the value comes from", "Why it helps"], [
  ("gclid, fbclid, li_fat_id", "Added to links by Google, Meta and LinkedIn ads", "Lets your ad team match leads back to ad clicks"),
  ("ref or partner_id", "Your referral or partner links", "Pays partners for the leads they send"),
  ("customer_id", "Links in emails to existing customers", "Matches survey answers to accounts without asking"),
  ("page", "The page the form was embedded on", "Shows which pages turn visitors into leads"),
  ("variant", "Your A/B test link", "Compares two versions of a landing page"),
], caption="Name each hidden field exactly like the value in the link.")}
<p>Only capture what someone will use. Every extra field is one more thing to map, test and explain in your privacy notice.</p>

<h2>Offline campaigns: QR codes, events and print</h2>
<p>UTMs work offline too. Put a tagged link in the QR code on a flyer, a trade show banner or a product box, with a medium such as print or event and a campaign named for the piece, such as expo_mumbai_2026. Each QR code then shows up as its own campaign in your form results. Use a separate code for each placement you want to compare, and keep the link short so the code stays easy to scan. At a stand, a <a href="/templates/lead-generation/trade-show-lead-capture-form">trade show lead form</a> in kiosk mode on a tablet can carry the event's tags in its link, so every visitor you sign up is counted against the event.</p>

<h2>Naming rules that keep reports clean</h2>
{ul(["<b>Use lower case everywhere.</b> LinkedIn and linkedin show as two sources in most reports.",
     "<b>Use underscores, not spaces.</b> Spaces turn into %20 and break reports.",
     "<b>Keep a shared list</b> of approved sources and mediums in a sheet, so everyone tags the same way.",
     "<b>Put the date or quarter in campaign names</b>, such as q1_demo_push.",
     "<b>Never tag internal links</b> on your own site; it overwrites the real source in analytics."])}

<h2>Privacy and consent</h2>
<p>UTM tags describe the link, not the person, so on their own they're not personal data. Once you save them with a name and email, they become part of that person's record. Mention in your privacy notice that you record how people found you. If you store first-touch tags in a cookie, treat it like any other marketing cookie under your cookie consent rules in places that require it, such as the EU, the UK and, for some uses, India under the DPDP Act.</p>

<h2>Mistakes to avoid</h2>
{ul(["<b>Field names that don't match the tags.</b> utmSource will not fill from utm_source.",
     "<b>Testing only the form link.</b> Test from the real ad or email, through your website.",
     "<b>Losing tags on redirects.</b> Some link shorteners and redirects drop the tags. Test the final address.",
     "<b>Forgetting the CRM mapping.</b> Tags that stop at the Sheet never reach your sales reports.",
     "<b>Tagging everything differently.</b> Without naming rules, reports split into dozens of near-duplicate rows."])}

<h2>Our advice</h2>
<p>Start with source, medium and campaign on every link, capture them in hidden fields, and pass them to your CRM. Add first-touch fields once that's working. Pick a form tool that captures tags on its free plan, and test your embeds before launch. For the form itself, see our <a href="/lead-capture-form">lead capture form</a> guide.</p>
'''
    faq = [
     ("What is UTM tracking in a form?", "Saving the UTM tags from the link someone used to reach your form with their response, so you know which campaign brought each lead."),
     ("How do I capture UTM parameters in a form?", "Add hidden fields named utm_source, utm_medium and utm_campaign. The form fills them from the link and saves them with the answers."),
     ("Can Google Forms capture UTM parameters?", "Not directly. It has no hidden fields. The workaround is a prefilled link to a visible question, with a different link for each campaign."),
     ("Why are my UTM fields empty?", "Usually because the form is embedded and the tags are on the page address, the visitor browsed to another page first, a redirect dropped the tags, or the field names don't match."),
     ("Should I use first touch or last touch?", "Save both if you can. First touch shows what finds new people; last touch shows what makes them act."),
     ("Are UTM parameters personal data?", "Not on their own. Once saved with a name or email they're part of that person's record, so cover them in your privacy notice."),
     ("Which form builders support UTM tracking for free?", f"Tally and Haikuform capture tags in hidden fields on free plans, and Jotform and Typeform support hidden fields too (checked {C}). Check each plan's response limits."),
     ("Can I send UTM data to my CRM?", "Yes. Map the hidden fields to lead source fields in HubSpot, Salesforce, Zoho CRM or Pipedrive so reports show campaign by lead."),
     ("What other hidden fields are useful?", "Referral codes, partner IDs, customer IDs, the page the form was on and the gclid or other ad click IDs if your ad team uses them."),
     ("Do UTM tags work in QR codes?", "Yes. Put the tagged link in the QR code, with a medium such as print and a campaign for the flyer or event."),
    ]
    ypage(f"{BASE}/utm-tracking-forms", G, "UTM Tracking in Forms: Capture Campaign Data With Hidden Fields | Haikuform",
      "How to capture UTM parameters in your forms with hidden fields, fix empty UTM fields on embeds, choose first or last touch, and pass campaign data to your CRM.",
      "UTM tracking in forms: how to see which campaign brought each lead",
      "Your analytics counts visits. Your form can tell you which campaign brought each lead. Here's how to set it up, and the mistakes that break it.",
      "To track UTMs in a form, add hidden fields named utm_source, utm_medium and utm_campaign. When someone opens the form from a tagged link, the form fills those fields from the address and saves them with the answers. If the form is embedded, make sure the embed passes the page's tags to the form. Send the fields to your CRM so you can count leads by campaign.",
      body, faq, "Guide", related=("/lead-capture-form", "lead-generation-form-examples", "demo-request-form", ("/glossary/hidden-fields", "Hidden fields", "What hidden fields are and how to use them.")),
      lede_scene=figure(route))
