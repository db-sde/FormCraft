# Build the Haikuform marketing site into ./out. Run: python3 build.py
import os, shutil, re, glob
import lib
from lib import *
import pages_core, pages_templates

MODULES = [pages_core, pages_templates]
for extra in ["pages_more", "pages_options", "pages_legal", "pages_help", "pages_phase2", "pages_integ", "pages_app"]:
    try: MODULES.append(__import__(extra))
    except ModuleNotFoundError: pass

def not_found():
    body = f'''{hero("404", "We couldn't find that page", "The link may be old, or the page may have moved. Try the homepage, templates or help centre.", ("Go to the homepage", "/"), ("Help Centre", "/help"), "")}'''
    page("/404", "Page not found | Haikuform", "This page could not be found.", body, noindex=True)

def extras():
    write_text("robots.txt", f"""# Haikuform: search and AI crawlers welcome on public pages
User-agent: *
Allow: /
Disallow: /api/
Disallow: /login
Disallow: /signup

User-agent: GPTBot
Allow: /
User-agent: OAI-SearchBot
Allow: /
User-agent: ChatGPT-User
Allow: /
User-agent: ClaudeBot
Allow: /
User-agent: Claude-SearchBot
Allow: /
User-agent: PerplexityBot
Allow: /
User-agent: Google-Extended
Allow: /
User-agent: Applebot-Extended
Allow: /
User-agent: Bingbot
Allow: /

Sitemap: {SITE}/sitemap.xml
""")
    urls = "".join(f"<url><loc>{SITE}{p if p != '/' else '/'}</loc><lastmod>{UPDATED_ISO}</lastmod><priority>{pr:.1f}</priority></url>\n" for p, pr in sorted(set(PAGES), key=lambda x: (-x[1], x[0])))
    write_text("sitemap.xml", f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}</urlset>\n')
    key_pages = [("/", "Home"), ("/form-builder", "Free form builder"), ("/ai-form-builder", "AI form builder"), ("/survey-maker", "Survey maker"),
                 ("/quiz-maker", "Quiz maker"), ("/features", "All features"), ("/pricing", "Pricing"), ("/templates", "900+ form templates"),
                 ("/integrations", "Integrations"), ("/security", "Security"), ("/help", "Help Centre"), ("/developers", "Developers and API"),
                 ("/compare", "Comparisons")]
    lines = "\n".join(f"- [{n}]({SITE}{p}): " for p, n in key_pages)
    write_text("llms.txt", f"""# Haikuform

> {AEO}

Haikuform is made by {ENTITY}. Contact: {EMAIL}.

## Facts
- Plans: Free ($0), Starter ($15/month yearly, $19 monthly), Pro ($39/$49), Business ($69/$89), Agency ($119/$149).
- Unlimited forms and responses on every plan, with fair-use thresholds of 5,000, 10,000, 25,000 and 50,000 responses a month (Agency 150,000 shared).
- 0% Haikuform fee on payments through Stripe, Razorpay or PayPal.
- 30 question types, including payments, bookings, signatures and file uploads, on the Free plan.
- 900+ free templates in 22 categories.
- Data stored by default in Sydney, Australia, on Supabase and Vercel (SOC 2 Type 2 infrastructure). Haikuform has not completed its own SOC 2 audit.
- Updated {UPDATED}.

## Key pages
{lines.replace(": ", "")}
""")
    write_text("vercel.json", '{\n  "cleanUrls": true,\n  "trailingSlash": false,\n  "headers": [{"source": "/assets/(.*)", "headers": [{"key": "Cache-Control", "value": "public, max-age=31536000, immutable"}]}]\n}\n')
    write_text(f"{INDEXNOW_KEY}.txt", INDEXNOW_KEY)

INDEXNOW_KEY = "6f1c2a9e4b7d4e0f8a3c5b2d1e9f7a6c"

def preview_copy():
    """A copy with relative links (…/index.html) so it opens from files or a preview host."""
    src, dst = OUT, os.path.join(os.path.dirname(OUT), "preview")
    if os.path.exists(dst): shutil.rmtree(dst)
    shutil.copytree(src, dst)
    for fp in glob.glob(dst + "/**/*.html", recursive=True):
        rel = os.path.relpath(fp, dst)
        depth = rel.count("/")
        up = "../" * depth if depth else "./"
        s = open(fp).read()
        def fix(m):
            attr, q, url = m.group(1), m.group(2), m.group(3)
            if url.startswith("//"): return m.group(0)
            path, _, frag = url.partition("#")
            path, _, query = path.partition("?")
            if path in ("", "/"): target = "index.html"
            elif path.startswith("/assets/") or re.search(r"\.\w{2,4}$", path): target = path.lstrip("/")
            else: target = path.strip("/") + "/index.html"
            return f'{attr}={q}{up}{target}{"#" + frag if frag else ""}{q}'
        s = re.sub(r'(href|src)=(["\'])(/[^"\']*)\2', fix, s)
        open(fp, "w").write(s)
    return dst

if __name__ == "__main__":
    if os.path.exists(OUT):
        for x in os.listdir(OUT):
            if x != "assets": shutil.rmtree(os.path.join(OUT, x)) if os.path.isdir(os.path.join(OUT, x)) else os.remove(os.path.join(OUT, x))
    for m in MODULES: m.build()
    # SEO page sets (guides, alternatives, comparisons): each runs in its own process because the sets share module names.
    import subprocess, json as _json, sys as _sys
    for _set in ["pillar", "set2", "set3", "set4", "set5"]:
        _r = subprocess.run([_sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "seo", "run.py"), _set], capture_output=True, text=True)
        if _r.returncode: raise SystemExit(f"SEO set {_set} failed:\n{_r.stderr}")
        PAGES.extend(tuple(x) for x in _json.loads(_r.stdout.strip().splitlines()[-1]))
    import seo_links; seo_links.run(OUT)  # link SEO pages and site pages both ways
    not_found(); extras()
    if not os.environ.get("SITE_OUT"): preview_copy()
    print(len(PAGES), "pages")
