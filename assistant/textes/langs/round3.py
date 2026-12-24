# -*- coding: utf-8 -*-
# Troisième tour (1.9.2) : ce que 114 questions de plus ont montré. Une ligne par clé : section, clé, français, anglais, puis de¦es¦it¦nl¦ru¦ja¦ko¦zh.
ROWS=[]
def r(sec,key,fr,en,rest): ROWS.append((sec,key,fr,en,rest))
A=lambda *x:r("ask",*x)
W=lambda *x:r("words",*x)
Y=lambda *x:r("say",*x)

A("why","comment ça se fait que je (perde|perds) (autant|tout le temps|toujours|) / pourquoi je perds (autant|tout le temps|toujours) / (je n'|j'|)arrive plus à gagner / je gagne plus / je ne gagne plus / je perds (tout le temps|toujours|tout) / je fais que (de |)perdre",
 "why do i keep losing / i keep losing / i can't win anymore / i lose all the time / why am i losing so much / how come i lose so much",
 "warum verliere ich (so viel|ständig|immer) / ich verliere (ständig|nur noch|immer) / ich gewinne nicht mehr¦por qué pierdo (tanto|siempre) / siempre pierdo / no paro de perder / ya no gano¦perché perdo (così tanto|sempre) / perdo sempre / non riesco più a vincere / non vinco più¦waarom verlies ik (zo veel|steeds|altijd) / ik verlies (steeds|altijd) / ik win niet meer¦почему я (постоянно|всё время|так часто) проигрываю / я всё время проигрываю / я больше не выигрываю¦なんでこんなに負けるの / ずっと負けてる / 全然勝てない¦왜 이렇게 많이 져 / 계속 져 / 이길 수가 없어¦为什么我老是输 / 我一直输 / 我赢不了了")
A("coach","qu'est-ce que tu penses de (mon niveau|mon jeu|moi|ma façon de jouer) / tu penses quoi de (mon niveau|mon jeu|moi) / (donne-moi |)ton avis sur (mon niveau|mon jeu|moi) / analyse (mon jeu|mon niveau|mes matchs) / juge mon niveau",
 "what do you think of (my level|my play|me|my game) / (give me |)your opinion on (my level|my play) / analyze my (play|game|level) / how would you rate me",
 "was hältst du von (meinem niveau|meinem spiel|mir) / deine meinung zu meinem spiel / analysiere mein spiel / bewerte mein spiel¦qué opinas de (mi nivel|mi juego|mí) / qué piensas de mi juego / analiza mi juego¦cosa pensi (del mio livello|del mio gioco|di me) / analizza il mio gioco¦wat vind je van (mijn niveau|mijn spel|mij) / analyseer mijn spel¦что ты думаешь (о моей игре|о моём уровне|обо мне) / оцени мою игру¦私のプレイをどう思う / 私のプレイを分析して¦내 플레이 어떻게 생각해 / 내 실력 어떻게 생각해 / 내 플레이 분석해 줘¦你觉得我的水平怎么样 / 你觉得我打得怎么样 / 分析一下我的打法")
A("left","(à |)quelle heure (est |c'est |)la prochaine rotation / la prochaine rotation (est |c'est |)(à quelle heure|quand|dans combien de temps) / (quand est|c'est quand) la prochaine rotation",
 "what time is the next rotation / when is the next rotation / when does the next rotation start / how long until the next rotation",
 "wann ist die nächste rotation / um wie viel uhr ist die nächste rotation / wie lange noch bis zur nächsten rotation¦a qué hora es la próxima rotación / cuándo es la próxima rotación / cuánto falta para la próxima rotación¦a che ora è la prossima rotazione / quando è la prossima rotazione / quanto manca alla prossima rotazione¦hoe laat is de volgende rotatie / wanneer is de volgende rotatie / hoe lang nog tot de volgende rotatie¦во сколько следующая ротация / когда следующая ротация / сколько до следующей ротации¦次のローテーションは何時 / 次のローテーションはいつ¦다음 로테이션 몇 시야 / 다음 로테이션 언제야¦下一轮几点 / 下一轮什么时候 / 离下一轮还有多久")
A("now","on joue quoi (maintenant|là|en ce moment|) / il y a quoi (maintenant|là|en ce moment) / c'est quoi les maps de maintenant",
 "what are we playing (now|right now|) / what's on (now|right now)",
 "was spielen wir (jetzt|gerade|) / was läuft (jetzt|gerade)¦qué jugamos (ahora|) / qué hay ahora (mismo|)¦a cosa giochiamo (adesso|) / cosa c'è adesso¦wat spelen we (nu|) / wat is er nu¦во что играем (сейчас|) / что сейчас идёт¦今は何やってる / 今のステージは何¦지금 뭐 나와 / 지금 무슨 모드야¦现在打什么 / 现在是什么图")
A("mate","quel (coéquipier|mate|ami|pote) me fait (gagner|le plus gagner) / qui me fait gagner / quel (coéquipier|mate|ami|pote) me porte chance / avec (quel coéquipier|quel mate|quel pote) je gagne (le plus|)",
 "which teammate makes me win / which teammate do i win (the most |)with / who makes me win / which friend brings me luck",
 "mit welchem mitspieler gewinne ich (am meisten|) / wer bringt mir glück¦con qué compañero gano (más|) / qué compañero me hace ganar / quién me da suerte¦con quale compagno vinco (di più|) / quale compagno mi fa vincere / chi mi porta fortuna¦met welke teamgenoot win ik (het meest|) / wie brengt me geluk¦с каким союзником я выигрываю (чаще|) / кто приносит мне удачу¦誰と組むと勝てる / どの味方と相性がいい¦누구랑 하면 이겨 / 어떤 팀원이랑 잘 맞아¦和哪个队友赢得多 / 谁能带我赢")
A("peakwhen","quand est-ce que j'ai (atteint|fait|eu|battu) mon record (d'x p|) / (c'était|c'est) quand mon record (d'x p|) / mon record date de quand / quand j'ai atteint mon record / mon record c'était quand",
 "when did i (reach|hit|set|get) my (record|peak|best x p) / when was my (record|peak)",
 "wann war mein rekord / wann habe ich meinen rekord (erreicht|aufgestellt)¦cuándo (alcancé|conseguí|hice) mi récord / cuándo fue mi récord / de cuándo es mi récord¦quando ho (raggiunto|fatto) il mio record / di quando è il mio record¦wanneer heb ik mijn record (gehaald|gezet) / wanneer was mijn record¦когда я поставил (свой|) рекорд / когда был мой рекорд¦最高記録はいつ / 自己ベストはいつ¦내 최고 기록은 언제였어 / 최고 기록 언제 세웠어¦我的最高纪录是什么时候 / 我什么时候破的纪录")
