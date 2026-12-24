import sys,os,json,time
os.chdir("/home/claude/scratch/ecoute")
import vosk,numpy as np
vosk.SetLogLevel(-1);M=vosk.Model("models/fr-0.22");out=[]
G=json.load(open(sys.argv[1]));k=lambda p:all(w=="[unk]" or M.vosk_model_find_word(w)>=0 for w in p.split());t0=time.time();L=[p for p in G if k(p)];R=vosk.KaldiRecognizer(M,16000,json.dumps(L,ensure_ascii=False));R.SetWords(True);print("prêt en",round(time.time()-t0,2),"s,",len(L),"phrases,",len(json.dumps(L,ensure_ascii=False))//1000,"Ko")
a=np.load("/home/claude/scratch/voix/talk.npy");at=json.load(open("/home/claude/scratch/voix/talk.json"));t0=time.time()
for i in range(0,len(a),1600):
    if R.AcceptWaveform(a[i:i+1600].tobytes()):
        r=json.loads(R.Result())
        if r["text"]:
            s=r["result"][0]["start"];said=[x for t,x in at if t<=s+.3][-1];out.append({"said":said,"heard":r})
json.dump(out,open(sys.argv[2],"w"),ensure_ascii=False);print(len(out),"morceaux ;",round((time.time()-t0)/(len(a)/16000),3),"× la durée")
