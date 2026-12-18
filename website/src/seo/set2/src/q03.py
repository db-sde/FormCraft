from xcommon import *

HF = src("Heyflow's pricing page", "https://heyflow.com/pricing")

def build():
    bars = figure(scene_bars("Responses included each month", [("Heyflow Starter, EUR 19", 50, "50", False), ("Heyflow Growth, EUR 89", 250, "250", False), ("Heyflow Scale, EUR 239", 1000, "1,000", False), ("Haikuform Starter, $15", 10000, "Fair use 10,000", True)],
        "Bar chart of monthly responses: Heyflow Starter 50, Growth 250, Scale 1,000; Haikuform Starter fair use of 10,000", note=f"Heyflow prices in euros before VAT; Haikuform price billed yearly. Checked {C}."))
    funnel = figure(scene_phone_custom([
        q(1, "What kind of solar setup are you after?", opts("Home rooftop", "Business", "Not sure yet", pick=0)),
        q(2, "Roughly how much is your monthly power bill?", opts("Under $100", "$100 to $250", "Over $250", pick=1)),
        q(3, "Where's the property?", field("Pune, 411045")),
        done("You qualify for a free site visit", "Pick a time on the next screen."),
    ], "A multi-step lead funnel on a phone: setup type, bill size, location, then a booking", "A paid-ad lead funnel built in Haikuform: three quick questions, then a booking for qualified leads."))
    glance = table(["", "Haikuform", "Heyflow"], [
        ("<b>Built for</b>", "Forms, surveys, quizzes and lead forms", "Multi-step lead funnels for paid ads"),
        ("<b>Free plan</b>", "Yes, fair use 5,000 responses a month", "No, 14-day trial"),
        ("<b>Entry price</b>", "$15 a month, billed yearly", "EUR 19 a month, 50 responses"),
        ("<b>Mid plan</b>", "$39 a month (Pro), 10 seats", "EUR 89 a month (Growth), 250 responses, 2 seats"),
        ("<b>Higher plan</b>", "$69 a month (Business), unlimited seats", "EUR 239 a month (Scale), 1,000 responses, 4 seats"),
        ("<b>Remove branding</b>", "From Starter", "From Growth"),
        ("<b>Payments</b>", "Every plan, 0% Haikuform fee", "From Growth"),
        ("<b>A/B tests</b>", "Pro", "Scale"),
        ("<b>Webhooks</b>", "Every plan", "Scale"),
        ("<b>Bookings in the form</b>", "Built in, every plan", "Through scheduling integrations"),
    ], caption=f"Heyflow figures from {HF}, in euros before VAT, checked {C}. Heyflow says yearly billing saves up to 34%.")
    body = f'''<h2>Haikuform and Heyflow at a glance</h2>
<p>Heyflow is built for one job: turning paid-ad clicks into leads with multi-step funnels. It's popular with teams running ads for solar, insurance, recruiting and home services, where a few quick questions beat a long contact form. Haikuform is a general form builder that does lead funnels too, alongside surveys, quizzes, bookings, applications and order forms.</p>
{glance}
{wins("Heyflow", "A tool designed around ad funnels, with landing-page-style flows, tracking for ad platforms and a team that focuses on performance marketers. If your whole business runs on paid lead generation and you need its specific ad-tracking features, it was made for you.", "Response allowances that don't punish growth, a free plan, payments, webhooks and bookings on every plan, and one tool for lead funnels and everything else your team collects, from customer feedback to job applications.")}
<h2>The real cost: price per response</h2>
<p>Heyflow prices by responses. On {C} its pricing page listed Starter at EUR 19 a month for 50 responses, Growth at EUR 89 for 250 and Scale at EUR 239 for 1,000, all before VAT. That's simple to understand, but it means your bill rises with your success. A campaign that works well can push you to the next plan within a month.</p>
{bars}
<p>Worked out per response, Growth comes to about EUR 0.36 for each of its 250 responses, and Scale to about EUR 0.24. Haikuform doesn't count responses on any plan: Starter at $15 a month, billed yearly, has fair use of 10,000 responses a month, and Pro at $39 has fair use of 25,000. Above fair use, responses are still saved and delivered.</p>
<p>If you run ads, that difference changes behaviour. With a per-response tool, teams sometimes hold back on testing new campaigns or switch off forms to stay under a cap. Without one, you can test freely and judge each campaign on cost per lead, not on how many responses you have left.</p>
<h2>Building a lead funnel in Haikuform</h2>
<p>A good ad funnel asks the easy questions first, qualifies the lead on the way and only asks for contact details once the person has invested a few taps. Haikuform's one-question-at-a-time style is built for exactly that.</p>
{funnel}
{ol(["<b>Start with a picture-choice question</b> the person can answer in one tap, such as the kind of project or product.",
     "<b>Qualify with two or three questions</b> on budget, timing or location. Use jump rules so people outside your area or budget skip to a polite ending.",
     "<b>Score the lead</b> with variables and formulas, and route high scores to a booking step so they can pick a call time straight away.",
     "<b>Ask for contact details last,</b> with email and phone validation, and optional email or phone OTP verification to cut fake leads.",
     "<b>Track the source</b> with hidden fields and UTM parameters, so every lead carries its campaign, ad set and keyword into your CRM.",
     "<b>Send the lead where it's needed:</b> Google Sheets, Slack and webhooks on every plan, HubSpot from Starter, Salesforce, Zoho CRM and Pipedrive from Pro."])}
<p>For a deeper walkthrough, see our guides on <a href="/guides/lead-qualification-questions">lead qualification questions</a> and <a href="/guides/lead-generation-form-examples">lead generation form examples</a>.</p>
<h2>Testing and tracking</h2>
<p>Heyflow includes A/B tests on its Scale plan. Haikuform includes A/B tests from Pro, plus drop-off per question on every plan, so you can see exactly which question loses people. Pro also adds cross-tabs with significance tests, which answer questions like "do leads from Google convert better than leads from Meta?" using your own data.</p>
<p>If your campaigns depend on specific ad-platform tracking inside the funnel, compare the exact tracking setup each tool supports before you move a live campaign. Tracking setups are where switching causes the most surprises, so run a test campaign with a small budget first.</p>
<h2>What makes an ad funnel convert</h2>
<p>Whichever tool you use, the same habits separate funnels that convert from funnels that leak. Most people arriving from an ad are on a phone, half-interested and a tap away from leaving, so every screen has to earn the next one.</p>
{ul(["<b>Match the ad.</b> The first question should continue the promise in the ad. If the ad says \"see if your roof suits solar\", the first screen asks about the roof, not for an email address.",
     "<b>Keep each screen to one decision.</b> Big tap targets, three to five options, and no scrolling on a phone.",
     "<b>Put effort last.</b> Typing is harder than tapping, so free-text and contact fields go at the end, once people have invested.",
     "<b>Show progress.</b> A progress bar tells people the end is near. Funnels of five to eight steps are common; more than that needs a good reason.",
     "<b>Say what happens next.</b> The ending should tell people when you'll call, or let them book a time straight away.",
     "<b>Load fast.</b> Every second of loading loses people who clicked from a feed. Test the funnel on mobile data, not office Wi-Fi."])}
<h2>Lead quality, not just lead count</h2>
<p>Cheap leads are only cheap if they're real. Paid traffic brings fake numbers, typos and bots, and a sales team that calls bad numbers all day soon stops trusting the funnel. Haikuform has email and phone validation, optional email or phone OTP verification so people confirm a code before they submit, CAPTCHA and duplicate blocking, and AI lead scores on Pro that rank each lead by how well it matches what you're looking for.</p>
<p>The trade-off is friction: every check you add stops some genuine people too. A sensible approach is to validate everything, verify phone numbers only where your team calls every lead, and use scoring to decide who gets called first rather than who gets dropped.</p>
<h2>Advice by industry</h2>
<h3>Solar and home improvement</h3>
<p>Ask about property type, ownership and location early, because renters and out-of-area leads can't buy. Use a photo upload for roofs or rooms only after qualification, and offer a site-visit booking to qualified leads. Our <a href="/industries/home-services">home services page</a> covers quote forms in more detail.</p>
<h3>Insurance and financial services</h3>
<p>Keep the funnel about needs and timing, and save sensitive details for a conversation with a licensed adviser. Say clearly on the form who will contact the person and why.</p>
<h3>Recruiting</h3>
<p>For high-volume roles, a short funnel that checks location, availability and right to work, then lets the candidate book an interview slot, often beats a long application form. See our <a href="/guides/job-application-form-template">job application form guide</a>.</p>
<h3>Agencies</h3>
<p>If you build funnels for clients, response caps make pricing your own services harder, because a successful campaign raises your tool bill. Haikuform's <a href="/industries/agencies">Agency plan</a> shares 150,000 responses a month across your own workspace and 10 client workspaces, within fair use.</p>
<h2>Seats and teams</h2>
<p>Heyflow's pricing page listed 1 seat on Starter, 2 on Growth and 4 on Scale. Haikuform includes 3 seats on Starter, 10 on Pro and unlimited on Business. Agencies running funnels for several clients can use Haikuform's Agency plan, with a workspace and logins for each client and full white-label.</p>
{HK_PLANS}
<h2>Which one should you pick?</h2>
{ul(["<b>Pick Heyflow</b> if paid-ad funnels are your whole business, you rely on its ad-tracking features, and your volume fits its response tiers.",
     "<b>Pick Haikuform</b> if you want lead funnels without per-response pricing, a free plan to start, payments and bookings in the same form, and one tool for every other form your business runs.",
     "<b>Test before you switch</b> a live campaign: rebuild one funnel in Haikuform, run it alongside the original for a week and compare cost per qualified lead."])}
<h2>Moving a funnel from Heyflow to Haikuform</h2>
{ol(["<b>Export your leads</b> and note every integration and tracking setting on the Heyflow funnel.",
     "<b>Rebuild the funnel</b> question by question, or paste the questions into the <a href='/ai-form-builder'>AI form builder</a> and adjust.",
     "<b>Recreate the logic:</b> jump rules for disqualifying answers, scores for qualified leads and a booking step for the best ones.",
     "<b>Add hidden fields</b> for UTM parameters and check they reach your CRM.",
     "<b>Run both funnels</b> side by side on a small budget before you move the main campaign."])}'''
    faq = [("Is Heyflow a form builder?", "Heyflow describes itself as a funnel builder. Its flows are multi-step forms designed to turn ad traffic into leads."),
           ("Does Heyflow have a free plan?", f"No. On {C} its pricing page offered a 14-day trial, with paid plans from EUR 19 a month before VAT."),
           ("Can Haikuform build multi-step lead funnels?", "Yes. One-question-at-a-time forms with jump rules, scoring, hidden fields for UTM parameters and a booking step for qualified leads work on every plan."),
           ("Which is cheaper for 1,000 leads a month?", f"On {C}, Heyflow's Scale plan with 1,000 responses was EUR 239 a month before VAT. Haikuform's Starter is $15 a month, billed yearly, with fair use of 10,000 responses a month."),
           ("Can I see where people drop out of a funnel?", "Yes. Haikuform shows drop-off for each question on every plan, and Pro adds A/B tests to compare versions.")]
    xpage("/compare/heyflow", ("Compare", "/compare"), "Haikuform vs Heyflow: lead funnels without response caps",
          "Compare Haikuform and Heyflow on price per response, free plans, payments, A/B tests and lead funnels. Prices from Heyflow's site, checked 12 December 2026.",
          "Haikuform vs Heyflow", "Heyflow is a funnel builder for paid ads, priced by responses. Haikuform builds the same kind of multi-step lead funnel, without counting responses.",
          "Choose Heyflow if paid-ad funnels are your whole business and you need its ad-tracking features. Choose Haikuform if you want multi-step lead funnels without per-response pricing (Heyflow's Growth plan is EUR 89 a month for 250 responses), a free plan, and payments, webhooks and bookings on every plan.",
          body, faq, "Comparison", related=["/lead-generation-form-template", "/industries/home-services", ("/guides/heyflow-alternatives", "Heyflow alternatives", "Lead funnel builders without small response caps.")])