A("bestday","quand (est-ce que |)je (joue le mieux|gagne le plus) dans la semaine / quel jour (est-ce que |)je (joue le mieux|gagne le plus) / (c'est quoi |quel est |)mon meilleur jour (de la semaine|)",
 "(which|what) day (of the week |)do i play best / when do i play best in the week / what's my best day (of the week|) / my best day (of the week|)",
 "an welchem (tag|wochentag) (spiele ich am besten|gewinne ich am meisten) / mein bester (wochentag|tag der woche)¦qué día (de la semana |)(juego mejor|gano más) / mi mejor día (de la semana|)¦in che giorno (della settimana |)(gioco meglio|vinco di più) / il mio giorno migliore (della settimana|)¦op welke dag (speel ik het best|win ik het meest) / mijn beste dag (van de week|)¦в какой день (недели |)я (играю лучше всего|чаще выигрываю) / мой лучший день (недели|)¦何曜日が一番勝てる / 調子がいい曜日は¦무슨 요일에 제일 (잘해|많이 이겨)¦我星期几打得最好 / 一周里哪天我赢得最多")
A("bestbuild","(c'est quoi |quel est |)le meilleur (build|stuff) (pour moi|à mettre|à porter|) / quel (build|stuff) (mettre|prendre|porter|je mets|je prends)",
 "what's the best build (for me|) / which build should i (use|wear) / the best gear for me / what gear should i wear",
 "welches ist der beste build (für mich|) / welchen build soll ich (nehmen|tragen)¦cuál es la mejor build (para mí|) / qué build me pongo / el mejor build para mí¦qual è la build migliore (per me|) / che build metto¦wat is de beste build (voor mij|) / welke build moet ik (dragen|nemen)¦какая сборка лучшая (для меня|) / какую сборку мне надеть¦私に一番いいギアは / どのギアをつければいい¦나한테 제일 좋은 세팅은 뭐야 / 어떤 세팅으로 할까¦最适合我的配装是什么 / 我该穿哪套配装")
A("defis","(c'est quoi |quels sont |)(les|mes) défis (en cours|du moment|actuels)",
 "(what are |)my current challenges / the current challenges",
 "(was sind |)meine aktuellen herausforderungen / die aktuellen herausforderungen¦(cuáles son |)mis retos actuales / los retos actuales¦(quali sono |)le mie sfide attuali / le sfide in corso¦(wat zijn |)mijn huidige uitdagingen / de huidige uitdagingen¦мои текущие задания / текущие задания¦今のチャレンジは¦지금 진행 중인 도전¦现在的挑战 / 正在进行的挑战")
A("defisleft","il reste combien de temps pour (les|mes|finir les|finir mes) défis / combien de temps (il reste |il me reste |)pour (les|mes|finir les|finir mes) défis / quand (finissent|se terminent|changent) (les|mes) défis / les défis (finissent|changent|se terminent) quand / (c'est |)quand (arrivent |)les prochains défis / quand est-ce que les défis (changent|finissent)",
 "how long do i have (left |)for my challenges / when do (the|my) challenges (end|change) / how much time is left for my challenges / when do the next challenges (start|come)",
 "wie lange habe ich noch für die herausforderungen / wann enden die herausforderungen / wann kommen die nächsten herausforderungen¦cuánto tiempo me queda para los retos / cuándo (acaban|terminan|cambian) los retos / cuándo llegan los próximos retos¦quanto tempo ho per le sfide / quando (finiscono|cambiano) le sfide / quando arrivano le prossime sfide¦hoe lang heb ik nog voor de uitdagingen / wanneer (eindigen|veranderen) de uitdagingen / wanneer komen de volgende uitdagingen¦сколько времени осталось на задания / когда (заканчиваются|меняются) задания / когда будут новые задания¦チャレンジはいつまで / チャレンジの残り時間は¦도전은 언제까지야 / 도전 시간 얼마나 남았어¦挑战还剩多少时间 / 挑战什么时候结束 / 挑战什么时候更新")
A("achtier","combien de succès (en |d'|de |){tier} (j'ai|) / (j'ai |)combien de succès {tier} / mes succès (en |){tier} / où j'en suis des succès {tier}",
 "how many {tier} achievements (do i have|) / my {tier} achievements",
 "wie viele {tier} erfolge (habe ich|) / meine erfolge in {tier}¦cuántos logros de {tier} (tengo|) / mis logros de {tier}¦quanti obiettivi di {tier} (ho|) / i miei obiettivi di {tier}¦hoeveel prestaties in {tier} (heb ik|) / mijn prestaties in {tier}¦сколько (у меня |)достижений {tier} / мои достижения {tier}¦{tier}の実績は何個 / {tier}の実績はいくつ¦{tier} 업적 몇 개야 / {tier} 업적 몇 개 있어¦我有几个{tier}成就 / {tier}成就有多少个")
A("do.clear","remets tout (comme avant|) / enlève tout / tout (remettre|afficher) / réinitialise (tout|les filtres) / sans filtre(s) / affiche tout",
 "clear everything / reset everything / no filters / show everything / put everything back",
 "alles zurücksetzen / ohne filter / zeig alles / alles anzeigen¦quita todo / restablece todo / sin filtros / muestra todo¦togli tutto / ripristina tutto / senza filtri / mostra tutto¦alles resetten / zonder filters / laat alles zien / alles tonen¦сбрось всё / без фильтров / покажи всё¦全部リセット / フィルターなし / 全部表示して¦전부 초기화 / 필터 없이 / 전부 보여 줘¦全部重置 / 不要筛选 / 显示全部")
A("upd","(c'est quoi |quelle est |)la dernière version (de splats|disponible|) / j'ai la dernière version / (est-ce que |)je suis à jour / (est-ce que |)c'est la dernière version",
 "what's the latest version (of splats|) / do i have the latest version / am i up to date / is this the latest version",
 "was ist die neueste version / habe ich die neueste version / bin ich auf dem neuesten stand¦cuál es la última versión / tengo la última versión¦qual è l'ultima versione / ho l'ultima versione¦wat is de nieuwste versie / heb ik de nieuwste versie¦какая последняя версия / у меня последняя версия¦最新バージョンは / 最新バージョンを使ってる¦최신 버전이 뭐야 / 최신 버전 맞아¦最新版本是什么 / 我是最新版本吗")
A("praise","(tu es|t'es) (gentil|sympa|drôle|mignon|intelligent|malin) / je t'aime / je t'adore",
 "you're (nice|kind|sweet|funny|smart) / i love you",
 "du bist (nett|lieb|lustig|schlau|süß) / ich mag dich¦eres (amable|majo|maja|gracioso|graciosa|listo|lista) / te quiero¦sei (gentile|simpatico|simpatica|divertente|intelligente) / ti voglio bene¦je bent (aardig|lief|grappig|slim) / ik hou van je¦ты (милый|милая|добрый|добрая|умный|умная|смешной|смешная) / я тебя люблю¦優しいね / 面白いね / 賢いね / 大好き¦착하네 / 재밌네 / 똑똑하네 / 사랑해¦你真好 / 你很聪明 / 你真有趣 / 我爱你")
