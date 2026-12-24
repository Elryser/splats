import vosk,json,numpy as np,sherpa_onnx,glob,os,sys,time
vosk.SetLogLevel(-1)
def load(d):
    onnx=[f for f in glob.glob(f"tts/{d}/*.onnx")][0]
    c=sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(vits=sherpa_onnx.OfflineTtsVitsModelConfig(model=onnx,tokens=f"tts/{d}/tokens.txt",data_dir=f"tts/{d}/espeak-ng-data"),num_threads=2))
    return sherpa_onnx.OfflineTts(c)
def res(x,sr):
    if sr==16000: return x
    n=int(len(x)*16000/sr);return np.interp(np.arange(n)*sr/16000,np.arange(len(x)),x).astype(np.float32)
V=[(d,load(d)) for d in ("vits-piper-fr_FR-siwis-medium","vits-piper-fr_FR-tom-medium","vits-piper-fr_FR-upmc-medium","vits-piper-fr_FR-gilles-low")]
VO=[(d.split("-")[3],t,s) for d,t in V for s in range(t.num_speakers)]
print([(d,s,t.sample_rate) for d,t,s in VO])
P=["Splats, j'en suis où ?","Splats, c'est quoi la suite ?","Splats, je continue ?","Splats, note ce match.","Hé Splats, quelle arme je prends ?","Coach, j'en suis où ?","Hé coach, c'est quoi les prochaines maps ?","Splats, silence."]
M=vosk.Model("models/fr-0.22")
def hear(x,g=None,m=M):
    r=vosk.KaldiRecognizer(m,16000,json.dumps(g,ensure_ascii=False)) if g else vosk.KaldiRecognizer(m,16000)
    pcm=(np.clip(np.concatenate([np.zeros(4800,np.float32),x,np.zeros(9600,np.float32)]),-1,1)*32767).astype(np.int16).tobytes()
    out=[]
    for i in range(0,len(pcm),6400):
        if r.AcceptWaveform(pcm[i:i+6400]): out.append(json.loads(r.Result())["text"])
    out.append(json.loads(r.FinalResult())["text"]);return " ".join(o for o in out if o)
for p in P:
    print(p)
    for d,t,s in VO:
        a=t.generate(p,sid=s,speed=1.0);x=res(np.array(a.samples,np.float32),a.sample_rate)
        t0=time.time();h=hear(x);print(f"   {d}{s}: {h}   ({len(x)/16000:.1f}s en {time.time()-t0:.2f}s)")
