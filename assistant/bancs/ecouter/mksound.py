from t1base import *
import soundfile as sf,sys
d,t,s=VO[int(sys.argv[2])]
out=[np.zeros(8000,np.float32)]
for p in sys.argv[3:]:
    if p.startswith("~"): out.append(np.zeros(int(float(p[1:])*16000),np.float32))
    else: out.append(say(t,s,p))
x=np.concatenate(out+[np.zeros(8000,np.float32)]);(np.clip(x,-1,1)*32767).astype(np.int16).tofile(sys.argv[1]);print(len(x)/16000,"s")