A("insult","(tu es|t'es) (con|débile|idiot|stupide|inutile|chiant) / tu me casses les oreilles",
 "you're (an idiot|useless|annoying|dumb) / you suck",
 "du bist (dumm|blöd|nervig|nutzlos)¦eres (idiota|tonto|tonta|inútil|pesado|pesada)¦sei (stupido|stupida|inutile|noioso|noiosa|scemo|scema)¦je bent (dom|nutteloos|vervelend)¦ты (глупый|глупая|бесполезный|бесполезная|тупой|тупая)¦うざい / バカ / 役に立たない¦바보야 / 쓸모없어 / 짜증 나¦你真笨 / 你真没用 / 你好烦")
A("love","tu m'aimes (bien|) / est-ce que tu m'aimes (bien|) / (est-ce qu'|)on est amis / (tu es|t'es) mon (ami|pote)",
 "do you love me / do you like me / are we friends / are you my friend",
 "liebst du mich / magst du mich / sind wir freunde / bist du mein freund¦me quieres / te caigo bien / somos amigos / eres mi amigo¦mi vuoi bene / ti piaccio / siamo amici / sei mio amico¦hou je van me / vind je me leuk / zijn we vrienden / ben je mijn vriend¦ты меня любишь / я тебе нравлюсь / мы друзья / ты мой друг¦私のこと好き / 私たち友達だよね¦나 좋아해 / 우리 친구야¦你爱我吗 / 你喜欢我吗 / 我们是朋友吗")
A("date","quel jour on est / on est quel jour / quel jour sommes-nous / (c'est|on est) le combien (aujourd'hui|) / (c'est quoi |quelle est |)la date (d'aujourd'hui|du jour|) / on est quelle date",
 "what day is it (today|) / what's the date (today|) / what's today's date",
 "welcher tag ist heute / welches datum ist heute / der wievielte ist heute / was für ein tag ist heute¦qué día es (hoy|) / a qué día estamos / qué fecha es (hoy|)¦che giorno è (oggi|) / che data è (oggi|) / quanti ne abbiamo oggi¦welke dag is het (vandaag|) / welke datum is het (vandaag|)¦какой сегодня день / какое сегодня число / какая сегодня дата¦今日は何日 / 今日は何曜日 / 今日の日付は¦오늘 며칠이야 / 오늘 무슨 요일이야¦今天几号 / 今天星期几")
A("sing","chante / chante (une chanson|un truc|-moi une chanson|-moi quelque chose) / fais-moi une chanson / tu (sais|peux) chanter",
 "sing (a song|me a song|something|) / can you sing",
 "sing (ein lied|mir etwas vor|) / kannst du singen¦canta (una canción|algo|) / cántame algo / sabes cantar¦canta (una canzone|qualcosa|) / cantami qualcosa / sai cantare¦zing (een liedje|iets|) / kun je zingen¦спой (песню|) / спой мне / ты умеешь петь¦歌って / 何か歌って / 歌える¦노래해 줘 / 노래 불러 줘¦唱首歌 / 给我唱首歌 / 你会唱歌吗")
A("stress","je stresse / je suis (stressé|tendu|nerveux) / j'ai la pression / j'ai peur (de perdre|de jouer|de descendre|) / j'ai peur de perdre (mon x p|des points|mon rang) / je tremble / ça me stresse / j'ose pas (lancer|jouer)",
 "i'm (stressed|nervous|scared|tense) / i'm afraid (of losing|to play|) / i'm scared (to lose|of losing my x p|to play) / i feel the pressure / my hands are shaking",
 "ich bin (gestresst|nervös|angespannt) / ich habe angst (zu verlieren|zu spielen|) / ich zittere¦estoy (nervioso|nerviosa|estresado|estresada|tenso|tensa) / tengo miedo (de perder|a perder|a jugar|) / me tiemblan las manos¦sono (nervoso|nervosa|stressato|stressata|teso|tesa) / ho paura (di perdere|di giocare|) / mi tremano le mani¦ik ben (gestrest|nerveus|zenuwachtig|gespannen) / ik ben bang (om te verliezen|om te spelen|)¦я (нервничаю|волнуюсь) / мне страшно (проиграть|играть|) / я боюсь (проиграть|играть) / у меня трясутся руки¦緊張する / 緊張してる / 負けるのが怖い / 手が震える¦긴장돼 / 긴장했어 / 질까 봐 무서워 / 손이 떨려¦我好紧张 / 我很紧张 / 我怕输 / 压力好大 / 手在抖")
A("rage","j'ai perdu {n} points / je suis dégoûté j'ai perdu ({n} points|des points|mon rang) / j'ai perdu (des points|mon rang|plein de points)",
 "i lost {n} points / i just lost (points|my rank) / i'm gutted",
 "ich habe {n} punkte verloren / ich habe (punkte|meinen rang) verloren¦he perdido {n} puntos / he perdido (puntos|mi rango)¦ho perso {n} punti / ho perso (punti|il mio grado)¦ik heb {n} punten verloren / ik ben (punten|mijn rang) kwijt¦я потерял {n} очков / я потерял (очки|ранг)¦ポイントが下がった / ランクが下がった¦점수 떨어졌어 / 랭크 떨어졌어¦我掉分了 / 我掉段了")
A("joy","bien joué (à moi|à nous) / je suis (trop fort|le meilleur) / on est les meilleurs / je les ai (démontés|écrasés|éclatés) / j'ai (battu|explosé) mon record",
 "good job me / i'm (the best|so good|on fire) / we're the best / i crushed them / i beat my record",
 "ich bin (der beste|zu gut) / wir sind die besten / ich habe meinen rekord gebrochen¦soy (el mejor|la mejor|muy bueno) / somos los mejores / he batido mi récord¦sono (il migliore|la migliore|troppo forte) / siamo i migliori / ho battuto il mio record¦ik ben (de beste|te goed) / we zijn de besten / ik heb mijn record verbroken¦я (лучший|лучшая|крут) / мы лучшие / я побил свой рекорд¦私って最高 / 私たち最強 / 記録更新した¦내가 최고야 / 우리가 최고야 / 기록 깼어¦我太强了 / 我最强 / 我破纪录了")
