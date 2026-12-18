# Pages the app needs on the site: where the site's forms land after the
# app saves them (src/app/api/site-form.ts). Not in the sitemap.
from lib import *

SENT = {
    "newsletter": ("Subscribed", "You're on the list",
                   "We send product updates about once a month."),
    "message": ("Message sent", "Thanks, we got your message",
                "We reply by email within one business day."),
    "report": ("Report sent", "Thanks for telling us",
               "We look at every report. If you left your email, we'll write when we've acted on it."),
    "idea": ("Suggestion sent", "Thanks for the idea",
             "We read every suggestion and use them to decide what to build next."),
    "error": ("Not sent", "That didn't go through",
              "Check the email address and the required fields, then go back and try again. Or email hello@haikuform.com."),
    "busy": ("Not sent", "Too many messages",
             "We've had a lot from your network in the last hour. Please try again later, or email hello@haikuform.com."),
}


def build():
    for slug, (eyebrow, h1, lede) in SENT.items():
        body = hero(eyebrow, e(h1), e(lede), ("Go to the homepage", "/"), ("Help Centre", "/help"), "")
        page(f"/sent/{slug}", f"{h1} | Haikuform", lede, body, noindex=True)
