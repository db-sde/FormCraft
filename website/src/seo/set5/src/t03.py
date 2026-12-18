from vcommon import *

def build():
    pop = scene_site_embed("popup", head="Find your routine in 60 seconds", q1="What's your skin type?", o=("Dry", "Combination", "Oily"),
        cap="A product-finder quiz opening as a pop-up. Quizzes like this are a big part of why stores buy Digioh; a form builder with pop-up embeds can run the same quiz for far less.")

    start = scene_bars("Starting price a month", [
        ("Digioh Launch", 249, "$249", False), ("Wisepops", 83, "$83 yearly", False), ("Privy pop-ups", 24, "$24", False),
        ("OptinMonster Basic", 21, "$21 monthly", False), ("Haikuform Starter", 15, "$15 yearly", True), ("Poptin", 0, "Free plan", False)],
        "Bar chart of starting prices a month: Digioh Launch $249, Wisepops $83 billed yearly, Privy pop-ups $24, OptinMonster Basic $21 billed monthly, Haikuform Starter $15 billed yearly, Poptin free",
        note=f"Starting prices checked {C}. These aren't like-for-like: most pop-up tools price by pageviews or visitors, so a busy store pays more on every plan except Haikuform's, which counts responses.")

    dg = table(["Digioh plan", "Price a month", "Traffic", "Notes"], [
        ("Launch", "$249", "Up to 20K visitors (the page also mentions 50K)", "Month to month"),
        ("Growth", "$749", "From 50K, slider up to 350K", "Month to month"),
    ], hl=-1, caption=f"From Digioh's pricing page, checked {C}. We saw no free trial mentioned.")

    cmp = table(["Tool", "Built for", "Free option", "Priced by", "Quizzes"], [
        ("Privy", "Shopify stores", "15-day trial", "Pageviews or contacts", "Yes, multi-step"),
        ("OptinMonster", "Content and store sites", "No, 14-day refund", "Pageviews and sites", "Limited"),
        ("<b>Haikuform</b>", "Quizzes and lead forms", "Fair use 5,000 a month", "Responses", "Yes, scoring and outcomes"),
        ("Klaviyo forms", "Stores on Klaviyo", "250 profiles", "Email contacts", "Sign-up forms"),
        ("Poptin", "Small sites", "1,000 visitors a month", "Visitors", "Simple forms"),
        ("Wisepops", "Larger stores", "No", "Pageviews", "Yes"),
    ], hl=-1, caption=f"From each company's pricing page, checked {C}.")
    cmp = cmp.replace('<tr><td><b>Haikuform', '<tr class="hlrow"><td><b>Haikuform', 1)

    tools = "".join([
     card(1, "Privy", about="Privy is the natural step down from Digioh for a Shopify store under, say, 50,000 visits a month. Spin-to-win, cart savers, exit-intent pop-ups, multi-step forms and quizzes are all there, and pop-ups alone start at $24 a month. Add Privy's email plan, from $30, and you have capture and follow-up in one place.",
          verdict="you run a small or mid-size Shopify store and want Digioh-style pop-ups without the managed-service price."),
     card(2, "OptinMonster", about="OptinMonster is the most flexible targeting engine of the cheaper tools: page rules, scroll and time triggers, A/B tests from Plus. Watch the plan gates for stores: exit intent and badge removal start on Pro at $87 a month billed monthly, and the Shopify integration needs Growth at $147.",
          verdict="your traffic is mostly content and you want fine targeting rules."),
     hk(3, "Best Digioh alternative for product quizzes and longer lead forms", [("Free plan", "Fair use 5,000 a month"), ("Pop-up and slide-in", "Yes"), ("Exit-intent triggers", "New"), ("Paid from", "$15 a month yearly")],
      ["Scored quizzes with multiple endings", "Priced by responses, not by store traffic", "Hidden fields and UTM capture for attribution", "HubSpot and Mailchimp on Starter"],
      ["Not a pop-up platform: no spin-to-win, cart savers or on-site bars", "No native Shopify or Klaviyo sync yet", "Delay, scroll and exit triggers are new, so test them"],
      "the pop-ups you value most are quizzes and multi-question lead forms.",
      "Digioh's quizzes and preference forms are really forms in a pop-up frame. Haikuform builds those forms well, with scoring, branching and outcomes, and shows them inline, as a pop-up, as a slide-in or behind a button. It doesn't replace Digioh's discount wheels or cart rules, so pair it with a light pop-up tool if you need those."),
     card(4, "Klaviyo forms", about="If Klaviyo sends your emails, its own sign-up forms are the cheapest step down from Digioh: pop-ups, flyouts and embeds that drop people straight into Klaviyo lists and flows. Klaviyo's free plan covers 250 active profiles; email plans start at $20 a month for 500. We couldn't confirm from the pricing page which form types sit on the free plan.",
          verdict="Klaviyo is your email tool and sign-ups are the main job."),
     card(5, "Poptin", about="Poptin is the cheapest way to keep simple pop-ups running: its free plan allows unlimited pop-ups and forms for 1,000 visitors a month on one domain, with Poptin branding. Paid plans billed yearly start at $25 a month for 10,000 visitors.",
          verdict="you're a small store or a new site and need a pop-up or two for free."),
     card(6, "Wisepops", about="Wisepops is the alternative for stores that are Digioh-sized and want to stay that way: pop-ups, bars, embeds and web push in one tool. Since June 2026 plans start at $99 a month, or $83 billed yearly, for up to 100,000 pageviews, so it's cheaper than Digioh Launch at that traffic but not cheap.",
          verdict="you're a large store that wants every on-site message in one place."),
    ])

    body = f'''
<h2>What you'd be replacing</h2>
<p>Digioh is more than a pop-up maker. Stores buy it for three things: pop-ups and embedded forms that grow an email list, quizzes and product finders that turn browsing into a recommendation, and preference centres that let subscribers choose what they hear about. On top of that, Digioh offers a managed service that builds and tests campaigns for you. Before you compare tools, work out which of those you actually use. Most stores that leave use one or two.</p>
{dg}
<p>At $249 a month, Launch costs about $3,000 a year. For a store that runs one welcome pop-up and one quiz, that's hard to justify. For a store whose list growth depends on a team at Digioh testing variants every week, it can be money well spent.</p>

<h2>The main alternatives compared</h2>
{cmp}
<p>We read each tool's pricing page on {C}. We left out landing-page builders and full marketing suites, and kept tools that cover Digioh's core: on-site capture, quizzes or both. Haikuform is ours; its card is honest about what it doesn't do.</p>

<h2>The six tools in detail</h2>
{tools}

<h2>Pop-ups priced by traffic vs forms priced by responses</h2>
<p>This is the single most useful thing to understand when you leave Digioh. Almost every pop-up tool, Digioh included, charges by how many people visit: pageviews, visitors or sessions. That's fair for a tool that runs scripts on every page, but it means a sale or a viral post pushes you into a higher tier even if nobody signs up.</p>
<p>Form builders charge by what people submit. If your capture strategy is a small number of high-intent forms (a quiz, a styling consultation, a wholesale enquiry), pricing by responses is usually much cheaper. If it's a discount pop-up shown to every visitor, a traffic-priced tool is built for that job and a form builder isn't.</p>

<h2>Which alternative for which Digioh feature?</h2>
{table(["What you use in Digioh", "Replace it with", "Notes"], [
  ("Welcome and exit pop-ups", "Privy or OptinMonster", "Exit intent on OptinMonster needs Pro"),
  ("Product-finder quizzes", "Haikuform", "Scored quizzes, multiple endings"),
  ("Klaviyo list growth", "Klaviyo forms", "Sign-ups land in Klaviyo directly"),
  ("Preference centre", "Your email tool's own page", "Klaviyo and most email tools have one"),
  ("Managed testing service", "Wisepops (plans from $499 include strategy calls)", "Or keep Digioh"),
  ("A pop-up on a tiny budget", "Poptin", "Free for 1,000 visitors"),
], hl=-1, caption=f"Our suggestions, checked {C}.")}

<h2>Building a quiz that earns its place</h2>
<p>A product quiz is worth keeping only if it changes what people buy. Three rules help whichever tool you use. Keep it to five or six questions, because each extra step loses some people. Ask for the email before the result only if the result is worth it, and say what they'll get ("your routine and a 10% code"). And send each outcome to a real collection page, not a generic thank-you, so the quiz ends one click from checkout.</p>
<p>In Haikuform you'd build this with picture-choice questions, scores or a jump rule per answer, and one ending per outcome that links to the matching product page. Pass the quiz result into your email tool as a tag so the first email can follow up on it.</p>
{figure(pop)}

<h2>Moving off Digioh</h2>
{ol(["<b>Export your subscribers and consent records.</b> Digioh usually passes sign-ups straight into your email platform, so check that platform holds the consent fields too.",
     "<b>List every live campaign.</b> Note each trigger, page rule and discount code so you can rebuild the ones that earn their keep and drop the rest.",
     "<b>Rebuild quizzes first.</b> They take longest and usually convert best.",
     "<b>Remove Digioh's script</b> from your theme once the new tool is live, so two pop-ups never fire at once."])}

<h2>When to stay with Digioh</h2>
<p>Stay if you lean on the managed service. A team that designs, launches and tests campaigns each week is worth far more than the software alone, and none of the cheaper tools includes that. Stay too if your preference centre and quizzes are tied into many systems; rebuilding a working setup to save a few thousand dollars a year can cost more in lost sign-ups during the change.</p>

<h2>Our verdict</h2>
<p>Most small and mid-size stores are better served by Privy or OptinMonster for pop-ups, plus Haikuform for quizzes and longer lead forms, at a fraction of Digioh's price. Stores on Klaviyo can start with its own forms. Large stores that want one tool for every on-site message should look at Wisepops, and stores that rely on Digioh's service should stay.</p>
'''
    faq = [
     ("What is the best Digioh alternative?", "For small and mid-size Shopify stores, Privy. For content-heavy sites, OptinMonster. For quizzes and longer lead forms, Haikuform. Large stores should look at Wisepops."),
     ("How much does Digioh cost?", f"Launch is $249 a month and Growth $749 a month, month to month, checked {C}. Prices depend on monthly visitors."),
     ("Is there a free alternative to Digioh?", "Poptin has a free plan for 1,000 visitors a month, and Haikuform's free plan includes pop-up and slide-in embeds for forms and quizzes."),
     ("Can Haikuform replace Digioh's quizzes?", "Yes for the quiz itself: scoring, branching and an ending per outcome. It doesn't do spin-to-win or cart pop-ups."),
     ("Does Haikuform connect to Shopify or Klaviyo?", "Not natively yet. You can send answers by webhook or the API, and HubSpot and Mailchimp connect directly on Starter."),
     ("Why do pop-up tools charge by pageviews?", "Their script runs on every page a visitor sees, so cost grows with traffic. Form builders usually charge by submissions instead."),
     ("Which Digioh alternative has exit-intent pop-ups?", "Privy, Wisepops and OptinMonster (from Pro) have them. Haikuform added exit-intent triggers in December 2026."),
    ]
    alt_page("digioh-alternatives", "6 Digioh alternatives in 2026 for pop-ups and quizzes | Haikuform",
      "Digioh alternatives compared on price, pop-ups, quizzes and how they charge: Privy, OptinMonster, Haikuform, Klaviyo forms, Poptin and Wisepops, checked December 2026.",
      "The best Digioh alternatives in 2026", "Keep the pop-ups and quizzes that grow your list, without a $249 starting price.",
      "The best Digioh alternative for most small and mid-size stores is Privy for pop-ups, which starts at $24 a month, with Haikuform for product quizzes and longer lead forms, which starts free. OptinMonster suits content-heavy sites, Klaviyo's own forms suit stores already on Klaviyo, and Wisepops suits large stores. Digioh starts at $249 a month.",
      body, faq, items=["Privy", "OptinMonster", "Haikuform", "Klaviyo forms", "Poptin", "Wisepops"],
      related=("lead-generation-form-examples", "online-quiz-makers", f"{BASE}/convertflow-alternatives", "/lead-capture-form"),
      lede_scene=figure(start))