A("forecast","qui va gagner (le prochain match|la prochaine partie|la prochaine|) / (est-ce que |)je vais gagner (le prochain match|la prochaine partie|la prochaine|ce soir|) / tu crois que je vais gagner",
 "who's going to win (the next match|the next one|) / am i going to win (the next match|the next one|tonight|) / will i win (the next match|the next one|)",
 "wer gewinnt das nächste match / gewinne ich das nächste match / werde ich gewinnen¦quién va a ganar la próxima partida / voy a ganar (la próxima|la próxima partida|)¦chi vincerà la prossima partita / vincerò (la prossima|la prossima partita|)¦wie gaat de volgende match winnen / ga ik (de volgende match |)winnen¦кто выиграет следующий матч / я выиграю (следующий матч|)¦次は勝てる / 次の試合は誰が勝つ¦다음 판 이길까 / 다음 경기 누가 이겨¦下一场谁会赢 / 我下一场会赢吗")

W("r.beats","me (met|mettent) en difficulté / me (donne|donnent) du mal / me (détruit|détruisent|défonce|défoncent|démonte|démontent)",
 "give(s) me a hard time / destroy me","zerstört mich / macht mir ärger¦me destroza(n)¦mi distrugge / mi distruggono¦maakt me kapot¦уничтожает меня¦に困ってる¦때문에 힘들어¦最克我")
W("m.special","lance (assez|trop|) (de |mes |)spéciaux / utilise (assez|trop|) (de |mes |)spéciaux","use (enough|my) specials","¦¦¦¦¦¦¦")
W("go.who","qui c'est / qui est ce","","¦¦¦¦¦¦¦")
W("go.where","comment (je|on) (partage|change|envoie|récupère|retrouve|ajoute|supprime) (de|) / comment (partager|changer de|envoyer|récupérer|retrouver|ajouter|supprimer)",
 "how (do i|to|can i) (share|send|switch|add|delete|remove|get back) / where (do|can) i find",
 "wie (teile|wechsle|schicke|finde|aktiviere|verbinde) ich¦cómo (comparto|cambio de|envío|encuentro|añado|conecto)¦come (condivido|cambio|invio|trovo|aggiungo|collego)¦hoe (deel|wissel|verstuur|vind|koppel) ik¦как (поделиться|сменить|отправить|найти|добавить|подключить)¦(を|)どうやって変える / (を|)どうやって共有する¦어떻게 공유해 / 어떻게 바꿔 / 어떻게 연결해¦怎么(分享|切换|更改|连接)")
W("go.on","mets(-moi) / mettre","put on / set to on","mach¦¦¦¦поставь¦¦¦")
W("v.howto","comment bien / comment mieux / je fais quoi / on fait quoi / qu'est-ce qu'(on|il faut) (fait|faire) / qu'est-ce que je (fais|dois faire)",
 "what (do|should) (i|we) do / what's the best way to","was (mache|tue) ich / was machen wir / wie macht man¦qué (hacemos|se hace|tengo que hacer) / cómo se hace¦cosa (facciamo|si fa|devo fare) / come si fa¦wat (doen we|doe je) / hoe doe je¦что мне делать / что делаем¦どうすればいい / はどうする¦어떻게 해 / 뭐 해야 돼¦该怎么做 / 怎么打")
W("s.numbers","(quand |)on est (moins nombreux|en infériorité|en sous-nombre|trois contre quatre|à trois) / moins nombreux / en infériorité (numérique|) / en sous-nombre / trois contre quatre / (quand |)(un mate est mort|mes mates sont morts)",
 "(when |)(we're|we are) (outnumbered|down a player) / outnumbered / three against four / (when |)my (teammate is|teammates are) dead",
 "in unterzahl / drei gegen vier / wenn ein mitspieler tot ist¦(cuando |)(estamos|somos) en inferioridad / en inferioridad / tres contra cuatro / (cuando |)somos menos¦in inferiorità / (quando |)siamo in meno / tre contro quattro¦in de minderheid / drie tegen vier / (als |)we met minder zijn¦в меньшинстве / трое против четверых / (когда |)нас меньше¦人数不利のとき / 人数不利 / 三対四¦인원이 적을 때 / 인원 불리할 때¦人数劣势 / 少一个人的时候 / 三打四")
W("s.open","(commencer|débuter|démarrer|attaquer) (un|le) match / (au|le) début (du match|d'un match|) / au départ / les premières secondes / la première minute",
 "(start|starting|open|opening) (a|the) match / at the (start|beginning) (of the match|of a match|) / the first (seconds|minute)",
 "(am anfang|zu beginn) (des matches|eines matches|) / ein match beginnen / die erste minute¦(empezar|comenzar) (una|la) partida / al (principio|empezar|comienzo) (de la partida|) / el primer minuto¦(iniziare|cominciare) (una|la) partita / all'inizio (della partita|) / il primo minuto¦een match beginnen / aan het begin (van de match|) / de eerste minuut¦начать матч / в начале (матча|) / первая минута¦試合の最初 / 試合開始 / 最初の一分¦경기 시작 / 초반에¦开局 / 比赛开始的时候 / 第一分钟")
W("s.end","(à |)la fin (du match|d'un match|) / (dans |)la dernière minute / les dernières secondes / (en |la |les |)prolongation(s) / finir (un|le) match",
 "(in |)the last minute / the final (minute|seconds) / at the end (of the match|) / (in |)overtime",
 "(in der |die |)letzten minute / die letzte minute / am ende (des matches|) / (in der |)verlängerung¦(en |)el último minuto / al final (de la partida|) / (en la |)prórroga¦(nel|l')ultimo minuto / alla fine (della partita|) / (ai |)supplementari¦(in |)de laatste minuut / aan het einde (van de match|) / (in de |)verlenging¦последняя минута / в последнюю минуту / в конце (матча|)¦ラスト一分 / 残り一分 / 試合の終わり / 延長戦¦마지막 일 분 / 경기 끝날 때 / 연장전¦最后一分钟 / 比赛快结束的时候 / 加时")
W("s.warmup","m'échauffe(r) / s'échauffer / (mon |l'|un |)échauffement / avant de (jouer|lancer) (en |)classé",
 "warm up / warming up / (a |my |)warm up / before (playing |)ranked",
 "aufwärmen / mich aufwärmen / das aufwärmen¦calentar / (el |)calentamiento¦riscaldarmi / (il |)riscaldamento / scaldarmi¦opwarmen / me opwarmen¦разминка / размяться¦ウォーミングアップ / ウォームアップ¦워밍업 / 몸 풀기¦热身")
W("s.loss","après (une défaite|plusieurs défaites|avoir perdu|deux défaites|trois défaites)",
 "after (a loss|losing|several losses|a few losses)",
 "nach (einer niederlage|mehreren niederlagen)¦después de (una derrota|perder|varias derrotas)¦dopo (una sconfitta|aver perso|più sconfitte)¦na (een nederlaag|meerdere nederlagen)¦после (поражения|нескольких поражений)¦負けた後 / 連敗した後¦지고 나서 / 연패했을 때¦输了以后 / 连败以后")
