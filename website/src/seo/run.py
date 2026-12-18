# Runs one SEO page set's generator into the site's out/ and prints the pages it wrote (for the sitemap).
# Called by build.py: python3 seo/run.py <set>  (pillar, set2, set3, set4, set5)
import os, sys, json, runpy
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(HERE)
os.environ.setdefault("HF_SITE", SITE); os.environ.setdefault("HF_SEO", HERE)
os.environ.setdefault("SEO_OUT", os.environ.get("SITE_OUT") or os.path.join(SITE, "out"))
sys.path.insert(0, SITE)
import lib
src = os.path.join(HERE, sys.argv[1], "src")
sys.path.insert(0, src); sys.argv = [os.path.join(src, "gen.py")]
import io, contextlib
with contextlib.redirect_stdout(io.StringIO()):
    runpy.run_path(os.path.join(src, "gen.py"), run_name="__main__")
print(json.dumps(lib.PAGES))
