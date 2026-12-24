"""capt.py avant|apres : Maps, Matchups, Performance, Sessions, Calendrier, sur la démo grossie (8 fois plus de matchs)."""
import sys,asyncio,sqlite3,glob,random,time,datetime,os
sys.path.insert(0,"/home/claude/scratch/v190");import look
from look import api,start,stop,page,D
from playwright.async_api import async_playwright
W=sys.argv[1];T="/home/claude/scratch/v193/"+W;os.makedirs(T,exist_ok=True)
COL=sys.argv[2] if len(sys.argv)>2 else None
def grossir():
    f=[x for x in glob.glob(D+"/*.db")][0];db=sqlite3.connect(f);db.row_factory=sqlite3.Row;random.seed(7)
    M=[dict(r) for r in db.execute("select * from matches")];P={}
    for r in db.execute("select * from players"): P.setdefault(r["match_key"],[]).append(dict(r))
    # des maps franchement bonnes ou mauvaises, les autres au hasard autour de 54 %
    B={}
    for i in range(1,9):
        for m in M:
            k=f'{m["key"]}x{i}';t=datetime.datetime.fromisoformat(m["played_at"].replace("Z","+00:00"))-datetime.timedelta(days=0,minutes=0,seconds=i*7);n={**m,"key":k,"played_at":t.isoformat().replace("+00:00","Z")}
            b=B.setdefault((m["stage_id"],m["rule"]),random.choice([.2,.36,.45,.5,.5,.54,.54,.58,.62,.72]))
            if m["mode"]!="private" and m["outcome"]!="excluded":
                w=random.random()<b;n["outcome"]="win" if w else "loss";n["judgement"]="WIN" if w else "LOSE"
            db.execute(f"insert or ignore into matches ({','.join(n)}) values ({','.join('?'*len(n))})",list(n.values()))
            for p in P.get(m["key"],[]):
                q={**p,"match_key":k};db.execute(f"insert or ignore into players ({','.join(q)}) values ({','.join('?'*len(q))})",list(q.values()))
    db.commit();print("matchs",db.execute("select count(*) from matches").fetchone()[0]);db.close()
async def main():
    p=start(d=os.environ.get("SRC","/home/claude/splats"));
    for _ in range(60):
        if api("GET","status")["sync"]["state"]=="ok": break
        time.sleep(1)
    stop(p);grossir();p=start(d=os.environ.get("SRC","/home/claude/splats"),keep=True);errs=[]
    try:
        if COL: api("POST","settings",{"colors":COL})
        async with async_playwright() as pw:
            b=await pw.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"]);u=f"http://127.0.0.1:{look.P}/"
            for nom,w,h,k in (("pc",1440,900,{}),("tel",390,844,{"device_scale_factor":2})):
                x=await page(b,w,h,errs,**k);await x.emulate_media(reduced_motion="reduce")
                for id_,url,clic in (("maps","#/maps",None),("table","#/maps",'text="Tableau"'),("matchups","#/analysis/matchups",None),("contre","#/analysis/matchups",'text="Contre ces armes"'),("perf","#/analysis/perf",None),("retenir","#/analysis/retenir",None),("mois","#/week/month-0",None),("sessions","#/sessions",None),("semaine","#/week",None),("saison","#/week/season-0",None)):
                    await x.goto(u+url);await x.wait_for_timeout(1500);await x.add_style_tag(content=".toast,.toasts,[class*=toast],.ach-first,.ach-toast{display:none!important}")
                    if clic:
                        try: await x.locator(clic).first.click(timeout=2500);await x.wait_for_timeout(900)
                        except Exception as e: print("clic raté",id_)
                    await x.screenshot(path=f"{T}/{nom}-{id_}{'-'+COL if COL else ''}.png",full_page=True)
                    d=await x.evaluate("document.documentElement.scrollWidth-innerWidth")
                    if d>0: print("déborde",nom,id_,d)
            await b.close()
    finally: stop(p)
    print("erreurs",errs)
asyncio.run(main())