W("s.kill","gagner (mes|un|les) (duels|duel|combats|un contre un) / (mes|les|un) duels / mieux viser / viser mieux / ma visée",
 "win (my |)(duels|fights) / (my |the |)duels / aim better / my aim",
 "duelle gewinnen / (meine |)duelle / besser zielen¦ganar (los |mis |)duelos / (mis |los |)duelos / apuntar mejor / mi puntería¦vincere (i |)duelli / (i |)duelli / mirare meglio / la mia mira¦duels winnen / (mijn |)duels / beter mikken¦выигрывать дуэли / дуэли / лучше целиться / моя меткость¦撃ち合い / 対面 / エイム¦맞대결 / 일 대 일 / 에임¦对枪 / 单挑 / 瞄准 / 枪法")
W("s.review","(regarder|revoir|analyser|étudier) (mes|un|les|ses|mon) (replays|replay|matchs|match)",
 "(watch|review|analyze) (my|a|the) (replays|replay|matches|match)",
 "(meine |)replays (ansehen|anschauen|analysieren)¦(ver|revisar|analizar) (mis |una |)(repeticiones|repetición|partidas)¦(guardare|rivedere|analizzare) (i miei |un |i |le mie |)(replay|partite)¦(mijn |)replays (bekijken|analyseren)¦(смотреть|пересматривать|разбирать) (свои |)(повторы|матчи)¦リプレイの見方 / リプレイを見る / 試合を見返す¦리플레이 보는 법 / 리플레이 분석¦看回放 / 看录像 / 复盘")
W("s.weapon","choisir (une|mon|son|la bonne) arme / apprendre une (nouvelle |)arme / changer d'arme / maîtriser une arme",
 "choose (a|my|the right) weapon / learn a (new |)weapon / master a weapon",
 "eine (neue |)waffe (wählen|lernen) / die richtige waffe wählen¦elegir (un|mi) arma / aprender un arma (nueva|) / dominar un arma¦scegliere (un'|la mia |)arma / imparare un'arma (nuova|)¦een wapen kiezen / een (nieuw |)wapen leren¦выбрать оружие / освоить (новое |)оружие¦武器の選び方 / 新しい武器を覚える¦무기 고르는 법 / 새 무기 배우기¦选武器 / 学新武器")

r("pages","history","mes replays / les replays / mes codes replay / les codes replay / mes codes de replay / les codes de replay","my replays / the replays / my replay codes / the replay codes","meine replays / die replays¦mis repeticiones / los códigos de repetición¦i miei replay / i codici replay¦mijn replays / de replays¦мои повторы / коды повторов¦リプレイ / リプレイコード¦리플레이 / 리플레이 코드¦回放 / 回放代码")
A("softer","mets (le son|la voix|) moins fort","","¦¦¦¦¦¦¦")
A("louder","mets (le son|la voix|) plus fort","","¦¦¦¦¦¦¦")
Y("sessions","{n} {n#session|sessions} {where}, pour {m} {m#match|matchs}. En moyenne, ça fait {k} {k#match|matchs} et {left} par session. // {where}, tu as fait {n} {n#session|sessions} : {k} {k#match|matchs} et {left} en moyenne.",
 "{n} {n#session|sessions} {where}, for {m} {m#match|matches}. On average, {k} {k#match|matches} and {left} per session.",
 "{n} {n#Session|Sessions} {where}, mit {m} {m#Match|Matches}. Im Schnitt {k} {k#Match|Matches} und {left} pro Session.¦{n} {n#sesión|sesiones} {where}, con {m} {m#partida|partidas}. De media, {k} {k#partida|partidas} y {left} por sesión.¦{n} {n#sessione|sessioni} {where}, per {m} {m#partita|partite}. In media {k} {k#partita|partite} e {left} a sessione.¦{n} {n#sessie|sessies} {where}, met {m} {m#match|matches}. Gemiddeld {k} {k#match|matches} en {left} per sessie.¦{where} {n} {n#сессия|сессии|сессий}, матчей {m}. В среднем за сессию матчей {k}, {left}.¦{where}{n}セッション、{m}試合だよ。平均は1回{k}試合、{left}。¦{where} {n}세션, {m}판이에요. 평균 {k}판, {left}이에요.¦{where}{n}次，共{m}场，平均每次{k}场、{left}。")
Y("earn.badge","Le jeu demande ça : {text}. // Pour l'avoir : {text}.","The game asks for this: {text}.",
 "Das Spiel verlangt das: {text}.¦El juego pide esto: {text}.¦Il gioco chiede questo: {text}.¦Het spel vraagt dit: {text}.¦Игра просит вот что: {text}.¦ゲームの条件はこれ：{text}。¦게임 조건은 이거예요: {text}.¦游戏的条件是：{text}。")
Y("earn.have","Celui-là, tu l'as déjà : {text}.","You already have that one: {text}.",
 "Das hast du schon: {text}.¦Ese ya lo tienes: {text}.¦Quello ce l'hai già: {text}.¦Die heb je al: {text}.¦Он у тебя уже есть: {text}.¦それはもう持ってるよ：{text}。¦그건 이미 있어요: {text}.¦这个你已经有了：{text}。")
Y("earn.ach","{name} : {text}. Tu en es à {a} sur {b}.","{name}: {text}. You're at {a} out of {b}.",
 "{name}: {text}. Du bist bei {a} von {b}.¦{name}: {text}. Vas por {a} de {b}.¦{name}: {text}. Sei a {a} su {b}.¦{name}: {text}. Je zit op {a} van {b}.¦{name}: {text}. У тебя {a} из {b}.¦{name}：{text}。今は{b}のうち{a}だよ。¦{name}: {text}. 지금 {b} 중 {a}이에요.¦{name}：{text}。你现在是{a}，要到{b}。")
Y("where.account","Clique sur ton pseudo, tout en haut : tes comptes sont là.","Click your name at the top: your accounts are there.",
 "Klick oben auf deinen Namen: Da sind deine Konten.¦Haz clic en tu nombre, arriba: ahí están tus cuentas.¦Clicca sul tuo nome, in alto: lì ci sono i tuoi account.¦Klik bovenaan op je naam: daar staan je accounts.¦Нажми на своё имя вверху: там твои аккаунты.¦一番上の自分の名前を押してね。アカウントはそこにあるよ。¦맨 위에 있는 내 이름을 눌러요. 계정이 거기 있어요.¦点最上面你的名字，账号都在那里。")
