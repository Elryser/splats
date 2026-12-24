# -*- coding: utf-8 -*-
# La grande liste : toutes les tournures, réduites à celles qui apprennent une nouvelle suite de mots
import re,json,sys,random
sys.path.insert(0,"/home/claude/scratch/voix/src")
from fr_words import *; from fr_turns import *
V=set(open("/home/claude/scratch/voix/vocab_fr.txt").read().split("\n"))
D=json.load(open("/home/claude/scratch/ecoute/fr_said.json"))
def lst(s): return [x.strip() for x in s.split(" / ")]
def ways(s):
    m=re.search(r"\(([^()]*)\)",s)
    if not m: return [re.sub(r"\s+"," ",s).strip()]
    p=m[1].split("|"); return [w for x in (p if len(p)>1 else ["",m[1]]) for w in ways(s[:m.start()]+x+s[m.end():])]
def spoken(s): return re.sub(r"\s+"," ",re.sub(r"[^\w' -]+"," ",s.lower().replace("’","'"))).strip()
ui=json.load(open("/home/claude/splats/app/ui/i18n/fr.json",encoding="utf-8"));labels=[]
def walk(o,p=""):
    for k,v in o.items():
        q=f"{p}.{k}" if p else k
        if isinstance(v,dict): walk(v,q)
        elif not re.match(r"(deepcut|ticker|welcome|events|news|errors|ach\.n|ach\.d|status|update|states?|setup)\b",q) and "{" not in v and 1<=len(v.split())<=5 and len(v)<42: labels.append(v)
walk(ui);labels=sorted({spoken(x) for x in labels if spoken(x)})
maps=sorted({s["text"] for s in D["said"] if s["ask"]=="map" and " " in s["text"]} and {x for m in D["maps"] for x in [spoken(m["name"])]})
short=[w for s in D["said"] if "map" in s["slots"] and s["ask"]=="map" for w in [s["text"]] if len(w.split())<=3]
weap=[s["text"] for s in D["said"] if "weapon" in s["slots"] and s["ask"]=="with" and len(s["text"].split())<=4 and not re.match(r"(mes|je|et|mon|ma)\b",s["text"])]
C2={**C,"map":" / ".join(sorted(set(short))),"weapon":" / ".join(sorted(set(weap))),"rule":" / ".join(w for v in RULES.values() for x in lst(v) for w in ways(x)),"mode":" / ".join(w for v in MODES.values() for x in lst(v) for w in ways(x)),
 "label":" / ".join(labels),"page":" / ".join(sorted({"analyse","l'analyse","builds","matchups","performance","sessions","fatigue","rotations","accueil","l'accueil","réglages","équipe","profil","succès","badges","maîtrise","historique","revue","régie","maps","classement","méta","top cinq cents","calendrier","bilan","bilan du mois","bilan de la semaine","bilan de la saison","records","statistiques","pool de maps","set","courbe"}))}
C2["where"]=" / ".join([""]+[f"en {r}" for r in lst(C2["rule"])]+[f"sur {m}" for m in lst(C2["map"])]+[f"avec {a} {w}" for w,a in zip(lst(C2["weapon"]),["le","la","les","l'"]*50)]+[f"contre {a} {w}" for w,a in zip(lst(C2["weapon"]),["le","la","les","un"]*50)]+[f"en {m}" if not m.startswith(("match","en ")) else m for m in lst(C2["mode"])]+["en match x","en anarchie ouverte","en anarchie série","le week end"])
out=set();pairs=set()
def ok(w): return w in V or w=="[unk]"
def cutw(w):
    if ok(w): return [w]
    if "'" in w:
        a,b=w.split("'",1)
        if a+"'" in V: return [a+"'"]+(cutw(b) if b else [])
    return [w]
def put(t):
    t=re.sub(r"\s+"," ",t).strip()
    t=re.sub(r"' "," ",t) if False else t.replace("l' ","l'")
    ws=[y for x in t.split() for y in cutw(x)];t=" ".join(ws)
    if not ws or not all(ok(w) for w in ws): bad.append(t); return
    w=["<",*ws,">"];f=[(a,b) for a,b in zip(w,w[1:]) if (a,b) not in pairs]
    if f: out.add(t);pairs.update(f)
bad=[]
def fillin(t):
    m=re.findall(r"\{(\w+)\}",t)
    if not m: return [t]
    vals=[lst(C2[x]) for x in m];n=max(len(v) for v in vals);r=[]
    for v in vals: random.shuffle(v)
    for i in range(n):
        s=t
        for x,v in zip(m,vals): s=s.replace("{"+x+"}",v[i%len(v)],1)
        r.append(s)
    return r
random.seed(3)
asks=[s["text"] for s in D["said"]]
for a in asks: put(a)
n0=len(out)
for t in [l for l in T.strip().split("\n")]+[x for l in CMD.split("\n") for x in lst(l)]:
    for w in ways(t):
        for s in fillin(w): put(s)
wake=D["wake"];starts=sorted({p.split()[0] for p in out})
G=list(out)+[f"{n} {s}" for n in wake for s in starts]+wake+["[unk]"]
json.dump(G,open("/home/claude/scratch/voix/wide.json","w"),ensure_ascii=False)
voc={w for p in out for w in p.split()}
print(len(asks),"anciennes",n0,"→",len(out),"phrases,",len(G),"avec le nom ;",len(voc),"mots,",len(pairs),"suites ; écartées",len(bad));miss={}
for b in bad:
    for w in b.split():
        if not ok(w): miss[w]=miss.get(w,0)+1
print(sorted(miss.items(),key=lambda x:-x[1])[:150])
