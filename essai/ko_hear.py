import vosk,json,wave,os
import numpy as np
src=open("essai/hear.py").read();exec(src.split("L=json.load(open(\"sons/liste.json\"))")[0].replace("def pcm(f):","def pcm0(f):"))
L=json.load(open("sons/liste.json"));D=json.load(open("essai/noms/said-ko.json"));M=vosk.Model("m/vosk-model-small-ko-0.22")
try: # une deuxième voix naturelle, libre
    import sherpa_onnx as so
    d="kss";t=so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(vits=so.OfflineTtsVitsModelConfig(model=[os.path.join(d,f) for f in os.listdir(d) if f.endswith(".onnx")][0],tokens=d+"/tokens.txt",data_dir=d+"/espeak-ng-data"))))
    extra=[]
    for x in L+[{**y,"called":"코치님","file":y["file"].replace(".wav","n.wav")} for y in L if y["name"]=="coach"]:
        a=t.generate(f"{x['called']}, {x['text']}.",sid=0,speed=1.0);y=np.array(a.samples,np.float32);n=int(len(y)*16000/a.sample_rate);y=np.interp(np.arange(n)*a.sample_rate/16000,np.arange(len(y)),y)
        f=x["file"].replace(".wav","k.wav");w=wave.open(f,"wb");w.setnchannels(1);w.setsampwidth(2);w.setframerate(16000);w.writeframes((np.clip(y,-1,1)*32767).astype(np.int16).tobytes());w.close();extra.append({**x,"voice":"KSS","file":f})
    L+=extra
except Exception as e: print("pas de KSS",e)
def pcm(f):
    w=wave.open(f);x=np.frombuffer(w.readframes(w.getnframes()),np.int16);return np.concatenate([np.zeros(4800,np.int16),x,np.zeros(16000,np.int16)]).tobytes()
F=vosk.KaldiRecognizer(M,16000)
for i,x in enumerate(L):
    if i%9<3: print("   LIBRE",x["voice"],x["called"],x["text"],"→"," / ".join(q["text"] for q in hear(F,pcm(x["file"]))))
out=[]
for k in [k for k in D if k not in("said","maps","weapons")]:
    print("NOM",k,[(n,bool(all(known(M,w) for w in n.split()))) for n in D[k]["wake"]][:12])
    R=vosk.KaldiRecognizer(M,16000,json.dumps(grammar(M,D[k]["phrases"]),ensure_ascii=False));R.SetWords(True)
    for x in L:
        if k.startswith(x["name"]): out.append({**x,"set":k,"heard":hear(R,pcm(x["file"]))})
json.dump(out,open("essai/noms/res.json","w"),ensure_ascii=False)
