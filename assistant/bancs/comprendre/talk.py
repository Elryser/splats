# 23 minutes de paroles qui ne sont pas pour lui, gardées en un seul son
import sys,os,json,random,re
sys.path.insert(0,"/home/claude/scratch/ecoute");os.chdir("/home/claude/scratch/ecoute")
src=open("t4.py").read().split("REC=")[0];exec(src)
a=[];at=[];n=0
for i,s in enumerate(S):
    d,t,k=VO[i%len(VO)];x=np.concatenate([say(t,k,s),np.zeros(9600,np.float32)]);at.append([n/16000,s]);n+=len(x);a.append((np.clip(x,-1,1)*32767).astype(np.int16))
np.save("/home/claude/scratch/voix/talk.npy",np.concatenate(a));json.dump(at,open("/home/claude/scratch/voix/talk.json","w"),ensure_ascii=False);print(round(n/16000/60,1),"min")
