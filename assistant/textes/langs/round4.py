# 1.9.3 : le suivi des conseils donne les chiffres sans s'attribuer le mérite ; les facteurs vont avec les victoires, sans les causer.
import json
ROOT="/home/claude/splats/voice/lang/"
L=["fr","en","de","es","it","nl","ja","ko","ru","zh-CN","zh-TW"]
T={
"coach.didSoon":["C'est trop tôt pour le dire. Il me faut {n} matchs après chaque conseil. // Laisse-moi {n} matchs après un conseil, et je te dis si le chiffre a bougé.",
 "It's too early to say. I need {n} matches after each piece of advice.",None,None,None,None,None,None,None,None,None],
"coach.did.wr.yes":["Depuis mon conseil {where}, tu es à {x}, contre {y} avant. Ça monte, reste à voir si ça tient. // {where}, tu es passé de {y} à {x} sur {n} matchs. C'est mieux, même si ça ne vient peut-être pas du conseil.",
 "Since my advice {where}, you're at {x}, against {y} before. It's going up, let's see if it holds.",
 "Seit meinem Tipp bist du {where} bei {x}, vorher {y}. Es geht aufwärts, mal sehen, ob es hält.",
 "Desde mi consejo {where} estás en {x}, frente a {y}. Va a mejor, a ver si se mantiene.",
 "Dal mio consiglio {where} sei a {x}, contro {y}. Sale, vediamo se dura.",
 "Sinds mijn advies {where} zit je op {x}, tegen {y}. Het gaat omhoog, eens zien of het blijft.",
 "アドバイスのあと、{where}{x}だよ。前は{y}。上がってるね、続くか見てみよう。",
 "조언 뒤로 {where} {x}, 전엔 {y}였어요. 오르고 있어요, 이어지는지 봐요.",
 "После моего совета {where} {x}, раньше {y}. Растёт, посмотрим, удержится ли.",
 "{where}我提建议后是{x}，之前{y}。在上升，看看能不能保持。",
 "{where}我提建議後是{x}，之前{y}。在上升，看看能不能保持。"],
"coach.did.wr.no":["Pas encore {where} : {x}, contre {y} avant. On insiste, ou on change de méthode ? // {where}, pas mieux pour l'instant : {x}, contre {y} avant."]+[None]*10,
"coach.did.wr.same":["{where}, ça n'a pas bougé pour l'instant : {x}.","{where}, it hasn't moved so far: {x}.","Bisher hat sich {where} nichts bewegt: {x}.",None,None,"Er is {where} nog niets veranderd: {x}.",None,None,None,None,None],
"coach.did.death.yes":["Tu meurs moins depuis : {x} fois par match, contre {y} avant. À confirmer sur la durée. // Tes morts ont baissé : {x} au lieu de {y}. Après une mauvaise passe, ça remonte aussi tout seul : on verra si ça tient.",
 "You die less since then: {x} times a match, against {y} before. Let's see if it holds.",
 "Seitdem stirbst du seltener: {x} pro Match, vorher {y}. Mal sehen, ob es hält.",
 "Desde entonces mueres menos: {x} por partida, frente a {y}. A ver si se mantiene.",
 "Da allora muori meno: {x} a partita, contro {y}. Vediamo se dura.",
 "Sindsdien ga je minder dood: {x} per match, tegen {y}. Eens zien of het blijft.",
 "あれからデスが減ったよ。1試合{x}、前は{y}。続くか見てみよう。",
 "그 뒤로 덜 죽어요. 경기당 {x}, 전엔 {y}. 이어지는지 봐요.",
 "С тех пор умираешь реже: {x} за матч, раньше {y}. Посмотрим, удержится ли.",
 "从那以后阵亡少了：每场{x}次，之前{y}次。看看能不能保持。",
 "從那以後陣亡少了：每場{x}次，之前{y}次。看看能不能保持。"],
"coach.did.kill.yes":["Tu fais plus d'éliminations depuis : {x}, contre {y} avant.","You get more splats since then: {x}, against {y} before.","Seitdem machst du mehr Splats: {x}, vorher {y}.","Desde entonces haces más bajas: {x}, frente a {y}.","Da allora fai più splat: {x}, contro {y}.","Sindsdien maak je meer splats: {x}, tegen {y}.","あれからキルが増えたよ。{x}、前は{y}。","그 뒤로 킬이 늘었어요. {x}, 전엔 {y}.","С тех пор сплэтов больше: {x}, раньше {y}.","从那以后击倒多了：{x}，之前{y}。","從那以後擊倒多了：{x}，之前{y}。"],
"coach.did.special.yes":["Tu es à {x} spéciaux par match, contre {y} avant. Ça monte. // Tes spéciaux sont montés à {x}, contre {y}. Reste à tenir.",
 "You're at {x} specials a match, against {y} before. It's going up.","Du bist bei {x} Spezials pro Match, vorher {y}. Es geht aufwärts.","Estás en {x} especiales por partida, frente a {y}. Va a más.","Sei a {x} speciali a partita, contro {y}. Sale.","Je zit op {x} specials per match, tegen {y}. Het gaat omhoog.","スペシャルは1試合{x}回、前は{y}回。増えてるね。","스페셜이 경기당 {x}번, 전엔 {y}번. 늘고 있어요.","Спецприёмов за матч {x}, раньше {y}. Растёт.","每场{x}次特殊武器，之前{y}次。在上升。","每場{x}次特殊武器，之前{y}次。在上升。"],
"coach.did.paint.yes":["Tu encres plus depuis : {x} points par match, contre {y} avant.","You ink more since then: {x} points a match, against {y} before.","Seitdem färbst du mehr: {x} Punkte pro Match, vorher {y}.","Desde entonces entintas más: {x} puntos por partida, frente a {y}.","Da allora inchiostri di più: {x} punti a partita, contro {y}.","Sindsdien inkt je meer: {x} punten per match, tegen {y}.","あれから塗りが増えたよ。1試合{x}、前は{y}。","그 뒤로 더 많이 칠해요. 경기당 {x}, 전엔 {y}.","С тех пор красишь больше: {x} за матч, раньше {y}.","从那以后涂得更多：每场{x}，之前{y}。","從那以後塗得更多：每場{x}，之前{y}。"],
"coach.factor.death":["Tu meurs moins dans tes victoires : {x} par match, contre {y} dans tes défaites. // Regarde tes morts avant tes kills : {x} par match dans tes victoires, {y} dans tes défaites.",
 "You die less in your wins: {x} a match, against {y} in your losses.","In deinen Siegen stirbst du seltener: {x} pro Match, in Niederlagen {y}.","En tus victorias mueres menos: {x} por partida, frente a {y} en las derrotas.","Nelle vittorie muori meno: {x} a partita, contro {y} nelle sconfitte.","In je overwinningen ga je minder dood: {x} per match, tegen {y} bij verlies.","勝った試合はデスが少ないよ。勝ちは{x}、負けは{y}。","이긴 경기에선 덜 죽어요. 이길 땐 {x}, 질 땐 {y}.","В победах умираешь реже: {x} за матч, в поражениях {y}.","赢的比赛里阵亡更少：赢时{x}次，输时{y}次。","贏的比賽裡陣亡更少：贏時{x}次，輸時{y}次。"],
"coach.factor.kill":["Tu fais plus d'éliminations quand tu gagnes : {x}, contre {y} quand tu perds. // Quand tu gagnes, tu es à {x} éliminations. Quand tu perds, {y}. Sois plus actif tôt dans le match.",
 "You get more splats when you win: {x}, against {y} when you lose.","Wenn du gewinnst, machst du mehr Splats: {x}, sonst {y}.","Haces más bajas cuando ganas: {x}, frente a {y} cuando pierdes.","Quando vinci fai più splat: {x}, contro {y} quando perdi.","Als je wint maak je meer splats: {x}, tegen {y} als je verliest.","勝った試合はキルが多いよ。勝ちは{x}、負けは{y}。","이긴 경기에선 킬이 많아요. 이길 땐 {x}, 질 땐 {y}.","В победах сплэтов больше: {x}, в поражениях {y}.","赢的比赛里击倒更多：赢时{x}个，输时{y}个。","贏的比賽裡擊倒更多：贏時{x}個，輸時{y}個。"],
"coach.factor.special":["Tu lances plus de spéciaux quand tu gagnes : {x} par match, contre {y} quand tu perds. // Le détail qui ressort chez toi, ce sont les spéciaux : {x} dans tes victoires, {y} dans tes défaites.",
 "You use more specials when you win: {x} a match, against {y} when you lose.","Wenn du gewinnst, setzt du mehr Spezials ein: {x} pro Match, sonst {y}.","Usas más especiales cuando ganas: {x} por partida, frente a {y} cuando pierdes.","Quando vinci usi più speciali: {x} a partita, contro {y} quando perdi.","Als je wint gebruik je meer specials: {x} per match, tegen {y} als je verliest.","勝った試合はスペシャルが多いよ。勝ちは{x}回、負けは{y}回。","이긴 경기에선 스페셜을 더 써요. 이길 땐 {x}번, 질 땐 {y}번.","В победах спецприёмов больше: {x} за матч, в поражениях {y}.","赢的比赛里特殊武器用得更多：赢时{x}次，输时{y}次。","贏的比賽裡特殊武器用得更多：贏時{x}次，輸時{y}次。"],
"coach.factor.paint":["Tu encres plus quand tu gagnes : {x} dans tes victoires, {y} dans tes défaites. // Ton encrage change avec le résultat : {x} points quand tu gagnes, {y} quand tu perds.",
 "You ink more when you win: {x} in your wins, {y} in your losses.","Wenn du gewinnst, färbst du mehr: {x} in Siegen, {y} in Niederlagen.","Entintas más cuando ganas: {x} en las victorias, {y} en las derrotas.","Quando vinci inchiostri di più: {x} nelle vittorie, {y} nelle sconfitte.","Als je wint inkt je meer: {x} bij winst, {y} bij verlies.","勝った試合は塗りが多いよ。勝ちは{x}、負けは{y}。","이긴 경기에선 더 많이 칠해요. 이길 땐 {x}, 질 땐 {y}.","В победах красишь больше: {x}, в поражениях {y}.","赢的比赛里涂得更多：赢时{x}，输时{y}。","贏的比賽裡塗得更多：贏時{x}，輸時{y}。"],
"factors.assists":["Tes assistances : {x} quand tu gagnes, {y} quand tu perds.","Your assists: {x} when you win, {y} when you lose.","Deine Assists: {x}, wenn du gewinnst, {y}, wenn du verlierst.","Tus asistencias: {x} cuando ganas, {y} cuando pierdes.","I tuoi assist: {x} quando vinci, {y} quando perdi.","Je assists: {x} als je wint, {y} als je verliest.","アシストだね。勝った試合は{x}、負けた試合は{y}。","어시스트예요. 이길 땐 {x}, 질 땐 {y}.","Помощь: {x} в победах, {y} в поражениях.","是助攻：赢的时候{x}，输的时候{y}。","是助攻：贏的時候{x}，輸的時候{y}。"],
"factors.specials":["Tes spéciaux : {x} par match quand tu gagnes, {y} quand tu perds. // Ce qui change surtout, ce sont tes spéciaux : {x} dans tes victoires, {y} dans tes défaites."]+[None]*10,
"factors.note":["Ça va avec tes victoires, sans prouver que c'est la cause. // Attention, ça peut aussi être parce que tu gagnes.","It goes along with your wins, it does not prove the cause.","Das geht mit deinen Siegen einher, beweist aber keine Ursache.","Va con tus victorias, pero no prueba la causa.","Va insieme alle tue vittorie, ma non prova la causa.","Het gaat samen met je overwinningen, maar bewijst geen oorzaak.","勝ちと一緒に動いてるだけで、原因とは限らないよ。","승리와 함께 움직일 뿐, 원인이라는 증거는 아니에요.","Это идёт вместе с победами, но причину не доказывает.","这只是和胜利一起出现，不能证明是原因。","這只是和勝利一起出現，不能證明是原因。"],
"def.sure":["« Pas encore sûr », ça veut dire que l'écart peut venir du hasard. Pour dire « sûr », il me faut au moins 30 matchs et un écart bien net.","\"Not sure yet\" means the gap may be luck. To say \"sure\", I need at least 30 matches and a clear gap.","„Noch nicht sicher“ heißt, der Unterschied kann Zufall sein. Für „sicher“ brauche ich mindestens 30 Matches und einen klaren Abstand.","«Aún no seguro» quiere decir que la diferencia puede ser suerte. Para decir «seguro» necesito al menos 30 partidas y una diferencia clara.","«Non ancora sicuro» vuol dire che la differenza può essere un caso. Per dire «sicuro» mi servono almeno 30 partite e uno scarto netto.","“Nog niet zeker” betekent dat het verschil toeval kan zijn. Voor “zeker” heb ik minstens 30 matches en een duidelijk verschil nodig.","「まだ確かじゃない」は、偶然の差かもしれないってこと。「確か」と言うには30試合以上と、はっきりした差が必要だよ。","“아직 확실하지 않음”은 우연일 수 있다는 뜻이에요. “확실”이라고 하려면 30판 이상과 뚜렷한 차이가 필요해요.","«Пока не точно» значит, что разница может быть случайной. Чтобы сказать «точно», нужно не меньше 30 матчей и явная разница.","“还不确定”是说差距可能只是运气。要说“确定”，至少需要30场和明显的差距。","“還不確定”是說差距可能只是運氣。要說“確定”，至少需要30場和明顯的差距。"],
}
for i,l in enumerate(L):
    p=f"{ROOT}{l}.json"; raw=open(p,encoding="utf-8").read(); d=json.loads(raw)
    for k,v in T.items():
        assert len(v)==11,(k,len(v))
        if v[i] is not None: d["say"][k]=v[i]
    out=json.dumps(d,ensure_ascii=False,separators=(",",":")) if "\n" not in raw.strip() else None
    if out is None:
        import re
        ind=len(re.match(r"\{\n( +)",raw).group(1)) if re.match(r"\{\n( +)",raw) else 1
        out=json.dumps(d,ensure_ascii=False,indent=ind)
    open(p,"w",encoding="utf-8").write(out+("\n" if raw.endswith("\n") else ""))
print("round4",len(T))
