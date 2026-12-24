# fausses alertes : des phrases qui ne sont pas pour lui, à la suite, sans son nom
from t1base import *
import random,re
random.seed(3)
D=json.load(open("fr_said.json"));known=lambda p:all(w=="[unk]" or M.vosk_model_find_word(w)>=0 for w in p.split())
G=[p for p in D["phrases"] if known(p)]
UI=json.load(open("/home/claude/splats/app/ui/i18n/fr.json"));txt=[]
def walk(v):
    if isinstance(v,dict): [walk(x) for x in v.values()]
    elif isinstance(v,str):
        for s in re.split(r"(?<=[.!?]) +| // ",v):
            if 25<len(s)<140 and "{" not in s and "http" not in s and "SPLATS" not in s: txt.append(s)
walk(UI)
JEU="Putain mais il sort d'où lui ?|Attention derrière, derrière !|On pousse la tour, allez allez !|Mais non, j'étais déjà mort !|Il reste trente secondes, défendez la zone.|Quelqu'un a son spécial ?|Je le tiens, je le tiens. Ah non.|Allez, encore un point et c'est bon.|C'est plat ici, il n'y a rien pour se cacher.|Passe-moi le plat s'il te plaît.|On mange quoi ce soir ? Un plat de pâtes ?|Les assiettes plates sont dans le placard.|Tu as mis les plats dans le lave-vaisselle ?|Il y a quelqu'un à la porte, tu peux aller voir ?|Attends deux minutes, j'arrive tout de suite.|Maman, je finis mon match et je descends.|Oh la la, quel plat ce truc.|Je te rappelle après ma partie.|Mais pourquoi il recule celui-là ?|Reviens, reviens, ils sont quatre !".split("|")
S=random.sample(txt,360)+JEU*4;random.shuffle(S)
REC=vosk.KaldiRecognizer(M,16000,json.dumps(G,ensure_ascii=False));REC.SetWords(True)
out=[];td=0
for i,s in enumerate(S):
    d,t,k=VO[i%len(VO)];x=say(t,k,s);td+=len(x)/16000+0.6;pcm=(np.clip(np.concatenate([x,np.zeros(9600,np.float32)]),-1,1)*32767).astype(np.int16).tobytes()
    for j in range(0,len(pcm),3200):
        if REC.AcceptWaveform(pcm[j:j+3200]):
            r=json.loads(REC.Result())
            if r["text"]: out.append({"said":s,"heard":r})
json.dump(out,open("t4.json","w"),ensure_ascii=False);print(len(S),"phrases,",round(td/60,1),"minutes de parole,",len(out),"morceaux")