W("go.where","(il faut|faut) (faire |)quoi pour (avoir|obtenir|débloquer) / qu'est-ce qu'il faut (faire |)pour (avoir|obtenir|débloquer)","how (do i|to|can i) (earn|unlock) / what do i need (to get|to unlock|for)",
 "wie (bekomme|kriege) ich / was brauche ich für¦cómo (consigo|obtengo|desbloqueo) / qué hace falta para¦come (ottengo|sblocco|prendo) / cosa serve per¦hoe (krijg|ontgrendel|haal) ik / wat heb ik nodig voor¦как (получить|открыть) / что нужно для¦の取り方 / どうやって取る / どうやって手に入れる¦어떻게 얻어 / 얻는 법¦怎么(获得|拿到|得到)")
W("q.least","au moins / ou plus","at least / or more","mindestens / oder mehr¦al menos / o más¦almeno / o più¦minstens / of meer¦не меньше / или больше¦以上¦이상¦至少 / 以上")
W("q.over","plus de","more than / over","mehr als¦más de¦più di¦meer dan¦больше¦より多く¦넘게¦超过")
A("worstmate","qui me fait perdre / quel (coéquipier|mate|ami|pote) me fait perdre / avec (qui|quel coéquipier|quel mate) je perds (le plus|) / (c'est qui |)mon pire (coéquipier|mate) / quel (coéquipier|mate|ami) me porte la poisse",
 "who makes me lose / which teammate makes me lose / who do i lose (the most |)with / my worst teammate",
 "mit wem verliere ich (am meisten|) / mein schlechtester mitspieler¦con quién pierdo (más|) / mi peor compañero¦con chi perdo (di più|) / il mio peggior compagno¦met wie verlies ik (het meest|) / mijn slechtste teamgenoot¦с кем я (чаще |)проигрываю / мой худший союзник¦誰と組むと負ける / 相性の悪い味方は¦누구랑 하면 져 / 제일 안 맞는 팀원은¦和谁一起输得最多 / 我最差的队友")
W("m.sum","à quel point (je suis|) (bon|fort|nul|mauvais)","","¦¦¦¦¦¦¦")
Y("fig.least","{v} {v#match|matchs} avec au moins {k} {what} {where}, sur {m}. // Au moins {k} {what} {where} : {v} {v#match|matchs} sur {m}.","{v} {v#match|matches} with at least {k} {what} {where}, out of {m}.",
 "{v} {v#Match|Matches} mit mindestens {k} {what} {where}, von {m}.¦{v} {v#partida|partidas} con al menos {k} {what} {where}, de {m}.¦{v} {v#partita|partite} con almeno {k} {what} {where}, su {m}.¦{v} {v#match|matches} met minstens {k} {what} {where}, van de {m}.¦{where} минимум {k} {what}: {v} {v#матч|матча|матчей} из {m}.¦{where}{what}{k}以上の試合は、{m}試合中{v}試合だよ。¦{where} {what} {k} 이상인 경기는 {m}판 중 {v}판이에요.¦{where}{what}至少{k}的有{v}场，共{m}场。")
A("salmon","(il y a |c'est quoi |c'est quand |)(une |la |le |un |)salmon run / (le |la |)(prochaine|prochain) salmon run / mes stats (en |de |)salmon run / tu connais le salmon run / combien de salmon run j'ai fait",
 "(is there |when is |what about |)(a |the |)salmon run / (the |)next salmon run / my salmon run stats",
 "(wann ist |gibt es |)(der |ein |)salmon run / meine salmon run statistik¦(hay |cuándo es |)(un |el |)salmon run / mis stats de salmon run¦(c'è |quando c'è |)(un |il |)salmon run / le mie statistiche salmon run¦(is er |wanneer is |)(een |de |)salmon run / mijn salmon run stats¦салмон ран / когда салмон ран / моя статистика салмон ран¦サーモンラン / サーモンランはいつ / サーモンランの成績¦새먼 런 / 연어런 / 새먼 런 언제야 / 내 새먼 런 기록¦鲑鱼跑 / 鲑鱼跑什么时候 / 我的鲑鱼跑数据")
Y("salmon","Je ne suis pas le Salmon Run, seulement les matchs contre d'autres joueurs. Pour ça, regarde dans l'appli Nintendo.","I don't follow Salmon Run, only matches against other players. For that, check Nintendo's own app.",
 "Salmon Run verfolge ich nicht, nur Matches gegen andere Spieler. Dafür gibt es die Nintendo-App.¦No sigo el Salmon Run, solo las partidas contra otros jugadores. Para eso, mira la aplicación de Nintendo.¦Non seguo la Salmon Run, solo le partite contro altri giocatori. Per quello c'è l'app di Nintendo.¦Salmon Run volg ik niet, alleen matches tegen andere spelers. Kijk daarvoor in de app van Nintendo.¦Салмон Ран я не отслеживаю, только матчи против других игроков. Для этого есть приложение Nintendo.¦サーモンランは見ていないんだ。見ているのはバトルだけ。ニンテンドーのアプリで確認してね。¦새먼 런은 안 봐요. 다른 플레이어와의 경기만 봐요. 그건 닌텐도 앱에서 확인해요.¦我不看鲑鱼跑，只看和其他玩家的比赛。那个请看任天堂的应用。")
A("last","","","¦¦¦¦¦前の試合はどうだった / さっきの試合はどうだった¦아까 경기 어땠어 / 방금 경기 어땠어¦刚才那场怎么样 / 刚才那局打得怎么样")
W("go.on","","back on","¦¦¦¦¦¦¦")
Y("stress","Respire. Un match, c'est quelques points, et ça se regagne. Joue juste la prochaine action. // Tout le monde a peur de descendre, même les meilleurs. Regarde ta map, pas tes points. // Souffle un coup, détends tes mains, et fais simple : encre, survis, aide ton mate.",
 "Breathe. One match is just a few points, and you can win them back. Think about the next play, nothing else. // Everyone's afraid of dropping, even the best. Look at your map, not at your points. // Take a breath, relax your hands, and keep it simple: ink, survive, help your teammate.",
 "Atme durch. Ein Match sind nur ein paar Punkte, und die holst du dir zurück. Denk nur an die nächste Aktion. // Jeder hat Angst abzurutschen, auch die Besten. Schau auf die Karte, nicht auf die Punkte.¦Respira. Una partida son unos pocos puntos, y se recuperan. Piensa solo en la próxima jugada. // Todo el mundo tiene miedo a bajar, hasta los mejores. Mira el mapa, no los puntos.¦Respira. Una partita sono pochi punti, e si recuperano. Pensa solo alla prossima azione. // Tutti hanno paura di scendere, anche i migliori. Guarda la mappa, non i punti.¦Adem even. Eén match is maar een paar punten, en die win je terug. Denk alleen aan de volgende actie. // Iedereen is bang om te zakken, ook de besten. Kijk naar je kaart, niet naar je punten.¦Выдохни. Один матч — это всего несколько очков, их можно вернуть. Думай только о следующем действии. // Упасть боятся все, даже лучшие. Смотри на карту, а не на очки.¦深呼吸しよう。1試合で動くのは少しだけ、また取り返せるよ。次の動きだけ考えよう。 // 下がるのは誰でも怖いよ、上手い人でもね。数字じゃなくてマップを見よう。¦숨 한번 쉬어요. 한 판에 움직이는 점수는 조금이고, 다시 딸 수 있어요. 다음 움직임만 생각해요. // 떨어지는 건 누구나 무서워요, 고수도요. 점수 말고 맵을 봐요.¦深呼吸。一场也就几分，还能赢回来。只想下一步就好。 // 谁都怕掉分，高手也一样。看地图，别看分数。")
