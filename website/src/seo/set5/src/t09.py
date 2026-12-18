from vcommon import *

def build():
    route = scene_route("Design request", [("Team", "Marketing"), ("Asset", "Launch banner"), ("Due", "20 January")],
        [("✅", "ClickUp", "Task created in Design"), ("💬", "Slack", "Design channel told"), ("📎", "Drive", "Brief and files saved")],
        cap="Keep ClickUp for the work and use a better form in front of it. The request still becomes a ClickUp task.")

    intake = scene_phone_custom([
        q(1, "What do you need?", opts("New design", "Change to existing", "Print files", pick=0)),
        q(2, "Which format?", opts("Social post", "Banner", "Slide deck", pick=1)),
        q(3, "Attach the brief", field("launch-brief.pdf")),
        done("Request sent", "The design team will reply within two working days."),
    ], "An intake form on a phone where the second question changes based on the first answer",
       cap="Branching intake: people asking for a change see different questions from people asking for something new. ClickUp keeps this logic for Enterprise.")

    cu = table(["ClickUp plan", "Price per user", "Forms", "Conditional logic", "Remove ClickUp branding"], [
        ("Free Forever", "$0", "1", "No", "No"),
        ("Core", "$9 a month yearly", "Unlimited", "No", "No"),
        ("Business", "$17 a month yearly", "Unlimited", "No", "No"),
        ("Enterprise", "By quote", "Unlimited", "Yes", "Yes"),
    ], caption=f"From ClickUp's pricing page and its forms help article, checked {C}. Uploads are capped at 25 MB per file on every plan. ClickUp also lists a Max tier at $100 with logic.")

    cmp = hl(table(["Form tool", "Logic on free plan", "How responses reach ClickUp", "Paid from"], [
        ("Tally", "Yes", "Zapier or Make, both on its free plan", "$24 a month"),
        ("Fillout", "Yes", "Through an automation tool; check its list", "$15 a month yearly"),
        ("<b>Haikuform</b>", "Yes", "Webhook, REST API or n8n", "$15 a month yearly"),
        ("Jotform", "Yes", "Through an automation tool", "$34 a month yearly"),
        ("Notion Forms", "No, Business and up", "Stays in Notion", "With Notion"),
        ("Airtable Forms", "Limited", "Stays in Airtable", "With Airtable"),
    ], hl=-1, caption=f"From each tool's pricing and integration pages, checked {C}."))

    tools = "".join([
     card(1, "Tally", about="Tally fixes ClickUp's two big gaps for free: conditional logic and unlimited forms, with uploads up to 10 MB per file. Its free plan also includes Zapier and Make, so each response can create a ClickUp task with the right list, assignee and due date. You build forms by typing, like a document.",
          verdict="you want branching intake forms that create ClickUp tasks, for free."),
     card(2, "Fillout", about="Fillout's free plan allows 1,000 responses a month with logic, payments and uploads up to 20 MB, and unlimited seats. It shines when your team also keeps data in Airtable or Notion. Check its integration list for ClickUp, or send responses through an automation tool.",
          verdict="your team works across ClickUp, Airtable and Notion."),
     hk(3, "Best for intake forms with payments, bookings or scoring", [("Free plan", "Fair use 5,000 a month"), ("Logic", "Free"), ("To ClickUp", "Webhook, API or n8n"), ("Paid from", "$15 a month yearly")],
      ["Branching, scoring and calculations on the free plan", "File uploads with phone camera, 10 MB per file free", "Signed webhooks and n8n can create ClickUp tasks with fields set", "Take payments or book a slot in the same form"],
      ["No native ClickUp integration yet", "Zapier and Make come after launch; n8n works today", "Smaller upload cap than ClickUp's 25 MB on the free plan"],
      "requests need branching, a payment or a booking before they become tasks.",
      "Haikuform's free plan has what ClickUp holds back for Enterprise: conditional logic and forms without ClickUp branding (that one's on Starter). There's no native ClickUp connector, so responses reach ClickUp through a signed webhook, the REST API or n8n, which has a ClickUp node that creates tasks. Set it up once per form and test it with a dummy request."),
     card(4, "Jotform", about="Jotform has logic, uploads and a huge template library for request and intake forms, but its free plan stops at 5 forms and 100 submissions a month. Responses reach ClickUp through an automation tool.",
          verdict="you want a ready-made intake template and only a few forms."),
     card(5, "Notion Forms", about="If your team is thinking of leaving ClickUp altogether, Notion's forms put responses straight into a Notion database. Logic is on Business and Enterprise, and branding removal starts on Plus at $10 a seat.",
          verdict="you're moving your work into Notion too."),
     card(6, "Airtable Forms", about="Airtable's forms write straight into a base, up to 50 forms per base, and come with every plan. They're simple: no payments and limited branching. They fit teams that run requests from an Airtable base instead of ClickUp.",
          verdict="your requests live in an Airtable base."),
    ])

    body = f'''
<h2>Where ClickUp Forms falls short</h2>
<p>ClickUp Forms are convenient. Every response becomes a task in the list you choose, with fields mapped to custom fields, and nobody has to set up an integration. The trouble is what each plan leaves out.</p>
{cu}
<p>The gap that hurts most is conditional logic. Without it, every person sees every question, so a design request form asks someone who wants a small change for print sizes, brand assets and a launch date. Forms get long, people skip fields, and the team chases details in comments. On ClickUp that's only fixed on Enterprise.</p>
{figure(intake)}

<h2>The pattern that works: better form, same ClickUp</h2>
<p>You don't have to leave ClickUp to get better forms. Most teams keep ClickUp for the work and put a separate form builder in front of it. The form handles branching, uploads, payments or bookings; an automation creates the ClickUp task with the right list, assignee, priority and due date. People filling the form never know the difference.</p>

<h2>Alternatives compared</h2>
{cmp}

<h2>The six options</h2>
<p>We checked each tool's own pricing and integration pages on {C}. Haikuform is our product; its card says what's missing on the ClickUp side.</p>
{tools}

<h2>Setting up the hand-off to ClickUp</h2>
{ol(["Create the ClickUp list and the custom fields the task needs: request type, requester email, due date.",
     "Build the form with hidden fields for anything you already know, such as the team name in the link.",
     "Connect the form to ClickUp: Zapier or Make for Tally, an automation tool for Fillout or Jotform, a webhook or n8n for Haikuform.",
     "Map each answer to its ClickUp field, and put uploaded files in the task as attachments or links.",
     "Send three test requests that take different branches, and check each task's list, assignee and fields."])}
<p>An automation tool adds one more thing that can break. Turn on its error emails, and check the task count against the form's response count once a week for the first month.</p>

<h2>What it costs a team of twelve</h2>
<p>ClickUp charges per user, so the price of getting form logic depends on the whole team, not on the forms. A 12-person team on Business pays 12 × $17, or $204 a month billed yearly, and still has no logic. Moving everyone to Enterprise for that one feature means a quote for all twelve seats.</p>
<p>A separate form builder usually needs only one or two editor seats, because the people filling in forms don't need accounts. Tally's and Haikuform's free plans cover one editor with logic included; Haikuform's Starter adds 3 seats for $15 a month billed yearly if a few people need to edit forms. The ClickUp plan stays as it is.</p>
<p>Count the automation tool too if you use one. Zapier and Make both have free tiers with monthly task limits, and a busy intake form can pass them. n8n can be self-hosted for free if someone on the team can run it.</p>

<h2>When ClickUp Forms are enough</h2>
<p>Stay with ClickUp's own forms if your intake is short, every question applies to everyone, and you're happy with ClickUp branding on the form. Zero setup is a real benefit, and responses land with no automation in the middle. If you're already on Enterprise, you have logic and branding removal too.</p>

<h2>Verdict</h2>
<p>Tally is the best ClickUp Forms alternative for most teams: free logic and unlimited forms, with Zapier and Make on its free plan to create ClickUp tasks. Haikuform fits intake that needs payments, bookings or scoring, linked by webhook or n8n. Fillout suits teams that also use Airtable or Notion.</p>
'''
    faq = [
     ("Do ClickUp Forms have conditional logic?", f"Only on Enterprise and the Max tier, per ClickUp's pricing page checked {C}. Core and Business don't include it."),
     ("How many forms does ClickUp's free plan allow?", "One form on Free Forever. Core, at $9 per user a month billed yearly, allows unlimited forms."),
     ("What is the best ClickUp Forms alternative?", "Tally for most teams, with free logic and Zapier or Make on its free plan to create ClickUp tasks. Haikuform suits forms that need payments, bookings or scoring."),
     ("Can Haikuform create ClickUp tasks?", "Yes, through a webhook, the REST API or n8n, which has a ClickUp node. There's no native ClickUp integration."),
     ("Can I remove ClickUp branding from forms?", "On Enterprise and Max. Business doesn't include branding removal."),
     ("What's ClickUp's upload limit on forms?", "25 MB per file on every plan, per its help article."),
     ("Should I move my whole team to Notion or Airtable?", "Only if you're unhappy with ClickUp beyond forms. For forms alone, a separate form builder that creates ClickUp tasks is less disruptive."),
    ]
    alt_page("clickup-forms-alternatives", "6 ClickUp Forms alternatives with free logic (2026) | Haikuform",
      "ClickUp Forms alternatives compared on conditional logic, limits and how responses reach ClickUp: Tally, Fillout, Haikuform, Jotform, Notion Forms and Airtable Forms, checked December 2026.",
      "The best ClickUp Forms alternatives in 2026", "Keep ClickUp for the work. Put a better form in front of it.",
      "The best ClickUp Forms alternative for most teams is Tally, which includes conditional logic and unlimited forms free and can create ClickUp tasks through Zapier or Make on its free plan. Haikuform suits intake that needs payments, bookings or scoring, connected by webhook or n8n. ClickUp keeps form logic for Enterprise, and its free plan allows 1 form.",
      body, faq, items=["Tally", "Fillout", "Haikuform", "Jotform", "Notion Forms", "Airtable Forms"],
      related=("tally-alternatives", f"{BASE}/monday-workforms-alternatives", f"{BASE}/notion-forms-alternatives", "best-free-form-builders"),
      lede_scene=figure(route))
