# macOS : la voix coréenne naturelle, trois façons d'appeler
import json,random,subprocess,os,concurrent.futures as cf
random.seed(5);D=json.load(open("essai/noms/said-ko.json"));by={}
for s in D["said"]:
    if not s["slots"].get("map") and not s["slots"].get("weapon"): by.setdefault(s["ask"],[]).append(s)
os.makedirs("sons",exist_ok=True);res=[];jobs=[]
for ask,l in by.items():
    s=random.choice(l)
    for kind,nm in (("splats","스플래츠"),("coach","코치"),("coach","코치님")):
        f=f"sons/{len(res)}.wav";res.append({"ask":ask,"slots":s["slots"],"text":s["text"],"called":nm,"voice":"Yuna","name":kind,"file":f});jobs.append((f"{nm}, {s['text']}",f))
def one(j): return subprocess.run(["say","-v","Yuna","--data-format=LEI16@16000","-o",j[1],j[0]],capture_output=True,text=True)
with cf.ThreadPoolExecutor(6) as ex: bad=[r.stderr for r in ex.map(one,jobs) if r.returncode]
print(len(res),"sons,",len(bad),"ratés",bad[:3]);json.dump(res,open("sons/liste.json","w"),ensure_ascii=False)