Y("love","Je suis un logiciel, alors pas vraiment. Mais je suis de ton côté à chaque match. // Je reste un programme, moi. Par contre, tes victoires, je les compte toutes.",
 "I'm a piece of software, so not really. But I'm on your side in every match. // I'm just a program. I do count every one of your wins, though.",
 "Ich bin ein Programm, also nicht wirklich. Aber ich bin in jedem Match auf deiner Seite.¦Soy un programa, así que no exactamente. Pero estoy de tu lado en cada partida.¦Sono un programma, quindi non proprio. Però sono dalla tua parte in ogni partita.¦Ik ben een programma, dus niet echt. Maar ik sta bij elke match aan jouw kant.¦Я программа, так что не совсем. Но в каждом матче я на твоей стороне.¦私はソフトだから、人みたいにはいかないけど、どの試合でも味方だよ。¦저는 프로그램이라 사람 같지는 않아요. 그래도 모든 경기에서 같은 편이에요.¦我是个软件，不太一样。不过每一场我都站在你这边。")
Y("date","On est {date}. // C'est {date}.","It's {date}.","Heute ist {date}.¦Hoy es {date}.¦Oggi è {date}.¦Het is vandaag {date}.¦Сегодня {date}.¦今日は{date}だよ。¦오늘은 {date}이에요.¦今天是{date}。")
Y("sing","Je chante faux, je te préviens. On garde ça pour ta prochaine victoire. // Crois-moi, tu préfères que je compte tes victoires.",
 "I sing off-key, I'm warning you. Let's save it for your next win. // Trust me, you'd rather have me count your wins.",
 "Ich singe schief, ich warne dich. Heben wir uns das für deinen nächsten Sieg auf.¦Desafino mucho, te aviso. Lo dejamos para tu próxima victoria.¦Sono stonato, ti avviso. Lo teniamo per la tua prossima vittoria.¦Ik zing vals, ik waarschuw je. Dat bewaren we voor je volgende overwinning.¦Я фальшивлю, предупреждаю. Оставим это до твоей следующей победы.¦音痴なんだ、ごめんね。次に勝ったときのお楽しみにしよう。¦저는 음치예요, 미리 말할게요. 다음 승리 때 불러 줄게요.¦我五音不全，先说好。留到你下次赢了再唱吧。")
Y("achtier","En {name}, tu as {a} succès sur {b}. // {name} : {a} succès débloqués sur {b}.","{name}: {a} achievements out of {b}.","{name}: {a} von {b} Erfolgen.¦{name}: {a} logros de {b}.¦{name}: {a} obiettivi su {b}.¦{name}: {a} van de {b} prestaties.¦{name}: {a} достижений из {b}.¦{name}の実績は{b}個中{a}個だよ。¦{name} 업적은 {b}개 중 {a}개예요.¦{name}成就：{b}个里有{a}个。")
Y("defisleft","Il te reste {n} {n#jour|jours} pour finir tes défis, aujourd'hui compris. Les prochains arrivent lundi.","You have {n} {n#day|days} left for your challenges, today included. The next ones come on Monday.",
 "Du hast noch {n} {n#Tag|Tage} für deine Herausforderungen, heute mitgezählt. Die nächsten kommen am Montag.¦Te {n#queda|quedan} {n} {n#día|días} para tus retos, contando hoy. Los próximos llegan el lunes.¦Hai ancora {n} {n#giorno|giorni} per le tue sfide, oggi compreso. Le prossime arrivano lunedì.¦Je hebt nog {n} {n#dag|dagen} voor je uitdagingen, vandaag meegeteld. De volgende komen maandag.¦На задания {n#остался|осталось|осталось} {n} {n#день|дня|дней}, считая сегодня. Новые появятся в понедельник.¦チャレンジは今日を入れてあと{n}日。次は月曜日だよ。¦도전은 오늘까지 포함해서 {n}일 남았어요. 다음 도전은 월요일에 나와요.¦挑战还剩{n}天，算上今天。新的周一来。")
Y("peak.when","Ton plus haut en {rule}, c'est {n} : tu l'as atteint {date}. // {n} en {rule}, {date}. C'est ton plus haut.","Your highest in {rule} is {n}: you got there {date}.",
 "Dein Höchstwert in {rule} ist {n}: Den hattest du {date}.¦Tu máximo en {rule} es {n}: lo alcanzaste {date}.¦Il tuo massimo in {rule} è {n}: l'hai raggiunto {date}.¦Je hoogste in {rule} is {n}: dat haalde je {date}.¦Твой максимум, {rule}: {n}. Это было {date}.¦{rule}の最高は{n}。{date}に出したよ。¦{rule} 최고 점수는 {n}이고, {date}에 나왔어요.¦你在{rule}的最高是{n}，{date}打到的。")
