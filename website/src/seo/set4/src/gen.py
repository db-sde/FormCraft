import os, sys, importlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import zcommon
ONLY = sys.argv[1:]
for n in range(1, 21):
    m = f"s{n:02d}"
    if ONLY and m not in ONLY: continue
    try: mod = importlib.import_module(m)
    except ModuleNotFoundError: continue
    mod.build()
for k, v in zcommon.STATS.items(): print(f"{k}: {v} words")
