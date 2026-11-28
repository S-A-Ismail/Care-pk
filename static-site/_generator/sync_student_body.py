#!/usr/bin/env python3
# ============================================================
#  Pull the live Student Body (Google Apps Script feed) into
#  assets/data/student-body.json, so the list baked into about.html
#  (what search engines and no-JS visitors see) matches the website.
#      python3 _generator/sync_student_body.py && python3 _generator/build.py
#  Stdlib only. Keeps "feedUrl"; replaces "year" and "members".
#  Does nothing (exit 0) when feedUrl is empty.
# ============================================================
import json
import os
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = os.path.join(ROOT, "assets", "data", "student-body.json")

with open(PATH, encoding="utf-8") as f:
    data = json.load(f)

url = data.get("feedUrl")
if not url:
    print("student-body.json has no feedUrl yet; nothing to sync.")
    sys.exit(0)

req = urllib.request.Request(url, headers={"User-Agent": "care-site-sync"})
with urllib.request.urlopen(req, timeout=30) as r:   # Apps Script redirects once; urllib follows it
    feed = json.load(r)

cur = feed.get("current") or {}
members = [{"role": m.get("role", ""), "name": m["name"], "photo": m.get("photo"), "photoFallback": m.get("photoFallback")}
           for m in cur.get("members", []) if m.get("name")]
if not cur.get("year") or not members:
    sys.exit("Feed has no current Student Body; student-body.json left unchanged.")

new = {"feedUrl": url, "year": cur["year"], "members": members}
if new == data:
    print("Already up to date: Student Body %s." % cur["year"])
    sys.exit(0)

with open(PATH, "w", encoding="utf-8", newline="\n") as f:
    f.write('{\n  "feedUrl": %s,\n  "year": %s,\n  "members": [\n' % (json.dumps(url), json.dumps(cur["year"])))
    f.write(",\n".join("    " + json.dumps(m, ensure_ascii=False) for m in members))
    f.write("\n  ]\n}\n")
print("Updated student-body.json: %s, %d members. Now run build.py." % (cur["year"], len(members)))
