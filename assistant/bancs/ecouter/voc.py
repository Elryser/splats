import vosk,sys
vosk.SetLogLevel(-1)
W={"fr-0.22":"splats splat splash plats plat squash coach hé hey ok dis assistant xp x p k.o. ko knockout pronostic score set match map maps palourdes bazookarpe zone zones défense expédition risquée pluie territoire guerre anarchie série ouvert challenge calibre deux mille encre badge badges succès défi défis fantôme discord obs live stream micro silence chut stop continue pause minute minutes cinq dix quinze volume plus fort moins répète merci bravo nul fatigué énervé marre énervée mort morts éliminations spéciaux arme armes rotation prochaine suite roller blaster dualies fuseur calligraphe".split(),
"en-us-0.15":"splats splat splash plats coach hey ok zones zone tower rainmaker clam clams blitz turf war anarchy series open challenge score set match map maps stage stages xp badge ghost forecast achievement achievements pause silence shush mute splatted deaths kills assists special specials weapon rotation next splattershot dualies splatling charger brella".split(),
"de-0.15":"splats splat splash platz coach hey ok okay turmkommando operation goldfisch herrschaft muschelchaos revierkampf anarchie serie offen match arena arenen punkte pause ruhe still herausforderung herausforderungen erfolge geist prognose waffe tode".split(),
"it-0.22":"splats splat splash coach ehi ok zona zone torre bazooka vongol vongole mischia anarchica serie aperta partita mappa mappe punteggio pausa silenzio sfida sfide obiettivi fantasma pronostico arma morti".split(),
"ru-0.22":"сплатс сплат сплэш платс коуч тренер эй зона зоны башня карп устрицы бой счёт счет сет матч карта карты пауза тихо испытания достижения призрак прогноз оружие смерти".split(),
"es-0.3":"splats splat splash coach oye ok pintazonas torre torreón pez dorado asalto almeja combate territorial caótico mapa mapas marcador set pausa silencio reto retos logros fantasma pronóstico arma muertes".split(),
"cn-0.3":"教练 比赛 地图 得分 组 暂停 安静 挑战 成就 幽灵 预测 武器 死亡 区域 塔 下一个 继续 喷射".split()}
for m,ws in W.items():
    M=vosk.Model(f"models/{m}")
    miss=[w for w in ws if M.vosk_model_find_word(w)<0]
    print(m,"absents :",miss)
