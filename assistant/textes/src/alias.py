import json,re,sys
from collections import Counter,defaultdict
H=json.load(open("/home/claude/scratch/voix/hnoms.json"));A=defaultdict(Counter);names={}
for x in H:
    kind,rest=x["want"].split("~",1);key,name=rest.split("|",1);names[(kind,key)]=name
    t=" ".join(h["text"] for h in x["heard"])
    m=re.search(r"(?:contre|comptes?|comte) (?:le |la |les |l' ?|un |une )?(.*)$" if kind=="W" else r"\bsur (?:le |la |les |l' ?)?(.*)$",t)
    if m and m[1]: A[(kind,key)][m[1].strip()]+=1
json.dump([[k[0],k[1],names[k],dict(c)] for k,c in A.items()],open("/home/claude/scratch/voix/alias_fr.json","w"),ensure_ascii=False)
if len(sys.argv)>1:
    for (kind,key),c in list(A.items()): print(kind,names[(kind,key)],"→",dict(c))
