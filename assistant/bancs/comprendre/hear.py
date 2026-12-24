# ce que Vosk entend de chaque question : dictée libre, ou liste fermée (fichier json de phrases)
import sys,os,json,time,re
os.chdir("/home/claude/scratch/ecoute")
import vosk,numpy as np
from multiprocessing import Pool
vosk.SetLogLevel(-1)
d,mode,out=sys.argv[1],sys.argv[2],sys.argv[3];lang=sys.argv[4] if len(sys.argv)>4 else "fr-0.22"
meta=json.load(open(f"{d}/meta.json"))
def init():
    global R
    m=vosk.Model(f"models/{lang}")
    if mode=="libre": R=vosk.KaldiRecognizer(m,16000)
    else:
        G=json.load(open(mode));k=lambda p:all(w=="[unk]" or m.vosk_model_find_word(w)>=0 for w in p.split());L=[p for p in G if k(p)]
        if os.getpid()%2: print("liste",len(L),"sur",len(G),file=sys.stderr)
        R=vosk.KaldiRecognizer(m,16000,json.dumps(L,ensure_ascii=False))
    R.SetWords(True)
def one(x):
    a=np.load(x["f"]);pcm=np.concatenate([np.zeros(4800,np.int16),a,np.zeros(16000,np.int16)]).tobytes();R.Reset();o=[]
    for i in range(0,len(pcm),3200):
        if R.AcceptWaveform(pcm[i:i+3200]): o.append(json.loads(R.Result()))
    o.append(json.loads(R.FinalResult()));return {**x,"heard":[{"text":q["text"],"words":[[w["word"],round(w["conf"],2)] for w in q.get("result",[])]} for q in o if q["text"]]}
if __name__=="__main__":
    t=time.time()
    with Pool(2,init) as p: r=p.map(one,meta,chunksize=8)
    json.dump(r,open(out,"w"),ensure_ascii=False);print(len(r),"en",round(time.time()-t,1),"s")
