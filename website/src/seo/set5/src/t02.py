from vcommon import *

def build():
    check = scene_checklist("Do you still need ArcGIS?", [
        "Answers must appear on an ArcGIS map or layer",
        "Field staff work with no signal for hours",
        "Surveys need repeats, cascading lists or XLSForm",
        "Your organization already pays for ArcGIS user types",
        "Results feed dashboards your GIS team maintains",
    ], "A checklist of five questions that decide whether a team should stay on ArcGIS Survey123",
       cap="If you tick three or more, an ArcGIS-native or GIS-first tool is the safer move. If you tick none, a general form builder will do the job for far less.")

    cost = scene_bars("A year of field collection for five people", [
        ("Fulcrum Professional", 2580, "$2,580 (listing)", False), ("ODK Cloud Standard", 2388, "$2,388", False),
        ("KoboToolbox (not nonprofit)", 270, "about $250 to $300", False), ("Haikuform Starter", 180, "$180", True)],
        "Bar chart of a year's cost for five field collectors: Fulcrum Professional $2,580 from a listing, ODK Cloud Standard $2,388, KoboToolbox for a business about $250 to $300, Haikuform Starter $180",
        note=f"Checked {C}. Fulcrum and ODK price per user or per submission tier; Haikuform charges for team seats, not for people filling in forms. ArcGIS user types aren't shown because Esri publishes no prices.")

    lic = table(["ArcGIS user type", "Can build surveys", "Can submit in the field app", "Notes"], [
        ("Creator, Professional, Professional Plus", "Yes", "Yes", "Survey123 included"),
        ("Mobile Worker", "Check with Esri", "Yes", "Survey123 included"),
        ("Contributor", "No", "Web app only", "Edits in the browser"),
        ("Viewer", "No", "No", "View only"),
    ], hl=-1, caption=f"From Esri's Survey123 pages, checked {C}. Esri sells these as yearly licences and lists no public prices.")

    cmp = table(["Tool", "Maps", "Offline", "Free option", "Paid from"], [
        ("QField", "Full QGIS projects", "Yes", "Community, 100 MB", "€18 per user a month"),
        ("Fulcrum", "Map-first", "Yes", "No (listing)", "$43 per user a month (listing)"),
        ("KoboToolbox", "GPS points, simple maps", "Yes, Android", "Nonprofits only", "About $21 a month"),
        ("ODK", "GPS points, shapes", "Yes", "Self-host", "$199 a month (cloud)"),
        ("<b>Haikuform</b>", "GPS location and map pin (new)", "Mobile app (new)", "Fair use 5,000 a month", "$15 a month yearly"),
        ("FastField", "GPS stamps", "Yes", "No", "$24 per seat a month"),
    ], hl=-1, caption=f"From each company's pages or listing, checked {C}. (new) marks Haikuform features released in December 2026.")
    cmp = cmp.replace('<tr><td><b>Haikuform', '<tr class="hlrow"><td><b>Haikuform', 1)

    tools = "".join([
     card(1, "QField", about="QField is the most direct swap for a GIS team. You design the project in QGIS on a desktop, sync it through QFieldCloud and edit real layers in the field, offline, with the same styling and forms. It's open source, the Community plan is free with 100 MB of sync space, and paid plans start at €18 per user a month.",
          verdict="your GIS team can work in QGIS and wants to leave Esri licences behind."),
     card(2, "Fulcrum", about="Fulcrum is the commercial tool most like Survey123 for map-based inspections: build a form, send crews out with the app, and every record lands as a point on a map with photos. A Capterra listing shows $43 per user a month for Professional, with a trial but no free version.",
          verdict="you want map-first field forms with vendor support and no GIS desktop."),
     card(3, "KoboToolbox", about="KoboToolbox speaks the same XLSForm language as Survey123, so complex surveys with repeats and cascading choices move across with the least rework. It's free for nonprofits, government and humanitarian groups; businesses pay roughly $21 to $25 a month for 1,000 submissions, as we read its pricing page.",
          verdict="you run research or humanitarian surveys and already write XLSForms."),
     hk(4, "Best when the form doesn't need a map", [("Free plan", "Fair use 5,000 a month"), ("Location", "GPS and map pin (new)"), ("Offline", "Mobile app (new)"), ("Paid from", "$15 a month yearly")],
      ["People filling in need no account or licence", "Logic, photos, signatures and payments on the free plan", "Results in a table with filters, CSV and Excel export", "Polished forms for public consultations"],
      ["Not a GIS: no layers, basemaps or ArcGIS sync", "Offline app and GPS questions are new, so test them on your routes", "No XLSForm import"],
      "most of your Survey123 forms are really public questionnaires, sign-ups or feedback that never needed a map.",
      "Many organizations use Survey123 because it came with their ArcGIS licence, not because every survey needs a map. Customer feedback, event sign-ups, consultation questionnaires and staff check-ins work better in a form builder that anyone can fill in on any phone. Haikuform does that well. It added GPS location questions and an offline mobile app in December 2026, but it isn't a GIS, so keep map-centred work where it is."),
     card(5, "ODK", about="ODK is the open-source project KoboToolbox is built on. Self-hosting ODK Central is free if you have someone to run a server; ODK Cloud Standard is $199 a month for 10,000 submissions. Its Collect app is excellent offline and captures points, lines and areas.",
          verdict="you need offline collection at scale and can host it, or have a funded programme."),
     card(6, "FastField", about="FastField suits utilities and contractors whose Survey123 forms are really inspections and work orders. It works offline with photos, barcodes and GPS stamps, charges $24 per seat a month on Core, and is now owned by Quickbase.",
          verdict="your field forms are inspections, not mapping."),
    ])

    body = f'''
<h2>First, decide whether you need GIS</h2>
<p>ArcGIS Survey123 does two jobs. It's a capable survey builder, and it's the front door to ArcGIS: every answer can become a feature on a map, a row in a hosted layer and a point on a dashboard. The right alternative depends on which job you actually use it for. Run through the checklist above before you look at tools.</p>
<p>Teams that tick most of the list should look at QField or Fulcrum, which keep map editing at the centre. Teams that tick only "we already pay for ArcGIS" are often using Survey123 as a free-with-the-licence form builder, and they're the ones who save the most by moving.</p>

<h2>Why teams look beyond Survey123</h2>
{ul(["<b>You need an ArcGIS organization to build anything.</b> Esri's FAQ says survey authors need ArcGIS accounts; people can submit public surveys without signing in.",
     "<b>Licences are priced on request.</b> Survey123 comes with Creator, Professional, Professional Plus and Mobile Worker user types, sold yearly with no public price list.",
     "<b>Credits add up.</b> Storage, geocoding and report generation use ArcGIS credits.",
     "<b>It's a lot of tool for a feedback form.</b> The web designer is simple, but anything advanced pushes you into Survey123 Connect and XLSForm.",
     "<b>Partners and contractors need accounts.</b> Anyone who edits or views results inside ArcGIS needs a licence."])}

<h2>What each ArcGIS user type can do in Survey123</h2>
{lic}
<p>The table is why costs creep: a consultancy that wants three partners to review results, or a council that wants ten ward staff to collect data, ends up buying user types for people who only touch one form. Tools that charge per collector have the same problem in a different shape; tools that charge per team seat or per submission don't.</p>

<h2>Survey123 alternatives compared</h2>
{cmp}
{figure(cost)}

<h2>The alternatives in detail</h2>
<p>We read each company's own pricing and help pages on {C}, and the Capterra listing where a company publishes no prices. We ranked tools for a typical Survey123 team: a GIS or field-operations group collecting points, photos and inspections. Haikuform is ours and isn't a GIS, so it sits where it belongs for that team.</p>
{tools}

<h2>Which tool for which Survey123 job?</h2>
{table(["How you use Survey123 today", "Move to", "Why"], [
  ("Editing feature layers in the field", "QField", "Real GIS layers, offline, open source"),
  ("Inspections that appear on a map", "Fulcrum", "Map-first records with photos"),
  ("XLSForm research surveys", "KoboToolbox or ODK", "Same form standard, little rework"),
  ("Public consultations and feedback", "Haikuform", "Anyone can answer, no licence, clear results"),
  ("Asset checks and work orders", "FastField", "Built for inspections"),
  ("Dashboards your GIS team owns", "Stay on Survey123", "The data model lives in ArcGIS"),
], hl=-1, caption="Our suggestions by job.")}

<h2>Moving XLSForms and data</h2>
<p>Survey123 forms built in Connect are XLSForms, which is good news: KoboToolbox and ODK read the same format, so most questions, choice lists and constraints carry over. Expect to rework Esri-specific bits such as map questions tied to layers, pulldata() calls that read ArcGIS data and calculations that use ArcGIS functions. Forms built in the web designer can be exported as XLSForm from Connect first.</p>
<p>For data, export each survey's layer from ArcGIS as CSV, shapefile or file geodatabase before licences lapse. Keep the original GlobalIDs and attachment links so photos stay matched to records. If you move to a general form builder, keep the export as your archive and start fresh; there's rarely value in importing years of map points into a feedback tool.</p>

<h2>Public surveys and accessibility</h2>
<p>For surveys that residents or customers fill in, the respondent's experience matters more than the GIS. A public survey that loads slowly on an older phone, or asks someone to place a pin before they can say what's wrong, loses answers. Consultations usually do better with plain questions first and an optional location question at the end. Haikuform's forms are built for keyboard and screen-reader use and can show one question at a time, which suits long public questionnaires.</p>

<h2>When to stay with Survey123</h2>
<p>Stay if the survey is part of a wider ArcGIS system: data feeds hosted layers, dashboards and Field Maps, and your GIS team already maintains it. Moving that to a separate tool means building syncs and losing a single source of truth. Stay too if your organization has an enterprise agreement that already covers the user types; the extra cost of Survey123 is then close to zero, and the case for moving rests on usability alone.</p>

<h2>Our verdict</h2>
<p>For GIS work, QField is the strongest open-source replacement and Fulcrum the strongest commercial one. KoboToolbox and ODK suit XLSForm research surveys. For the many Survey123 forms that are really questionnaires, sign-ups and feedback, Haikuform is simpler and cheaper, and nobody filling them in needs a licence.</p>
'''
    faq = [
     ("What is the best alternative to ArcGIS Survey123?", "For GIS work, QField (open source) or Fulcrum (commercial). For XLSForm surveys, KoboToolbox or ODK. For questionnaires that don't need a map, a form builder such as Haikuform."),
     ("Is Survey123 free?", "No. It's included with several ArcGIS user types, which Esri sells as yearly licences without public prices. People can answer public surveys without an account."),
     ("Do I need an ArcGIS account to use Survey123?", "To build surveys, yes. Esri's FAQ says survey authors need an ArcGIS organization. Respondents to public surveys don't need to sign in."),
     ("Can KoboToolbox open my Survey123 forms?", "Mostly. Both use XLSForm, so questions and choice lists carry over. ArcGIS-specific functions and map questions need rework."),
     ("Is there a free open-source alternative to Survey123?", "Yes: QField with QFieldCloud's free Community plan, ODK Central if you host it yourself, and KoboToolbox's free plan for eligible nonprofits."),
     ("Does Haikuform work offline?", "Its mobile app works offline, but that feature was released in December 2026, so test it on your real routes before relying on it."),
     ("Can Haikuform show answers on a map?", "No. Haikuform can record a GPS location or a map pin with an answer (new), and you can export it, but it has no maps or GIS layers."),
    ]
    alt_page("survey123-alternatives", "ArcGIS Survey123 alternatives (2026): 6 tools with and without GIS | Haikuform",
      "ArcGIS Survey123 alternatives compared: QField, Fulcrum, KoboToolbox, ODK, FastField and Haikuform, with licence costs, offline use and maps, checked December 2026.",
      "ArcGIS Survey123 alternatives in 2026", "Some of your surveys need a map. Many don't. Here's what to use for each.",
      "The best ArcGIS Survey123 alternative depends on whether you need GIS. For map-based field work, QField is the leading open-source option and Fulcrum the leading commercial one. For XLSForm research surveys, KoboToolbox and ODK read the same format. For questionnaires, feedback and sign-ups that never needed a map, a form builder such as Haikuform is simpler and needs no licence for the people filling it in.",
      body, faq, items=["QField", "Fulcrum", "KoboToolbox", "Haikuform", "ODK", "FastField"],
      related=(f"{BASE}/kobotoolbox-alternatives", f"{BASE}/fastfield-alternatives", "microsoft-forms-alternatives", f"{BASE}/goformz-alternatives"),
      lede_scene=figure(check))
