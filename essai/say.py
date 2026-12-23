# sur macOS : les voix du système disent des phrases, dans dix langues
import json,random,subprocess,os,sys,concurrent.futures as cf
random.seed(11);out=subprocess.run(["say","-v","?"],capture_output=True,text=True).stdout.splitlines()
V={}
for l in out:
    a=l.split("#")[0].rsplit(None,1)
    if len(a)==2: V.setdefault(a[1].strip().replace("_","-"),[]).append(a[0].strip())
print({k:v for k,v in V.items() if k[:2] in("fr","en","de","es","it","nl","ru","ja","ko","zh")})
PICK={"fr":["fr-FR","fr-CA"],"en":["en-US","en-GB"],"de":["de-DE"],"es":["es-ES","es-MX"],"it":["it-IT"],"nl":["nl-NL","nl-BE"],"ru":["ru-RU"],"ja":["ja-JP"],"ko":["ko-KR"],"zh-CN":["zh-CN"]}
NAME={"fr":(["Splats","Splatt"],["Coach"]),"en":(["Splats"],["Coach"]),"de":(["Splats"],["Coach"]),"es":(["Splats"],["Coach"]),"it":(["Splats"],["Coach"]),"nl":(["Splats"],["Coach"]),"ru":(["Сплатс"],["Тренер"]),"ja":(["スプラッツ"],["コーチ"]),"ko":(["스플래츠"],["코치"]),"zh-CN":(["斯普拉茨","Splats"],["教练"])}
FUN={"Albert","Bad News","Bahh","Bells","Boing","Bubbles","Cellos","Good News","Jester","Organ","Superstar","Trinoids","Whisper","Wobble","Zarvox","Fred","Junior","Kathy","Ralph"}
os.makedirs("sons",exist_ok=True);jobs=[];res=[]
for lang,(a,b) in NAME.items():
    D=json.load(open(f"essai/noms/said-{lang}.json"));by={}
    for s in D["said"]:
        if not s["slots"].get("map") and not s["slots"].get("weapon"): by.setdefault(s["ask"],[]).append(s)
    voices=[v for loc in PICK[lang] for v in V.get(loc,[]) if v.split(" (")[0] not in FUN][:(4 if lang=="fr" else 2)]
    print(lang,voices)
    for ask,l in by.items():
        for v in voices:
            for kind,names in (("splats",a),("coach",b)):
                if kind=="coach" and v!=voices[0]: continue
                s=random.choice(l);nm=random.choice(names);f=f"sons/{len(res)}.wav";sep="、" if lang in("ja","zh-CN") else ", "
                res.append({"lang":lang,"ask":ask,"slots":s["slots"],"said":f"{nm} {s['text']}","voice":v,"name":kind,"file":f});jobs.append((v,f"{nm}{sep}{s['text']}",f))
def one(j): return subprocess.run(["say","-v",j[0],"--data-format=LEI16@16000","-o",j[2],j[1]],capture_output=True,text=True)
with cf.ThreadPoolExecutor(6) as ex:
    bad=[r.stderr for r in ex.map(one,jobs) if r.returncode]
print(len(res),"sons,",len(bad),"ratés",bad[:3]);json.dump(res,open("sons/liste.json","w"),ensure_ascii=False)
