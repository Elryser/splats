import vosk,json,wave,sys,os
import numpy as np
vosk.SetLogLevel(-1)
MOD={"en":"en-us-0.15","de":"de-0.15","it":"it-0.22","ru":"ru-0.22","es":"es-0.42","fr":"fr-0.22","zh-CN":"cn-0.22","nl":"nl-0.22","ja":"ja-0.22","ko":"ko-0.22"}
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
    out=[]
    for p in P:
        o=[]
        for w in p.split():
            k=[w] if w=="[unk]" else known(M,w)
            if k is None: o=None;break
            o+=k
        if o: out.append(" ".join(o))
    return out
def pcm(f):
    w=wave.open(f);x=np.frombuffer(w.readframes(w.getnframes()),np.int16);return np.concatenate([np.zeros(4800,np.int16),x,np.zeros(16000,np.int16)]).tobytes()
def hear(r,b):
    r.Reset();o=[]
    for i in range(0,len(b),6400):
        if r.AcceptWaveform(b[i:i+6400]): o.append(json.loads(r.Result()))
    o.append(json.loads(r.FinalResult()));return [q for q in o if q["text"]]
L=json.load(open("sons/liste.json"));out=[]
for lang in sys.argv[1:] or [l for l in MOD if any(x['lang']==l for x in L)]:
    D=json.load(open(f"essai/noms/said-{lang}.json"));M=vosk.Model(f"m/vosk-model-small-{MOD[lang]}")
    miss=sorted({w for s in D["said"] if not s["slots"].get("map") and not s["slots"].get("weapon") for w in s["text"].split() if not known(M,w)});no={s["ask"] for s in D["said"]}-{s["ask"] for s in D["said"] if all(known(M,w) for w in s["text"].split())}
    maps={s["slots"]["map"] for s in D["said"] if s["ask"]=="map" and all(known(M,w) for w in s["text"].split())}
    print("LANGUE",lang,"mots absents",miss,"| sans aucune phrase",sorted(no),"| maps",len(maps),"/",len(D["maps"]))
    for name in ("splats","coach"):
        print("NOM",lang,name,[(n,bool(all(known(M,w) for w in n.split()))) for n in D[name]["wake"]][:12])
        G=grammar(M,D[name]["phrases"]);R=vosk.KaldiRecognizer(M,16000,json.dumps(G,ensure_ascii=False));R.SetWords(True);F=vosk.KaldiRecognizer(M,16000)
        T=[x for x in L if x["lang"]==lang and x["name"]==name]
        for i,x in enumerate(T):
            b=pcm(x["file"]);x["heard"]=hear(R,b);out.append(x)
            if i%7==0: print("   LIBRE",x["said"],"→"," / ".join(q["text"] for q in hear(F,b)))
json.dump(out,open("essai/noms/res.json","w"),ensure_ascii=False)
