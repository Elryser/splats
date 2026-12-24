# reconnaissance : 2 phrases au hasard par intention × 5 voix, avec la vraie liste
from t1base import *
import random
random.seed(int(sys.argv[1]) if len(sys.argv)>1 else 1)
D=json.load(open("fr_said.json"));known=lambda p:all(w=="[unk]" or M.vosk_model_find_word(w)>=0 for w in p.split())
G=[p for p in D["phrases"] if known(p)];print("grammaire",len(G),"sur",len(D["phrases"]),"laissées",[p for p in D["phrases"] if not known(p)][:40])
by={}
for s in D["said"]: by.setdefault(s["ask"],[]).append(s)
names={"splats":["Splats","Splatte","Splatse"]}["splats"]
out=[];t0=time.time()
def hear2(x):
    r=REC;r.Reset()
    pcm=(np.clip(np.concatenate([np.zeros(4800,np.float32),x,np.zeros(16000,np.float32)]),-1,1)*32767).astype(np.int16).tobytes()
    o=[]
    for i in range(0,len(pcm),3200):
        if r.AcceptWaveform(pcm[i:i+3200]): o.append(json.loads(r.Result()))
    o.append(json.loads(r.FinalResult()));return [q for q in o if q["text"]]
REC=vosk.KaldiRecognizer(M,16000,json.dumps(G,ensure_ascii=False));REC.SetWords(True);print("prêt en",round(time.time()-t0,2),"s")
tt=0;td=0
for ask,l in by.items():
    for s in random.sample(l,min(2,len(l))):
        for d,t,k in VO:
            n=random.choice(names);x=say(t,k,f"{n}, {s['text']}.");t1=time.time();h=hear2(x);tt+=time.time()-t1;td+=len(x)/16000+1.3
            out.append({"ask":ask,"slots":s["slots"],"said":f"{n} {s['text']}","voice":d+str(k),"heard":h})
json.dump(out,open("t3.json","w"),ensure_ascii=False);print(len(out),"phrases dites,",round(tt/td,3),"× la durée")
