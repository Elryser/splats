import vosk,glob
vosk.SetLogLevel(-1)
W={"en-us-0.15":"splat splats splash coach plats plat flats",
"fr-0.22":"plat plats plate plates platte splash coach place placent flatte ce ces hé",
"de-0.15":"platz plätze plats platt splash coach trainer hey spalt",
"es-0.42":"splats splat splash plat plató plató coach oye plaza esplat plats",
"it-0.22":"splat splash plat coach ehi piatti platz place",
"nl-0.22":"splats splat splash plats plat plaats coach hé hey",
"ja-0.22":"スプラッツ スプラッシュ スプラ スプラット プラッツ プラット コーチ ねえ",
"ko-0.22":"스플래츠 스플래시 스플랫 플랫 코치 야 스플 래츠",
"ru-0.22":"сплатс сплэш сплат плац платс тренер коуч эй",
"cn-0.22":"教练 教 练 斯 普 拉 茨 喷射 嘿"}
for m,ws in W.items():
    M=vosk.Model(f"m/vosk-model-small-{m}")
    print("VOC",m,{w:M.vosk_model_find_word(w)>=0 for w in ws.split()},flush=True)
