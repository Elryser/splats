# -*- coding: utf-8 -*-
import json,re,sys
sys.path.insert(0,"/home/claude/scratch/voix/src")
from fr_turns import T,CMD,C
P="/home/claude/splats/voice/lang/fr.json"
d=json.load(open(P,encoding="utf-8"))
have={x for s in d["ask"].values() for x in s.split(" / ")}
d["turns"]=[l for l in T.strip().split("\n")]+[x.strip() for l in CMD.split("\n") for x in l.split(" / ") if x.strip() and x.strip() not in have]
d["lists"]={k:v for k,v in C.items()}
json.dump(d,open(P,"w",encoding="utf-8"),ensure_ascii=False,indent=1);open(P,"a").write("\n");print(len(d["turns"]),{k:len(v.split(" / ")) for k,v in d["lists"].items()})
