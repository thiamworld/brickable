# Weekly popularity refresh: reads the public Brickset set pages (allowed by their robots.txt), one every 2 s.
# Usage: python3 -I popularity_update.py <project dir>
import json, re, sys, time, urllib.request, os
root = sys.argv[1]
nums = [s["number"] for s in json.load(open(os.path.join(root, "data/vault.json")))["sets"]] + [c["number"] for c in json.load(open(os.path.join(root, "data/catalog.json")))]
nums = list(dict.fromkeys(nums))
out_path = os.path.join(root, "data/popularity.json")
try: old = json.load(open(out_path)).get("sets", {})
except Exception: old = {}
sets, fail = {}, []
for i, n in enumerate(nums):
    try:
        req = urllib.request.Request(f"https://brickset.com/sets/{n}-1", headers={"User-Agent": "Mozilla/5.0 (generic client)"})
        h = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", "replace")
        m = re.search(r"([0-9.]+)</span>\s*<br />\s*<a[^>]*href='ratings\?set=" + n + r"-1'>([0-9,]+) ratings", h)
        if not m: raise ValueError("no rating block")
        sets[n] = {"ratings": int(m.group(2).replace(",", "")), "rating": float(m.group(1))}
    except Exception as e:
        fail.append(n)
        if n in old: sets[n] = old[n]
    time.sleep(4)
json.dump({"source": "brickset.com public set pages", "updated": time.strftime("%Y-%m-%d"), "sets": sets}, open(out_path, "w"), separators=(",", ":"))
print("ok", len(sets), "failed", fail)
