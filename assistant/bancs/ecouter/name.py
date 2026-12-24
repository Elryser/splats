import vosk,json,numpy as np,sherpa_onnx,glob,os,sys
vosk.SetLogLevel(-1)
def load(d):
    onnx=[f for f in glob.glob(f"tts/{d}/*.onnx")][0]
    return sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(vits=sherpa_onnx.OfflineTtsVitsModelConfig(model=onnx,tokens=f"tts/{d}/tokens.txt",data_dir=f"tts/{d}/espeak-ng-data"),num_threads=2)))
def res(x,sr):
    if sr==16000: return x
    n=int(len(x)*16000/sr);return np.interp(np.arange(n)*sr/16000,np.arange(len(x)),x).astype(np.float32)
def say(t,s,p,speed=1.0):
    a=t.generate(p,sid=s,speed=speed);return res(np.array(a.samples,np.float32),a.sample_rate)
def hear(r,x):
    r.Reset();pcm=(np.clip(np.concatenate([np.zeros(4800,np.float32),x,np.zeros(16000,np.float32)]),-1,1)*32767).astype(np.int16).tobytes();o=[]
    for i in range(0,len(pcm),3200):
        if r.AcceptWaveform(pcm[i:i+3200]): o.append(json.loads(r.Result()))
    o.append(json.loads(r.FinalResult()));return [q for q in o if q["text"]]
L={"en":("en-us-0.15",[("vits-piper-en_US-libritts_r-medium",[0,20,77,150,300,411,600,800])],["Splats, what's next?","Splats, how am I doing?","Hey Splats, which weapon should I use?"]),
"de":("de-0.15",[("vits-piper-de_DE-thorsten-medium",[0])],["Splats, wie geht es weiter?","Splats, wie läuft es?","Hey Splats, welche Waffe soll ich nehmen?","Splatz, wie steht es?"]),
"it":("it-0.22",[("vits-piper-it_IT-paola-medium",[0]),("vits-piper-it_IT-riccardo-x_low",[0])],["Splats, cosa viene dopo?","Splats, come sto andando?","Ehi Splats, che arma prendo?","Splaz, come va?"]),
"ru":("ru-0.22",[("vits-piper-ru_RU-irina-medium",[0]),("vits-piper-ru_RU-dmitri-medium",[0])],["Сплатс, что дальше?","Сплатс, как мои дела?","Эй Сплатс, какое оружие взять?","Сплэтс, что дальше?"]),
"es":("es-0.3",[("vits-piper-es_ES-davefx-medium",[0]),("vits-piper-es_ES-sharvard-medium",[0,1])],["Splats, ¿qué viene después?","Splats, ¿cómo voy?","Oye Splats, ¿qué arma cojo?","Esplats, ¿cómo voy?"]),
"zh":("cn-0.3",[("vits-piper-zh_CN-huayan-medium",[0])],["Splats，下一个地图是什么？","斯普拉茨，我打得怎么样？","教练，下一个地图是什么？"])}
if __name__=="__main__":
    for l in sys.argv[1:] or L:
        m,V,P=L[l];M=vosk.Model("models/"+m);R=vosk.KaldiRecognizer(M,16000);print("==",l)
        for d,ids in V:
            t=load(d)
            for s in ids:
                for p in P: print("  ",d.split("-")[3],s,p,"→"," / ".join(q["text"] for q in hear(R,say(t,s,p))))
