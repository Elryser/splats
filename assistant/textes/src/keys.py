import re,json,glob
d=json.load(open("/home/claude/splats/voice/lang/fr.json",encoding="utf-8"));say=set(d["say"])
used=set()
for f in glob.glob("/home/claude/splats/voice/*.ts"):
    s=open(f,encoding="utf-8").read()
    for m in re.finditer(r'(?:part|only)\((?:c, )?[^"`]{0,80}?"(?:up|soft|even)"(?: : "(?:up|soft|even)")*, ([^;]{0,200})',s):
        for k in re.findall(r'"([a-zA-Z][\w.]*)"',m[1].split("{")[0]): used.add(k)
    for m in re.finditer(r'(?:line|say)\(([^;{]{0,120})',s):
        for k in re.findall(r'"([a-zA-Z][\w.]*)"',m[1]): used.add(k)
print("manquent :",sorted(k for k in used if k not in say and not k in("up","even","soft")))
ask=set(d["ask"])
print("questions sans réponse écrite :",sorted(a for a in ask if a not in say and not a.startswith("do.") ))
