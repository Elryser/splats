# t5.py langue [phrases par intention] : reconnaissance de bout en bout dans une langue
import sys,json,random,time,os
from name import *
MOD={"en":"en-us-0.15","de":"de-0.15","it":"it-0.22","ru":"ru-0.22","es":"es-0.3","fr":"fr-0.22","zh-CN":"cn-0.3","nl":"nl-0.22","ja":"ja-0.22","ko":"ko-0.22"}
VOI={"en":[("vits-piper-en_US-libritts_r-medium",[0,77,300,600,800])],"de":[("vits-piper-de_DE-thorsten-medium",[0])],"it":[("vits-piper-it_IT-paola-medium",[0]),("vits-piper-it_IT-riccardo-x_low",[0])],"ru":[("vits-piper-ru_RU-irina-medium",[0]),("vits-piper-ru_RU-dmitri-medium",[0])],"es":[("vits-piper-es_ES-davefx-medium",[0]),("vits-piper-es_ES-sharvard-medium",[0,1])],"zh-CN":[("vits-piper-zh_CN-huayan-medium",[0])],"nl":[("vits-piper-nl_BE-nathalie-medium",[0])]}
NAME={"en":{"splats":["Splats","Hey Splats"],"coach":["Coach"]},"de":{"splats":["Splats","Hey Splats"],"coach":["Coach"]},"it":{"splats":["Splats","Ehi Splats"],"coach":["Coach"]},"ru":{"splats":["Сплатс","Эй Сплатс"],"coach":["Тренер"]},"es":{"splats":["Splats","Oye Splats"],"coach":["Coach"]},"zh-CN":{"splats":["斯普拉茨"],"coach":["教练"]},"nl":{"splats":["Splats","Hé Splats"],"coach":["Coach"]},"fr":{"splats":["Splats"],"coach":["Coach"]}}
def known(M,w):
    if M.vosk_model_find_word(w)>=0: return [w]
    wide=any(ord(c)>=0x1000 for c in w)
    if not wide and "'" not in w: return None
    n=len(w);best=[None]*(n+1);best[0]=[]
    for i in range(1,n+1):
        for j in range(i-1,-1,-1):
            if best[j] is None or (best[i] is not None and len(best[j])+1>=len(best[i])): continue
            if not wide and j and w[j-1]!="'": continue
            if M.vosk_model_find_word(w[j:i])>=0: best[i]=best[j]+[w[j:i]]
    return best[n]
def grammar(M,P):
    out=[];lost=[]
    for p in P:
        o=[]
        for w in p.split():
            k=[w] if w=="[unk]" else known(M,w)
            if k is None: o=None;break
            o+=k
        (out.append(" ".join(o)) if o else lost.append(p))
    return out,lost
if __name__=="__main__":
    lang=sys.argv[1];n=int(sys.argv[2]) if len(sys.argv)>2 else 1;random.seed(5)
    D=json.load(open(f"noms/said-{lang}.json"));M=vosk.Model(("m/" if os.path.isdir("m") else "models/")+(("vosk-model-small-" if os.path.isdir("m") else "")+MOD[lang]))
    V=[(d.split("-")[3],load(d),s) for d,ids in VOI[lang] for s in ids];res_=[]
    ways={}
    for s in D["said"]:
        if all(known(M,w) for w in s["text"].split()): ways.setdefault(s["ask"],[]).append(s)
    miss=sorted({w for s in D["said"] if not s["slots"].get("map") and not s["slots"].get("weapon") for w in s["text"].split() if not known(M,w)});print(lang,"mots absents :",miss)
    print("noms de maps utilisables :",len({s["slots"]["map"] for s in ways.get("map",[])}),"/",len(D["maps"]),"armes",len({s["slots"]["weapon"] for s in ways.get("with",[])}),"/",len(D["weapons"]),"intentions sans aucune phrase :",[a for a in {s["ask"] for s in D["said"]} if a not in ways])
    for name in ("splats","coach"):
        G,lost=grammar(M,D[name]["phrases"]);R=vosk.KaldiRecognizer(M,16000,json.dumps(G,ensure_ascii=False));R.SetWords(True)
        for ask,l in ways.items():
            for s in random.sample(l,min(n,len(l))):
                for d,t,k in V:
                    nm=random.choice(NAME[lang][name]);x=say(t,k,f"{nm}, {s['text']}.");res_.append({"ask":ask,"slots":s["slots"],"said":f"{nm.replace(' ','_')} {s['text']}","voice":d+str(k),"name":name,"heard":hear(R,x)})
    json.dump(res_,open(f"noms/res-{lang}.json","w"),ensure_ascii=False)
