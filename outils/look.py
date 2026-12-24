"""look.py [port] : la page Succès, le Profil, le message de 1re synchro, la pastille, l'image, sur la démo."""
import asyncio,subprocess,os,time,json,urllib.request,signal,shutil,sys
from playwright.async_api import async_playwright
P=47190;D=f"/tmp/demo_{P}";S="/home/claude/splats";T="/home/claude/scratch/v190";E={**os.environ,"PATH":"/home/claude/tools/node_modules/.bin:"+os.environ["PATH"],"NO_COLOR":"1"}
def api(m,p,b=None):
    r=urllib.request.Request(f"http://127.0.0.1:{P}/api/{p}",method=m,headers={"x-splats":"1","content-type":"application/json"},data=None if b is None else json.dumps(b).encode())
    return json.load(urllib.request.urlopen(r))
def start(d=S,keep=False):
    if not keep: shutil.rmtree(D,ignore_errors=True)
    p=subprocess.Popen(["dn","run","-A","app/main.ts","--demo","--data",D,"--port",str(P)],cwd=d,env=E,stdout=open("/tmp/look190.log","w"),stderr=subprocess.STDOUT,start_new_session=True)
    for _ in range(160):
        try: print("SPLATS",api("GET","status")["version"]);return p
        except Exception: time.sleep(.5)
    raise SystemExit("pas démarré")
def stop(p): os.killpg(p.pid,signal.SIGTERM);p.wait()
async def page(b,w,h,errs,lang="fr-FR",**k):
    cx=await b.new_context(viewport={"width":w,"height":h},locale=lang,**k);await cx.add_init_script(f"localStorage.setItem('splats.langChosen','1')");x=await cx.new_page();x.on("pageerror",lambda e:errs.append(str(e)));x.on("console",lambda m:errs.append(m.text) if m.type=="error" and "404" not in m.text else None);return x
async def main():
    p=start();errs=[]
    try:
        for _ in range(60):
            if api("GET","status").get("ach"): break
            time.sleep(1)
        print("quiet",api("GET","status")["ach"]);d=api("GET","achievements");print(d["done"],d["points"],d["tiers"],d["low"])
        print([(a["name"],a["value"],a["max"]) for a in d["items"] if a["done"] and a["tier"] in "od"])
        async with async_playwright() as pw:
            b=await pw.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"]);u=f"http://127.0.0.1:{P}/"
            x=await page(b,1440,900,errs);await x.goto(u);await x.wait_for_timeout(2500);await x.screenshot(path=T+"/home.png")
            await x.goto(u+"#/profile");await x.wait_for_timeout(1500);await x.screenshot(path=T+"/profil.png",full_page=True)
            await x.goto(u+"#/achievements");await x.wait_for_timeout(1500);await x.screenshot(path=T+"/page.png",full_page=True);print("déborde",await x.evaluate("document.documentElement.scrollWidth-innerWidth"))
            await x.locator("button.ach-card.done").nth(2).click();await x.wait_for_timeout(1200);await x.screenshot(path=T+"/partage.png");await x.keyboard.press("Escape")
            await x.goto(u+"#/achievements/records");await x.wait_for_timeout(900);await x.screenshot(path=T+"/records.png")
            y=await page(b,390,844,errs,device_scale_factor=2);await y.goto(u+"#/achievements");await y.wait_for_timeout(1500);await y.screenshot(path=T+"/tel.png");print("tel déborde",await y.evaluate("document.documentElement.scrollWidth-innerWidth"))
            await y.goto(u+"#/profile");await y.wait_for_timeout(1500);await y.locator(".pf-ach").screenshot(path=T+"/tel-profil.png")
            await b.close()
    finally: stop(p)
    print("erreurs",errs)
if __name__=="__main__": asyncio.run(main())
