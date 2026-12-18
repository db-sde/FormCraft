from vcommon import *

def build():
    pay = scene_phone_custom([
        q(1, "Which workshop?", opts("Intro to pottery", "Wheel throwing", "Glazing", pick=1)),
        q(2, "How many places?", opts("1", "2", "3", pick=1)),
        q(3, "Pay your deposit", field("Card ending 4242")),
        done("Booked: 2 places", "A$80 deposit received. We'll see you on 7 February."),
    ], "A workshop booking form on a phone that takes a deposit, something monday WorkForms can't do",
       cap="WorkForms doesn't take payments. If a form needs a deposit before an item lands on your board, you'll need another builder in front.")

    route = scene_route("Client onboarding", [("Company", "Harbour Dental"), ("Service", "Website rebuild"), ("Start", "March")],
        [("📋", "monday", "Item created on Onboarding board"), ("👤", "Owner", "Assigned by service type"), ("📎", "Files", "Brand assets attached")],
        cap="A separate form builder can still create the monday item, with columns filled and files attached.")

    wf = table(["monday plan", "Per seat, billed yearly", "WorkForms features"], [
        ("Free", "$0", "Up to 2 seats"),
        ("Basic", "$9", "Forms with logic"),
        ("Standard", "$12", "Forms with logic"),
        ("Pro", "$19", "Adds branding removal"),
        ("Enterprise", "By quote", "Adds password protection"),
    ], caption=f"Seat prices from monday's own blog (March 2025); feature notes from TaskRhino, a monday partner (November 2026). Checked {C}. Payments aren't available on WorkForms. Jotform, a competitor, describes a standalone WorkForms plan with 100 free submissions a month; we couldn't confirm that on monday's site.")

    cmp = hl(table(["Form tool", "Link to monday", "Payments", "Free plan"], [
        ("Fillout", "Native, documented in its help centre", "Yes", "1,000 responses a month"),
        ("Jotform", "Native, documented in its help centre", "Yes, many gateways", "5 forms, 100 a month"),
        ("<b>Haikuform</b>", "Webhook, REST API or n8n", "Yes, 0% fee", "Fair use 5,000 a month"),
        ("Tally", "Zapier or Make", "Yes, Stripe", "Unlimited, fair use"),
        ("Smartsheet Forms", "None; stays in Smartsheet", "No", "With Smartsheet"),
    ], hl=-1, caption=f"From each tool's own help and pricing pages, checked {C}."))

    tools = "".join([
     card(1, "Fillout", about="Fillout's monday integration is documented in its help centre and creates items from responses. Its free plan includes 1,000 responses a month, logic, payments, uploads and unlimited seats, which helps when many people on a monday account need to edit forms.",
          verdict="you want a direct monday link and payments."),
     card(2, "Jotform", about="Jotform's monday integration is documented in its own help centre, and monday has written about it too. Jotform brings payments, approvals, PDFs and thousands of templates, but its free plan stops at 5 forms and 100 submissions.",
          verdict="you need templates or many payment gateways."),
     hk(3, "Best for monday forms that take payments or bookings", [("Free plan", "Fair use 5,000 a month"), ("Payments", "0% platform fee"), ("To monday", "Webhook, API or n8n"), ("Paid from", "$15 a month yearly")],
      ["Payments and bookings, which WorkForms doesn't have", "Logic, scoring and calculations free", "Signed webhooks and an n8n node for monday", "Badge off on Starter, not monday Pro"],
      ["No native monday app", "Zapier and Make come after launch", "You maintain the link"],
      "forms must take money or book time before the item hits the board.",
      "WorkForms can't take payments, and Haikuform can, with no platform fee on any plan and bookings in the same form. There's no native monday app, so responses reach monday through a signed webhook, the REST API or n8n, whose monday node creates items and fills columns. You also get badge removal on Starter at $15 a month billed yearly, against monday's Pro seats for every user."),
     card(4, "Tally", about="Tally's free plan has unlimited submissions under fair use, logic and Stripe payments, and includes Zapier and Make for sending responses to monday. It suits teams already running automations.",
          verdict="you already use Zapier or Make with monday."),
     card(5, "Smartsheet Forms", about="If you're weighing a move away from monday itself, Smartsheet's forms come with every plan and write straight into sheets, with logic on Business at $19 per member. Like WorkForms, they don't take payments.",
          verdict="you're moving your work management, not just forms."),
    ])

    body = f'''
<h2>WorkForms: what's in each plan</h2>
{wf}
<p>monday WorkForms turns a form response into a board item with no setup, and logic is on every plan. Branding removal needs Pro and password protection needs Enterprise. Because monday charges per seat, upgrading for a form feature means upgrading everyone on the account.</p>
<p>The bigger gap is payments. If a form needs a deposit, a fee or an order total, WorkForms can't take it. That's the most common reason teams put a separate form builder in front of monday.</p>

<h2>When a separate form makes sense</h2>
{ul(["<b>The form takes money:</b> deposits, workshop fees, orders.",
     "<b>The form books time:</b> a consultation or site visit chosen by the person filling it in.",
     "<b>You want no monday branding</b> but don't want Pro seats for everyone.",
     "<b>Many people fill it in and few people edit it</b>, so a cheap form editor seat beats more monday seats."])}

<h2>The alternatives at a glance</h2>
{cmp}

<h2>Each one reviewed</h2>
<p>We checked each tool's help and pricing pages on {C}. Haikuform is our product; its card says what setting up the monday link involves.</p>
{tools}

<h2>Taking payment before the item exists</h2>
{figure(pay)}
<p>When a form takes money, decide when the monday item should appear: on submission, or only after payment succeeds. For bookings with deposits, creating the item after payment keeps the board clean of abandoned checkouts. Haikuform, Fillout and Jotform all record payment status with the response, so the automation can check it before it creates the item.</p>

<h2>Connecting a form builder to monday</h2>
{ol(["Create the board and the columns you'll fill: status, owner, dates, a files column for uploads.",
     "Build the form, with hidden fields for anything known in advance (campaign, client name in the link).",
     "Connect it: native integration for Fillout or Jotform, Zapier or Make for Tally, webhook or n8n for Haikuform.",
     "Map each answer to a column, and set the item name to something readable, like company plus service.",
     "Submit a test for every branch, including a failed payment, and check what appears on the board."])}

<h2>What branding removal costs a team of eight</h2>
<p>Say eight people use monday on Standard at $12 a seat, billed yearly: $96 a month. To remove monday branding from forms they'd move to Pro at $19 a seat, or $152 a month, an extra $56 a month for one form feature (Pro adds other things too, which may be worth it). A separate form builder with the badge removed costs less: Haikuform Starter is $15 a month billed yearly for 3 editors, and Fillout and Tally have their own paid tiers for branding. The monday plan stays where it is.</p>
<p>Seat minimums and plan details change, so check monday's current pricing page for your team size before deciding.</p>

<h2>Where responses should live</h2>
<p>With WorkForms, the board is the record. With a separate tool, each response lives in two places: the form builder and the monday item. Decide which one is the source of truth. Usually it's the monday item, with the form builder keeping a copy for exports and audits. Set the form tool's retention to match your policy so old personal data doesn't sit there forever, and make sure deleting a person's data means deleting it in both places.</p>

<h2>Keeping WorkForms</h2>
<p>For internal requests with no payment, WorkForms is hard to beat: nothing to connect, nothing to break, logic included on every plan. If monday branding on the form is fine and nobody pays through it, stay put.</p>

<h2>Verdict</h2>
<p>Fillout is the best monday WorkForms alternative for most teams, with a direct monday link, payments and 1,000 free responses a month. Jotform suits teams that need templates or many payment gateways. Haikuform suits forms that take payments or bookings with no platform fee, linked to monday by webhook or n8n, and Tally suits teams already on Zapier or Make.</p>
'''
    faq = [
     ("Can monday WorkForms take payments?", "No. That's the most common reason teams use a separate form builder that creates monday items."),
     ("Which monday plan removes WorkForms branding?", f"Pro and Enterprise, according to monday partner TaskRhino, checked {C}."),
     ("Do WorkForms have conditional logic?", "Yes, on all plans, according to TaskRhino."),
     ("What is the best monday WorkForms alternative?", "Fillout for most teams, with a native monday integration, payments and 1,000 free responses a month."),
     ("Does Jotform integrate with monday.com?", "Yes. Jotform documents its monday integration in its help centre."),
     ("Can Haikuform create monday items?", "Yes, through a signed webhook, the REST API or n8n's monday node. There's no native monday app."),
     ("Is WorkForms free?", "monday's free plan covers up to 2 seats. Jotform, a competitor, describes a standalone WorkForms plan with 100 free submissions a month; we couldn't confirm that on monday's own site."),
    ]
    alt_page("monday-workforms-alternatives", "5 monday WorkForms alternatives that take payments (2026) | Haikuform",
      "monday WorkForms alternatives compared on payments, branding, logic and how they create monday items: Fillout, Jotform, Haikuform, Tally and Smartsheet Forms, checked December 2026.",
      "The best monday WorkForms alternatives in 2026", "Keep monday for the work. Use a form that can take payments.",
      "The best monday WorkForms alternative for most teams is Fillout, which has a native monday integration, payments and 1,000 free responses a month. Jotform also connects directly and adds templates and many payment gateways. Haikuform takes payments with no platform fee and connects by webhook or n8n. WorkForms can't take payments, and branding removal needs monday Pro.",
      body, faq, items=["Fillout", "Jotform", "Haikuform", "Tally", "Smartsheet Forms"],
      related=(f"{BASE}/clickup-forms-alternatives", f"{BASE}/smartsheet-forms-alternatives", "fillout-alternatives", "order-form-template"),
      lede_scene=figure(route))
