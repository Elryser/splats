from t5 import *
import subprocess
random.seed(7);M=vosk.Model("models/en-us-0.15");t=load("vits-piper-en_US-libritts_r-medium");ids=[0,20,77,150,300,411,600,800]
D=json.load(open("noms/said-en.json"));P=[s["text"] for s in random.sample([s for s in D["said"] if not s["slots"]],40)]
W="splits plots flats platz blasts plants splash plates slats spats flat splatter"
print([w for w in W.split() if M.vosk_model_find_word(w)<0])
clips=[(p,k,say(t,k,f"Splats, {p}.")) for p in P for k in random.sample(ids,3)]
base=[p for p in D["coach"]["phrases"] if not p.startswith("coach") and " coach" not in p]
said=[s["text"] for s in D["said"]]
def gram(names):
    out=list(base);seen=set()
    for n in names+["hey "+n for n in names]:
        out.append(n)
        for s in said:
            k=(n.split()[-1],s.split()[0])
            if k in seen: continue
            seen.add(k);out.append(n+" "+s)
    return out
for names in (["splat"],["splat","splits","plots","flats"],["splat","plots","flats","slats","spats"],["splat","slats","flats"],["splat","splits","plots","flats","blasts","plants","slats","platz"],["splat","splat s"],["splat","plat","flats","plots","splits","slats","blasts"]):
    G,_=grammar(M,gram(names));R=vosk.KaldiRecognizer(M,16000,json.dumps(G));ok=0;bad={}
    for p,k,x in clips:
        h=" / ".join(q["text"] for q in hear(R,x));f=[n for n in names if h.startswith(n+" ")]
        if f and h[len(max(f,key=len))+1:]==p: ok+=1
        else: bad[h.split()[0] if h else ""]=bad.get(h.split()[0] if h else "",0)+1
    print(names,f"{ok}/{len(clips)}",bad)
