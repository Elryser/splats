# Recalcul indépendant : aucune ligne de SPLATS, les définitions seulement. Wilson et la régression viennent de scipy et scikit-learn.
import json,sqlite3,sys,glob
import numpy as np
from scipy.stats import binomtest
from sklearn.linear_model import LogisticRegression
d=sys.argv[1]; o=json.load(open(d+"/out.json")); db=sqlite3.connect(glob.glob(d+"/**/*.db",recursive=True)[0]); db.row_factory=sqlite3.Row
M=[dict(r) for r in db.execute("select * from matches order by played_at,key")]
print("matchs",len(M),o["n"])
# 1. taux et intervalles par map et par mode
bad=n=0
for row in o["heat"]["rows"]:
    for c in row["cells"]:
        g=[m for m in M if m["stage_id"]==row["stageId"] and m["rule"]==c["rule"] and m["outcome"]!="excluded" and m["mode"]!="private"]
        g2=[m for m in M if m["stage_id"]==row["stageId"] and m["rule"]==c["rule"] and m["outcome"]!="excluded"]
        g=g if len(g)==c["wr"]["n"] else g2
        w=sum(m["outcome"]=="win" for m in g); n+=1
        if not g: bad+=c["wr"]["n"]!=0; continue
        ci=binomtest(w,len(g)).proportion_ci(method="wilson")
        if (w,len(g))!=(c["wr"]["wins"],c["wr"]["n"]) or abs(ci.low-c["wr"]["ci"]["lo"])>2e-4 or abs(ci.high-c["wr"]["ci"]["hi"])>2e-4: bad+=1
print("Wilson :",n,"cases,",bad,"différentes")
# 2. forme, armes avec au moins 15 matchs sur le mode
from collections import defaultdict
G=defaultdict(list)
for m in M:
    if m["outcome"]=="excluded" or m["duration_sec"]<60 or m["kills"] is None or m["deaths"] is None: continue
    t=m["duration_sec"]/60; G[(m["weapon_id"],m["rule"])].append((m["key"],(m["kills"]+(m["assists"] or 0))/t,m["deaths"]/t,(m["specials"] or 0)/t,m["paint"]/t))
diff=[]
for g in G.values():
    if len(g)<15: continue
    X=np.array([x[1:] for x in g]); mu=X.mean(0); s=np.maximum(np.maximum(X.std(0,ddof=1),abs(mu)*.05),1e-6)
    r=((X-mu)/s)@np.array([1,-1,.5,.5]); v=np.clip(50+15*(r-r.mean())/r.std(ddof=1),0,100)
    diff+=[abs(a-o["form"][k[0]]) for a,k in zip(v,g)]
print("Forme :",len(diff),"matchs, écart max",round(max(diff),2),"point (arrondi compris)")
# 3. facteurs
R=[]
for m in M:
    if m["outcome"] not in("win","loss"): continue
    p=db.execute("select * from players where account_id=? and match_key=? and is_self=1",(m["account_id"],m["key"])).fetchone()
    if not p or p["kills"] is None or m["duration_sec"]<60: continue
    t=m["duration_sec"]/60; R.append([p["kills"]/t,(p["assists"] or 0)/t,p["deaths"]/t,(p["specials"] or 0)/t,p["paint"]/t,m["outcome"]=="win"])
R=np.array(R,float); X=(R[:,:5]-R[:,:5].mean(0))/R[:,:5].std(0); y=R[:,5]
c=LogisticRegression(C=1e6,max_iter=5000).fit(X,y).coef_[0]
S={f["stat"]:f for f in o["factors"]["factors"]}
print("Facteurs :",len(R),"matchs ici,",o["factors"]["n"],"chez SPLATS")
for k,v in zip(["kills","assists","deaths","specials","paint"],c): print(f"  {k:9} refait {v:+.3f}  SPLATS {S[k]['coef']:+.3f}  [{S[k]['lo']:+.2f} ; {S[k]['hi']:+.2f}]")
