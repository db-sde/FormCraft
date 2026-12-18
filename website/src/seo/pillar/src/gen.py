import os, sys, shutil, importlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common, registry
from common import OUT, STATS
ONLY = sys.argv[1:]
mods = [f"p{n:02d}" for n in (1,2,4,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20)+tuple(range(21,43))]
for m in mods:
    if ONLY and m not in ONLY: continue
    try: mod = importlib.import_module(m)
    except ModuleNotFoundError: continue
    mod.build()
for k, v in STATS.items(): print(f"{k}: {v} words")