Y("go.goalOff","C'est fait, tu n'as plus d'objectif en {rule}. // J'ai enlevé ton objectif en {rule}.","Done, no more goal in {rule}.","Erledigt, kein Ziel mehr in {rule}.¦Listo, ya no tienes objetivo en {rule}.¦Fatto, non hai più un obiettivo in {rule}.¦Klaar, je hebt geen doel meer in {rule}.¦Готово, цели в режиме «{rule}» больше нет.¦{rule}の目標を消したよ。¦{rule} 목표를 지웠어요.¦好了，{rule}的目标已经去掉。")
Y("go.goalNone","Tu n'as pas d'objectif en {rule}.","You don't have a goal in {rule}.","Du hast kein Ziel in {rule}.¦No tienes objetivo en {rule}.¦Non hai un obiettivo in {rule}.¦Je hebt geen doel in {rule}.¦В режиме «{rule}» цели нет.¦{rule}の目標はないよ。¦{rule} 목표가 없어요.¦你在{rule}没有目标。")
SMALL={"fr":"juste seulement vite quelque chose","en":"just only some something"}
# Écrit vite : les abréviations, comme elles se diraient.
B=lambda s:r"(?<![\p{L}'])(?:"+s+r")(?![\p{L}'])"
TYPED={"fr":[[B("jsuis|chuis|chui|jsui|chu"),"je suis"],[B("jai|jé|g"),"j'ai"],[B("jveux|jveut"),"je veux"],[B("jpeux|jpeut"),"je peux"],[B("jfais|jfé"),"je fais"],[B("jdois"),"je dois"],[B("jperds"),"je perds"],[B("jgagne"),"je gagne"],[B("jjoue"),"je joue"],[B("jvais"),"je vais"],[r"(?<![\p{L}'])(?<!il )(?:ya|y a|y'a)(?![\p{L}'])","il y a"],[B("pq|pourkoi"),"pourquoi"],[B("qd|kan|kand"),"quand"],[B("ds"),"dans"],[B("ke"),"que"],[B("ki"),"qui"],[B("koi|kwa"),"quoi"],[B("kel|kelle|kels|kelles"),"quel"],[B("mtn|mnt|mtnt"),"maintenant"],[B("bcp"),"beaucoup"],[B("tjr|tjrs|tt le temps"),"toujours"],[B("auj|ajd|ajrd"),"aujourd'hui"],[B("pr"),"pour"],[B("gg"),"bien joué"],[B("c"),"c'est"],[B("est ce que|esque|est-ce ke|eske"),"est-ce que"]],
"en":[[B("whats"),"what's"],[B("im"),"i'm"],[B("ive"),"i've"],[B("u"),"you"],[B("ur"),"your"],[B("r"),"are"],[B("pls|plz"),"please"],[B("wanna"),"want to"],[B("gonna"),"going to"],[B("cant"),"can't"],[B("dont"),"don't"],[B("hows"),"how's"],[B("whos"),"who's"],[B("rn"),"right now"],[B("gg"),"good job"]]}
# Ce que les pages abrègent encore, dit en entier : avant les règles de chaque langue.
ALOUD={
"fr":[[r"(\d)\+ déf\.",r"$1 défaites ou plus"],[r"(\d) déf\.",r"$1 défaites"],[r"(\d+) min \+",r"$1 minutes ou plus"],[r"(\d) p(?= encr|[\s.,)]*$)",r"$1 points"],[r"(\d)\+(?= \p{L})",r"$1 ou plus"]],
"en":[[r"(\d+)\+ min(?![\w])",r"$1 minutes or more"],[r"(\d)\+(?= \p{L})",r"$1 or more"],[r"Sp\.(?= )","Specials"]],
"de":[[r"(\d)\+(?= \p{L})",r"$1 oder mehr"],[r"(\d) Min\.",r"$1 Minuten"],[r"/ Min\.","pro Minute"],[r"ggü\.","gegenüber"],[r"Sp\.(?= )","Spezials"]],
"es":[[r"(\d+) min \+",r"$1 minutos o más"],[r"(\d)\+(?= \p{L})",r"$1 o más"],[r"% vict\.","porcentaje de victorias"],[r"[Ww]in %","porcentaje de victorias"],[r"máx\.","máximo"],[r"Esp\.(?= )","Especiales"]],
"it":[[r"(\d+) min \+",r"$1 minuti o più"],[r"(\d)\+(?= \p{L})",r"$1 o più"],[r"% vitt\.","percentuale di vittorie"],[r"Sp\.(?= )","Speciali"]],
"nl":[[r"(\d+)\+ min(?![\p{L}])",r"$1 minuten of meer"],[r"(\d)\+(?= \p{L})",r"$1 of meer"],[r"(\d) w\.",r"$1 matches"],[r"Sp\.(?= )","Specials"],[r"Max\.(?= )","Maximale"],[r"Nr\.(?= )","Nummer"]],
"ru":[[r"(\d+)\+ мин",r"$1 минут и больше"],[r"(\d)\+",r"$1 или больше"],[r"(\d) м\.",r"$1 матчей"],[r"Сп\.(?= )","Спецприёмы"],[r"Макс\.(?= )","Максимальная"],[r"/ мин(?!\p{L})","в минуту"],[r"(\d{4}) г\.",r"$1 года"]],
"ja":[[r"(\d+)\+連敗",r"$1連敗以上"],[r"(\d+)分\+",r"$1分以上"],[r"([^\s,、/]+) / 分",r"1分あたりの$1"],[r"約\+(?=\d)","約プラス"]],
"ko":[[r"[Ww]in %","승률"],[r"(\d+)\+연패",r"$1연패 이상"],[r"(\d+)분\+",r"$1분 이상"],[r"([^\s,/]+) / 분",r"분당 $1"]],
"zh-CN":[[r"连输 (\d+)\+ 场",r"连输$1场以上"],[r"(\d+)分钟\+",r"$1分钟以上"],[r"([^\s,，、/]+) / 分",r"每分钟$1"]],
}
# « Et la meilleure ? » : à entendre aussi. « Hé » et « et » se disent pareil.
LINKS={"fr":"hé"}
TURNS={
"fr":["(et|hé) la (meilleure|pire|suivante|deuxième|troisième)","(et|hé) le (meilleur|pire|suivant|deuxième|troisième)","(et|hé) les (meilleures|pires|meilleurs)","et mes {n} (meilleures|pires|meilleurs)"],
"en":["and the (best|worst|next|second|third) (one|)","and my {n} (best|worst)"],
"de":["und (die|der|das) (beste|schlechteste|nächste|zweite|dritte)","und meine {n} (besten|schlechtesten)"],
"es":["y el (mejor|peor|siguiente|segundo|tercero)","y la (mejor|peor|siguiente|segunda|tercera)","y mis {n} (mejores|peores)"],
"it":["e (il|la) (migliore|peggiore|prossima|prossimo|seconda|secondo|terza|terzo)","e le mie {n} (migliori|peggiori)"],
"nl":["en (de|het) (beste|slechtste|volgende|tweede|derde)","en mijn {n} (beste|slechtste)"],
"ru":["а (лучшая|худшая|лучший|худший|вторая|второй|третья|третий)","и (лучшая|худшая|лучший|худший)"],
"ja":["一番いいのは","一番悪いのは","じゃあ一番いいのは"],
"ko":["제일 좋은 건","제일 나쁜 건","그럼 제일 좋은 건"],
"zh-CN":["那最好的呢","那最差的呢","最好的呢","最差的呢"],
}
def add(R,T):
    for sec,key,fr,en,rest in ROWS:
        v=rest.split("¦"); assert len(v)==8,(sec,key,len(v))
        for l,x in {"fr":fr,"en":en,**dict(zip(T,v))}.items():
            x=x.strip()
            if not x: continue
            cur=R[l].setdefault(sec,{}).get(key)
            R[l][sec][key]=x if sec=="say" or not cur else cur+" / "+x
    for l,x in SMALL.items(): R[l]["small"]=(R[l].get("small","")+" "+x).strip()
