# chaque question du banc dite par des voix différentes ; gardées en fichiers pour tous les essais
import sys,os,json,random
sys.path.insert(0,"/home/claude/scratch/ecoute");os.chdir("/home/claude/scratch/ecoute")
SAY={"winrate":"ouinereïte","kills":"kils","kill":"kil","builds":"bildes","build":"bilde","scrims":"scrimes","scrim":"scrime","stuff":"steuf","ko":"ka o","xp":"ix pé","assists":"assistes","replay":"riplè","x ":"ix "}
def tts(q):
    import re
    for a,b in SAY.items(): q=re.sub(r"(?<!\w)"+a.strip()+r"(?!\w)",b,q)
    return q
from t1base import *
src,out,per=sys.argv[1],sys.argv[2],int(sys.argv[3]);os.makedirs(out,exist_ok=True);random.seed(7);meta=[]
L=[l.rstrip("\n").split(" | ") for l in open(src,encoding="utf-8") if l.strip() and not l.startswith("#")]
for i,(q,*w) in enumerate(L):
    for k,(d,t,s) in enumerate(random.sample(VO,per)):
        f=f"{out}/{i:03d}_{d}{s}.npy"
        if not os.path.exists(f): np.save(f,(np.clip(say(t,s,f"Splats, {tts(q)}.",random.choice([.95,1,1.08,1.15])),-1,1)*32767).astype(np.int16))
        meta.append({"i":i,"q":q,"want":w[0] if w else "","voice":f"{d}{s}","f":f})
json.dump(meta,open(f"{out}/meta.json","w"),ensure_ascii=False);print(len(meta))
