from xcommon import *

def tl(path, name): return f'<a href="/templates/{path}">{name}</a>'

def build():
    embed = figure(scene_site_embed("popup", "A client's quote form, branded as the client's own, opening as a popup on their site.", "Planning a project? Tell us about it.", "What do you need help with?", ("A new website", "More leads", "A rebrand")))
    route = figure(scene_route("Client brief: Northwind Coffee", [("Service", "Website redesign"), ("Budget", "$10k to $20k"), ("Launch", "March"), ("Files", "Logo, brand guide")],
        [("chat", "Slack", "#client-northwind"), ("grid", "Google Drive", "Brief and files"), ("users", "HubSpot", "Deal updated")],
        cap="An onboarding brief arrives with files attached and reaches the account team, the shared drive and the CRM at once."))
    bars = figure(scene_bars("Cost a month for 10 client workspaces", [("Haikuform Agency, yearly", 119, "$119", True), ("Haikuform Agency, monthly", 149, "$149", False), ("10 separate Starter accounts", 150, "$150", False)],
        "Bar chart comparing the Agency plan with buying ten separate Starter accounts", note=f"Haikuform prices from our pricing page, {C}. Starter at $15 a month billed yearly."))
    uses = table(["Job", "Form", "Template"], [
        ("<b>Win new clients</b>", "Discovery call booking and project enquiry", tl("agencies-freelancers/agency-discovery-call-booking-form", "Discovery call booking")),
        ("<b>Price the work</b>", "Website or campaign quote request", tl("sales-quotes/website-design-quote-form", "Website design quote")),
        ("<b>Start projects well</b>", "Client onboarding questionnaire with file uploads", tl("agencies-freelancers/agency-client-onboarding-form", "Agency client onboarding")),
        ("<b>Collect briefs</b>", "Creative, website, social and SEO briefs", tl("agencies-freelancers/creative-campaign-brief-form", "Creative campaign brief")),
        ("<b>Get approvals</b>", "Content approval and change requests", tl("agencies-freelancers/client-content-approval-form", "Client content approval")),
        ("<b>Run client campaigns</b>", "Lead forms, quizzes and landing pages for clients", tl("lead-generation/lead-capture-form", "Lead capture form")),
        ("<b>Check satisfaction</b>", "Project feedback and testimonials", tl("agencies-freelancers/agency-project-feedback-survey", "Agency project feedback")),
    ], hl=-1)
    body = f'''<h2>Two kinds of forms every agency needs</h2>
<p>Agencies use forms in two places. The first is inside the agency: winning clients, onboarding them, collecting briefs, getting approvals and asking for feedback. The second is for clients: lead forms, quizzes, surveys and booking forms that the agency builds and runs as part of a campaign or website. Most form builders handle the first well. The second is where agencies run into trouble, with one account per client, mixed-up branding and nowhere to give clients their own login.</p>
<p>Haikuform handles both. Your own forms live in your workspace. Each client gets a separate client workspace with their own forms, responses, branding and, if you want, their own login.</p>
{uses}
<h2>Client workspaces on one plan</h2>
<p>The Agency plan includes your own workspace plus 10 client workspaces, with more at $9 each a month. Each client workspace keeps that client's forms, responses, integrations and team separate, so a CRM connection for one client never sends leads to another. You switch between clients from one account and one bill.</p>
{bars}
<p>Responses are shared across all workspaces, 150,000 a month within fair use, so a busy client and a quiet one balance out. Full plan details, including storage, emails and AI credits, are on the <a href='/pricing'>pricing page</a>.</p>
<h2>White-label forms your clients can call their own</h2>
<p>Agency forms should look like the client's, not like yours or ours. With full white-label, you can remove every Haikuform mark from forms, emails and the client's login, publish forms on the client's own domain, and send confirmation emails through the client's own mail server with a custom SMTP sender. A shared brand kit saves each client's logo, colours and fonts, so new forms start on-brand.</p>
{embed}
<p>Embed client forms inline, as popups, slide-ins, side tabs or buttons, with delay, scroll and exit-intent triggers. If the client's site runs on WordPress, the WordPress plugin adds forms with a block or shortcode.</p>
<h2>Give clients their own login</h2>
<p>Client logins let clients see their own responses and reports without seeing your other clients or your agency workspace. You decide what each client can do, from read-only reports to editing their own forms. That means fewer "can you send me last month's leads?" emails, and clients see the value of your work whenever they log in.</p>
<h2>Onboard clients without the email chase</h2>
<p>A good onboarding form replaces the first two weeks of back-and-forth. Ask for goals, audience, competitors and access details in one questionnaire, with file uploads for logos and brand guides. Save and resume lets busy clients finish later. When they submit, the brief goes to your project channel, your shared drive and your CRM in one step.</p>
{route}
<p>For detailed questions, see our <a href="/guides/client-onboarding-questionnaire">client onboarding questionnaire</a> guide and <a href="/guides/client-intake-questionnaire">client intake questionnaire</a> guide.</p>
<h2>Run lead generation for clients</h2>
<p>Lead generation is where agencies earn their retainer, and the form is often the weakest part of a campaign. Haikuform gives you multi-step lead forms with scoring, calculator fields for instant estimates, and hidden fields that capture UTM source, campaign and ad, so every lead can be traced back to the spend that brought it. On Pro and above, A/B tests let you prove which version of a form brings more leads, and per-question drop-off shows where people give up.</p>
<p>Leads go where each client wants them: Google Sheets, Slack, Microsoft Teams or webhooks on any plan; HubSpot, Mailchimp, Airtable or Notion from Starter; and Salesforce, Zoho CRM or Pipedrive from Pro. Every plan can take payments through Stripe, Razorpay or PayPal, with a 0% Haikuform fee.</p>
<h2>Form setups by type of agency</h2>
{table(["Agency type", "Forms you'll run for clients", "What matters most"], [
    ("<b>Web design and development</b>", "Contact, quote and booking forms on client sites", "Embeds, WordPress plugin, custom domains, spam blocking"),
    ("<b>Performance marketing</b>", "Multi-step ad funnels, lead quizzes, calculators", "Lead scoring, A/B tests, UTM capture, CRM sync"),
    ("<b>SEO and content</b>", "Gated content, newsletter sign-ups, audit requests", "Short forms, Mailchimp and HubSpot, drop-off tracking"),
    ("<b>Social media</b>", "Contests, polls, event sign-ups, link-in-bio forms", "Phone-first design, QR codes, quick polls"),
    ("<b>Research and CX</b>", "Customer surveys, NPS, product research", "Matrix and ranking questions, cross-tabs, AI summaries, shareable reports"),
    ("<b>Recruitment marketing</b>", "Job applications and candidate screening", "File uploads, scoring, approval steps"),
], hl=-1)}
<h2>Charge for forms as a service</h2>
<p>Forms are easy to undervalue because they're quick to build. But a lead form that lifts a client's conversion rate is worth far more than the hour it took. Many agencies include form building and optimisation in a monthly retainer, with a report on leads, completion rate and drop-off each month. Because every client workspace has its own analytics, you can show each client exactly what changed after you tested a new first question or added a calculator. With client logins, they can see it for themselves at any time.</p>
<p>When a client leaves, you can hand over their workspace's forms and data cleanly, because nothing is mixed with other clients. That makes offboarding professional and keeps your reputation intact.</p>
<h2>Approvals, changes and feedback</h2>
<p>Use forms to make client sign-off clear. A content approval form records who approved what and when. A change request form turns "a few small tweaks" into a list you can estimate. Approval steps send a submission to the right person before it moves on. At the end of a project, a short feedback survey and a testimonial request turn happy clients into case studies.</p>
<h2>Reports clients actually read</h2>
<p>Shareable results reports let you send a client a link to live charts instead of a spreadsheet. AI summaries pick out themes from open answers, which helps with client surveys and research projects. Export to CSV, Excel or PDF when a client wants the raw data.</p>
<h2>Freelancers and small studios</h2>
<p>Not every agency needs client workspaces on day one. A freelancer with two or three clients can start on Starter, which removes the Haikuform badge, adds a custom domain and three seats, and connects to HubSpot, Mailchimp, Airtable and Notion. Pro adds ten seats, Salesforce, Zoho CRM and Pipedrive, A/B tests and AI insights. Use folders to keep each client's forms apart, then move to the Agency plan when you want separate workspaces, client logins and full white-label. Your forms and responses come with you.</p>
<h2>Who has access to what</h2>
<p>Agencies handle many clients' data, so access matters. Roles and per-member permissions decide which team members can see which client workspaces. The audit log and SAML SSO are available on Business and above for agencies with stricter clients. Haikuform runs on Supabase and Vercel infrastructure that holds SOC 2 Type 2 reports; Haikuform does not yet have its own SOC 2 report, so check with clients who require one.</p>
<h2>How agencies get started</h2>
{ol(["<b>Set up your own workspace</b> with a discovery call form and an onboarding questionnaire from the templates above.",
     "<b>Create a client workspace</b> for each active client, and add their brand kit.",
     "<b>Rebuild or import their forms.</b> Haikuform imports from Google Forms, Typeform and more.",
     "<b>Connect each client's tools</b> inside their own workspace.",
     "<b>Invite the client</b> with a client login when you're ready."])}
<p>Start on Free to try the builder. Starter and Pro work well for agencies with a few clients who don't need separate workspaces. Move to Agency when you want client workspaces, client logins and full white-label.</p>
{HK_PLANS}'''
    faq = [("What is the best form builder for agencies?", "Look for separate client workspaces, white-label forms on client domains, client logins, CRM integrations per client and pricing that doesn't charge per client account. Haikuform's Agency plan includes all of these."),
           ("How much does Haikuform cost for agencies?", "The Agency plan is $119 a month billed yearly or $149 monthly, with your own workspace plus 10 client workspaces. Extra client workspaces are $9 each a month."),
           ("Can I remove Haikuform branding for clients?", "Yes. Starter removes the badge from forms. The Agency plan adds full white-label, including emails, custom domains and client logins."),
           ("Can clients see their own responses?", "Yes. On the Agency plan, client logins let each client see their own responses and reports, with permissions you set."),
           ("Can I move client forms from another tool?", "Yes. Haikuform imports forms from Google Forms, Typeform and other tools, and you can rebuild any form from 900+ templates or with the AI form builder.")]
    xpage("/industries/agencies", ("Industries", "/industries"), "Form builder for marketing agencies: client workspaces and white-label | Haikuform",
          "Haikuform for agencies: client workspaces, full white-label, client logins and lead forms for every client on one plan. Onboarding, briefs, approvals and reports included.",
          "Forms for marketing agencies", "Run your agency's forms and every client's forms from one account, each client in their own branded workspace with their own login.",
          "Agencies need two kinds of forms: their own (enquiries, onboarding, briefs, approvals, feedback) and their clients' (lead forms, quizzes, surveys). Haikuform's Agency plan covers both, with 10 client workspaces, full white-label on client domains and client logins for $119 a month billed yearly.",
          body, faq, "Industries", related=["/industries/coaches", "/lead-generation-form-template", ("/guides/client-onboarding-questionnaire", "Client onboarding questionnaire", "What to ask new clients before a project starts."), ("/industries/professional-services", "Professional services", "Forms for consultants and firms.")])
