from t1base import *
CMD=["j'en suis ou","c'est quoi la suite","je continue","note ce match","quelle arme je prends","c'est quoi les prochaines maps","silence","tais toi","je fais une pause","mon pronostic","mes défis","combien de points","comment j'ai joué","il reste combien de temps","je suis a combien","on en est ou dans le set","plus fort","moins fort","répète","merci"]
WAKE=["ce plat","plat","coach","hé coach"]
G=[f"{w} {c}" for w in WAKE for c in CMD]+["[unk]"]
P=["Splats, j'en suis où ?","Splats, c'est quoi la suite ?","Splats, je continue ?","Splats, note ce match.","Splats, quelle arme je prends ?","Coach, j'en suis où ?","Hé coach, c'est quoi les prochaines maps ?","Splats, silence.","Splats, on en est où dans le set ?","Splats, comment j'ai joué ?"]
N=["Je pense qu'il va falloir aller au magasin demain matin.","Attention à droite, il y a quelqu'un sur le toit !","On y va, on y va, poussez !","Putain mais c'est pas possible.","Tu veux manger quoi ce soir ?"]
tot=0;tt=0
for p in P+["---"]+N:
    if p=="---": print("=== phrases qui ne sont pas pour lui");continue
    print(p)
    for d,t,s in VO:
        x=say(t,s,p);t0=time.time();h=hear(x,G);dt=time.time()-t0;tot+=len(x)/16000+.9;tt+=dt
        print(f"   {d}{s}: {h}")
print("temps",round(tt/tot,2),"× la durée du son")
