# -*- coding: utf-8 -*-
"""The eight other languages of the assistant, from the tables of this folder."""
import json, re, sys
from num2words import num2words
import opencc
D="/home/claude/scratch/voix/langs/"; L=["de","es","it","nl","ru","ja","ko","zh-CN"]
def table(*files):
    out={}
    for f in files:
        for l in open(D+f,encoding="utf-8"):
            if l.strip():
                k,v=l.rstrip("\n").split("=",1); out[k]=v.split("¦"); assert len(out[k])==8,(f,k)
    return out
SAY=table("t1.txt","t2.txt","t3.txt","t4.txt","t5.txt"); DE_MODE=lambda t:t.replace("im {mode}","im Modus {mode}"); ASK=table("a1.txt"); WORDS=table("w1.txt","w2.txt"); REST=table("r1.txt")

# ---------------------------------------------------------------- numbers
CJ="〇一二三四五六七八九"
def cjk(n,zh):
    if n==0: return "零" if zh else "〇"
    s=""; units=[(1000,"千"),(100,"百"),(10,"十")]; gap=False
    for v,u in units:
        d,n=divmod(n,v)
        if d:
            if gap and zh: s+="零"
            s+=("" if d==1 and (not zh or (v==10 and not s)) else CJ[d])+u; gap=False
        elif s: gap=True
    if n: s+=("零" if gap and zh else "")+CJ[n]
    return s
KO=["","일","이","삼","사","오","육","칠","팔","구"]
def ko(n):
    s=""
    for v,u in [(1000,"천"),(100,"백"),(10,"십")]:
        d,n=divmod(n,v)
        if d: s+=("" if d==1 else KO[d])+u
    return s+KO[n]
def said(l,n):
    if l=="ja": return cjk(n,False)
    if l=="zh-CN": return cjk(n,True)
    if l=="ko": return ko(n)
    w=num2words(n,lang=l)
    return " ".join(w.replace("-"," ").split()) if l in("ru",) else w
def numbers(l):
    out={str(n):said(l,n) for n in list(range(1,61))+[100,200]}
    out.update({"de":{"1":"eine / ein / eins / einem / einer"},"es":{"1":"un / una / uno","21":"veintiuno / veintiuna / veintiún"},"it":{"1":"un / una / uno"},"nl":{"1":"een / één"},"ru":{"1":"один / одну / одна / одного","2":"два / две / двух","3":"три / трех","4":"четыре / четырех","5":"пять / пяти","10":"десять / десяти","20":"двадцать / двадцати"},"ja":{},"ko":{"1":"일 / 한","2":"이 / 두","3":"삼 / 세","4":"사 / 네","5":"오 / 다섯","6":"육 / 여섯","7":"칠 / 일곱","8":"팔 / 여덟","9":"구 / 아홉","10":"십 / 열","11":"십일 / 열한","12":"십이 / 열두"},"zh-CN":{"2":"二 / 两"}}[l])
    if l=="zh-CN": out.update({"12":"十二","20":"二十"})
    return out
def big(l,n):
    a=said(l,n); h,r=divmod(n,100); w=[a]
    if n>=1000 and h%10 and l in("de","nl"):
        w.append(said(l,h)+("hundert" if l=="de" else "honderd")+(said(l,r) if r else ""))
    if l=="es": w.append(a.replace(" y "," y "))
    if l=="zh-CN" and n>=2000: w.append(a.replace("二千","两千"))
    if l=="zh-CN" and n>=1000 and r==0 and h%10: w.append(CJ[n//1000].replace("二","两")+"千"+CJ[h%10])
    if l=="ko" and 1000<=n<2000: w.append("일"+a)
    if l=="ja" and 1000<=n<2000: w.append("一"+a)
    return " / ".join(dict.fromkeys(w))

# ---------------------------------------------------------------- the small words, what sounds the same
SMALL={
"de":"ich mein meine meinen meinem meiner mir mich du dein deine deinen ist sind war waren bin hat habe hast haben der die das den dem des ein eine einen einem einer in im auf an am zu zum zur mit und oder was wie wer welche welcher welches welchen wo wann warum es da denn mal bitte noch so von vom für bei als kannst du sagen sag uns unser unsere wir man mache mach macht gibt um",
"es":"el la los las un una unos unas de del al a en con y o que qué cual cuál cuales cuáles cómo como mi mis tu tus me te se lo es son fue era he has ha hay yo por para cuando cuándo dónde donde dime dame eso esto muy tengo tienes tiene hago hice puedes está están estoy nuestro nuestra nuestros",
"it":"il lo la i gli le l' un un' una uno di d' del dell' della dei delle da dal dalla a al all' alla in nel nell' nella su sul sull' sulla con e ed o che cosa cos' com' qual quale quali come mio mia miei mie tuo tua mi ti si è sono era ho hai ha c' ci quando dov' dove dimmi dammi per faccio fatto puoi nostro nostra nostri sto stai",
"nl":"de het een en of in op met van voor bij aan te naar ik mijn me mij je jouw jij is zijn was waren ben heb hebt heeft had wat welke welk wie waar wanneer hoe er dat die dit zeg vertel geef kun kan nog dan ook we wij ons onze doe doet ga gaat",
"ru":"я мне меня мои моя мое моем моеи моих ты тебя твои твоя в во на с со и или что какая какои какое какие какую каком как где когда кто у за по из от до для это был была было были есть ли мы наш наша наши скажи даи можешь же ну а мнои",
"ja":"あ い う え お か き く け こ さ し す せ そ た ち つ て と な に ぬ ね の は ひ ふ へ ほ ま み む め も や ゆ よ ら り る れ ろ わ を ん が ぎ ぐ げ ご ざ じ ず ぜ ぞ だ ぢ づ で ど ば び ぶ べ ぼ ぱ ぴ ぷ ぺ ぽ っ ゃ ゅ ょ ー 私 僕 俺 君 何 教 回",
"ko":"은 는 이 가 을 를 의 에 서 로 으 와 과 도 요 까 나 내 제 해 줘 어 야 지 고 니 네 습 다 하 했 할 한 거 게 건 좀 주 뭐 무 슨 떤 였 었 있 없 되 돼 면 려 기 인 데 들 랑 라 아 안 시 입 말 알 려",
"zh-CN":"的 了 吗 呢 我 你 是 在 有 个 和 跟 给 请 要 想 能 可 以 一 下 吧 啊 这 那 就 也 都 还 把 被 得 地 很 会 什 么 哪 里 谁 怎 样 几 多 少 说 告 诉 时 候 们 到 过 着 该 应 张 次 用 来 去",
}
SAME={
"de":[["(?<=.{4})s$",""],["(?<=.{4})(en|er|em|es|e|n)$",""],["(?<=.{4})s$",""]],
"es":[["(?<=.{3})s$",""],["(?<=.{3})[oae]$",""]],
"it":[["(?<=.{3})[aeio]$",""]],
"nl":[["(?<=.{4})s$",""],["(?<=.{4})(en|e)$",""],["(?<=.{4})s$",""]],
"ru":[["^какому$","какМУ"],["(?<=.{3})(ами|ями|ого|его|ому|ему|ыми|ими|ов|ев|еи|ои|ии|ыи|ам|ям|ах|ях|ом|ем|ую|юю|ая|яя|ое|ее|ые|ие|ых|их|ым|им|а|я|ы|и|у|ю|е|о|ь)$",""]],
}
NOT={
"de":"arena / grand / markt / express / horn / astro / glitz / sticker",
"es":"escenario / gran / centro / complejo / comercial / marcador / mira / negro / blanco / básico / clásico / fino / ligero / ligera / turbo / presión / versátil / élite / novato / maxi / crema / rayas / baño / espacial / plástico / chapa / exprés / al azar",
"it":"casuale / arena / mischia / rapido / distanza / nero / bianco / mini / splat / lama / triplo / nova / compatto / vasca / recluta / metal",
"nl":"centraal / zwart / gouden / ultra / zink / impuls / nova / arena",
"ru":"район / случайная / золотая / черные / белые / герой / героя / тяжелый / лаит / планета / экспресс / нова / рога / кисть / делюкс / угольная / мятная / шпионскии",
}
# ---------------------------------------------------------------- read aloud: the short forms of the pages
def aloud(l):
    w={ # splats, assists, deaths, X of Y, won one/many, lost one/many, game one/many, day, minute(s), per minute, average, points, times, stars, plus, minus, about, to, hours, KO
    "de":("Splats","Assists","Tode","{a} von {b}","Sieg","Siege","Niederlage","Niederlagen","Match","Matches","Tage","Minuten","pro Minute","Durchschnitt","Punkte","mal","Sterne","plus","minus","ungefähr","bis","Stunden","K.-o.","S","N","K"),
    "es":("bajas","asistencias","muertes","{a} de {b}","victoria","victorias","derrota","derrotas","partida","partidas","días","minutos","por minuto","media","puntos","veces","estrellas","más","menos","unos","a","horas","nocaut","V","D","c"),
    "it":("splat","assist","morti","{a} su {b}","vittoria","vittorie","sconfitta","sconfitte","partita","partite","giorni","minuti","al minuto","media","punti","volte","stelle","più","meno","circa","a","ore","knockout","V","S","p"),
    "nl":("splats","assists","doden","{a} van de {b}","overwinning","overwinningen","nederlaag","nederlagen","match","matches","dagen","minuten","per minuut","gemiddelde","punten","keer","sterren","plus","min","ongeveer","tot","uur","knock-out","W","V","g"),
    "ru":("сплэтов","помощи","смертей","{a} из {b}","победа","побед","поражение","поражений","матч","матчей","дней","минут","в минуту","среднее","очков","раз","звёзд","плюс","минус","около","до","часов","нокаут","П","Пр","б"),
    "ja":("キル","アシスト","デス","{b}中{a}","勝","勝","敗","敗","試合","試合","日","分","1分あたり","平均","ポイント","回","つ星","プラス","マイナス","約","から","時間","ノックアウト","勝","敗","戦"),
    "ko":("킬","어시스트","데스","{b} 중 {a}","승","승","패","패","판","판","일","분","분당","평균","점","번","별","플러스","마이너스","약","에서","시간","케이오","승","패","판"),
    "zh-CN":("击倒","助攻","阵亡","{b}中{a}","胜","胜","负","负","场","场","天","分钟","每分钟","平均","分","次","星","加","减","大约","到","小时","击倒胜","胜","负","场"),
    }[l]
    k,a,d,of,w1,wn,l1,ln,g1,gn,day,mn,pm,avg,pts,times,stars,plus,minus,about,to,hours,ko_,W,Lo,G=w
    cj=l in("ja","ko","zh-CN"); sp="" if l in("ja","zh-CN") else " "; order=(lambda n,u:f"{n}{sp}{u}")
    three=f"$1 {k}, $2 {a}, $3 {d}" if not cj else (f"{k}$1、{a}$2、{d}$3" if l=="ja" else f"{k} $1, {a} $2, {d} $3" if l=="ko" else f"{k}$1、{a}$2、{d}$3")
    out=[[r"(\d+)\s*/\s*(\d+)\s*/\s*(\d+)(?!\d)",three],[r"(\d+)\s*/\s*(\d+)",of.replace("{a}","$1").replace("{b}","$2")]]
    if not cj:
        out+=[[rf"(?<![\d,.])1 {W}\s*[–-]\s*",f"1 {w1}, "],[rf"(\d+) {W}\s*[–-]\s*",f"$1 {wn}, "],[rf"(?<![\d,.])1 {Lo}(?!\p{{L}})",f"1 {l1}"],[rf"(\d+) {Lo}(?!\p{{L}})",f"$1 {ln}"],
              [rf"(?<![\d,.])1 {G}\.(?!\p{{L}})",f"1 {g1}"],[rf"(\d) {G}\.(?!\p{{L}})",f"$1 {gn}"],[r"(\d) min(?![\p{L}.])\.?",f"$1 {mn}"],[r"/ min(?!\p{L})",pm]]
        out+={"de":[[r"Ø",avg+" "],[r"(\d) Tg?\.(?!\p{L})",f"$1 {day}"],[r"(\d) Std\.?(?!\p{L})",f"$1 {hours}"],[r"(\d) (Pkt|Pt)\.?(?!\p{L})",f"$1 {pts}"]],"es":[[r"med\.",avg],[r"(\d) pts?\.?(?!\p{L})",f"$1 {pts}"],[r"(\d) h(?!\p{L})",f"$1 {hours}"]],"it":[[r"(\d) pt\.?(?!\p{L})",f"$1 {pts}"],[r"(\d) h(?!\p{L})",f"$1 {hours}"]],"nl":[[r"gem\.",avg],[r"(\d) pt\.?(?!\p{L})",f"$1 {pts}"],[r"(\d) u\.?(?!\p{L})",f"$1 {hours}"]],"ru":[[r"ср\.",avg],[r"(\d) мин(?!\p{L})\.?",f"$1 {mn}"],[r"(\d) ч\.?(?!\p{L})",f"$1 {hours}"],[r"(\d) дн\.?(?!\p{L})",f"$1 {day}"],[r"(\d) оч\.?(?!\p{L})",f"$1 {pts}"]]}[l]
    out+=[[r"×\s?(\d+)",order("$1",times)],[r"★\s?(\d+)",(f"星$1" if l in("ja","zh-CN") else f"별 $1개" if l=="ko" else f"$1 {stars}")],["★",("星" if l in("ja","zh-CN") else " "+stars)],[r"(?<=S)\+",f"{sp}{plus}{sp}"],["≈",f"{about}{sp}"],[r"(?<=[\s(,:、：（])\+(?=\d)",f"{plus}{sp}"],[r"(?<=[\s(,:、：（])[−-](?=\d)",f"{minus}{sp}"],
          [r"(\d)\s*[–-]\s*(\d)",("$1対$2" if l=="ja" else "$1 대 $2" if l=="ko" else "$1比$2" if l=="zh-CN" else f"$1 {to} $2")],[r"#\d{3,4}",""],[r"\bKO\b",ko_]]
    return out
TYPED={
"de":[["(?<![\\p{L}])win ?rate(?![\\p{L}])","winrate"],["(?<![\\p{L}])wr(?![\\p{L}])","winrate"],["(?<![\\p{L}])k\\.? ?-?o\\.?s?(?![\\p{L}])","k o"],["(?<![\\p{L}])xp(?![\\p{L}])","x p"],["(?<![\\p{L}])top ?500(?![\\p{L}\\d])","top fünfhundert"],["(?<![\\p{L}])obs(?![\\p{L}])","o b s"],["(?<![\\p{L}])k\\/?d(?![\\p{L}])","k d"],["%"," prozent "],["(?<![\\p{L}])wieviele?(?![\\p{L}])","wie viele"]],
"es":[["(?<![\\p{L}])win ?rate(?![\\p{L}])","winrate"],["(?<![\\p{L}])wr(?![\\p{L}])","winrate"],["(?<![\\p{L}])k\\.? ?o\\.?(?![\\p{L}])","k o"],["(?<![\\p{L}])xp(?![\\p{L}])","x p"],["(?<![\\p{L}])top ?500(?![\\p{L}\\d])","top quinientos"],["(?<![\\p{L}])obs(?![\\p{L}])","o b s"],["(?<![\\p{L}])k\\/?d(?![\\p{L}])","k d"],["%"," por ciento "],["¿|¡"," "],["(?<![\\p{L}])(q|k)(?![\\p{L}])","que"],["(?<![\\p{L}])xq(?![\\p{L}])","por qué"]],
"it":[["(?<![\\p{L}])win ?rate(?![\\p{L}])","winrate"],["(?<![\\p{L}])wr(?![\\p{L}])","winrate"],["(?<![\\p{L}])k\\.? ?o\\.?(?![\\p{L}])","k o"],["(?<![\\p{L}])xp(?![\\p{L}])","x p"],["(?<![\\p{L}])top ?500(?![\\p{L}\\d])","top cinquecento"],["(?<![\\p{L}])obs(?![\\p{L}])","o b s"],["(?<![\\p{L}])k\\/?d(?![\\p{L}])","k d"],["%"," per cento "],["(?<![\\p{L}])xk[eéè]?(?![\\p{L}])","perché"]],
"nl":[["(?<![\\p{L}])(splat|kill|dood)records?(?![\\p{L}])","$1 record"],["(?<![\\p{L}])win ?rate(?![\\p{L}])","winrate"],["(?<![\\p{L}])wr(?![\\p{L}])","winrate"],["(?<![\\p{L}])k\\.? ?o\\.?'?s?(?![\\p{L}])","k o"],["(?<![\\p{L}])xp(?![\\p{L}])","x p"],["(?<![\\p{L}])top ?500(?![\\p{L}\\d])","top vijfhonderd"],["(?<![\\p{L}])obs(?![\\p{L}])","o b s"],["(?<![\\p{L}])k\\/?d(?![\\p{L}])","k d"],["%"," procent "]],
"ru":[["(?<![\\p{L}])(k\\.? ?o|ко)\\.?(?![\\p{L}])","к о"],["(?<![\\p{L}])(xp|хр|хп)(?![\\p{L}])","x p"],["(?<![\\p{L}])топ ?-?500(?![\\p{L}\\d])","топ пятьсот"],["(?<![\\p{L}])(k\\/?d|к\\/?д)(?![\\p{L}])","к д"],["%"," процент "]],
"ja":[["(?<![a-z])k\\.? ?o(?![a-z])","k o"],["トップ ?500(?!\\d)","トップ五百"],["％|%",""],["[？！。、]"," "],["武器","ブキ"],["[０-９]+",""]],
"ko":[["톱 ?500(?!\\d)","톱 오백"],["%"," 퍼센트 "],["ko","k o"]],
"zh-CN":[["前 ?500(?!\\d)","前五百"],["[？！。，、]"," "],["％|%",""]],
}
TYPED["ja"]=[x for x in TYPED["ja"] if x[0]!="[０-９]+"]
# ---------------------------------------------------------------- turns of phrase: which word follows which
TURNS={
"de":["wie viele {count} (habe ich|mache ich|hatte ich) (im schnitt|pro match|insgesamt|höchstens|) {where} {when}","wie viele {count} {where}","wie viele {count} {when}","wie viele matches habe ich {when} gespielt","wie viele matches habe ich {when} (gewonnen|verloren)","wie oft (sterbe ich|gewinne ich|verliere ich) {where}","wie lange habe ich {when} gespielt","wie viel x p habe ich {when} (gewonnen|verloren)","(was|wie) ist {rate} {where} {when}","{rate} {where} {when}","{rate} (mit|gegen) {weapon}","meine werte {where} {when}","mein {count} rekord {where}","meine beste (arena|waffe) {where} {when}","meine schlechteste (arena|waffe) {where} {when}","auf welcher arena (gewinne|verliere|sterbe|spiele) ich am meisten {where} {when}","mit welcher waffe (gewinne|verliere|spiele) ich am meisten {where} {when}","gegen welche waffe verliere ich am meisten {where}","um wie viel uhr spiele ich am besten","mit wem gewinne ich am meisten","bin ich besser in {rule} oder {rule}","und {where}","und {when}","was läuft {soon}","welche arenen gibt es um {hour} uhr","öffne {page}","filtere nach {rule}","such {map}","such {weapon}","nimm das {theme} design","schalte {setting} (ein|aus)","setz ein ziel von {thousand} in {rule}","was ist {term}","wie spielt man {rule}","was mache ich gegen {weapon}"],
"es":["cuántas {count} (tengo|hago|he hecho|llevo) (de media|por partida|en total|como mucho|) {where} {when}","cuántas {count} {where}","cuántas {count} {when}","cuántas partidas he jugado {where} {when}","cuántas partidas he (ganado|perdido) {where} {when}","cuántas veces (muero|gano|pierdo) {where}","cuánto tiempo he jugado {when}","cuántos x p he (ganado|perdido) {when}","cuál es {rate} {where} {when}","{rate} {where} {when}","{rate} (con|contra) {weapon}","mis datos {where} {when}","mi récord de {count} {where}","mi mejor (mapa|arma) {where} {when}","mi peor (mapa|arma) {where} {when}","en qué mapa (gano|pierdo|muero|juego) más {where} {when}","con qué arma (gano|pierdo|juego) más {where} {when}","contra qué arma pierdo más {where}","a qué hora juego mejor","con quién gano más","soy mejor en {rule} o en {rule}","y {where}","y {when}","qué mapas hay {soon}","qué mapas hay a las {hour}","abre {page}","filtra por {rule}","busca {map}","busca {weapon}","pon el tema {theme}","(activa|desactiva) {setting}","pon un objetivo de {thousand} en {rule}","qué es {term}","cómo se juega en {rule}","cómo gano a {weapon}"],
"it":["quante {count} (faccio|ho|ho fatto) (in media|a partita|in totale|al massimo|) {where} {when}","quante {count} {where}","quante {count} {when}","quante partite ho giocato {where} {when}","quante partite ho (vinto|perso) {where} {when}","quante volte (muoio|vinco|perdo) {where}","quanto ho giocato {when}","quanti x p ho (guadagnato|perso) {when}","qual è {rate} {where} {when}","{rate} {where} {when}","{rate} (con|contro) {weapon}","i miei dati {where} {when}","il mio record di {count} {where}","la mia (mappa|arma) migliore {where} {when}","la mia (mappa|arma) peggiore {where} {when}","su quale mappa (vinco|perdo|muoio|gioco) di più {where} {when}","con quale arma (vinco|perdo|gioco) di più {where} {when}","contro quale arma perdo di più {where}","a che ora gioco meglio","con chi vinco di più","sono più forte in {rule} o in {rule}","e {where}","e {when}","che mappe ci sono {soon}","che mappe ci sono alle {hour}","apri {page}","filtra per {rule}","cerca {map}","cerca {weapon}","metti il tema {theme}","(attiva|disattiva) {setting}","metti un obiettivo di {thousand} in {rule}","cos'è {term}","come si gioca in {rule}","come batto {weapon}"],
"nl":["hoeveel {count} (heb ik|maak ik|had ik) (gemiddeld|per match|in totaal|hoogstens|) {where} {when}","hoeveel {count} {where}","hoeveel {count} {when}","hoeveel wedstrijden heb ik {when} gespeeld","hoeveel wedstrijden heb ik {when} (gewonnen|verloren)","hoe vaak (ga ik dood|win ik|verlies ik) {where}","hoe lang heb ik {when} gespeeld","hoeveel x p heb ik {when} (gewonnen|verloren)","wat is {rate} {where} {when}","{rate} {where} {when}","{rate} (met|tegen) {weapon}","mijn cijfers {where} {when}","mijn {count} record {where}","mijn beste (kaart|wapen) {where} {when}","mijn slechtste (kaart|wapen) {where} {when}","op welke kaart (win|verlies|speel) ik het meest {where} {when}","met welk wapen (win|verlies|speel) ik het meest {where} {when}","tegen welk wapen verlies ik het meest {where}","hoe laat speel ik het best","met wie win ik het meest","ben ik beter in {rule} of {rule}","en {where}","en {when}","welke kaarten zijn er {soon}","welke kaarten zijn er om {hour} uur","open {page}","filter op {rule}","zoek {map}","zoek {weapon}","zet het {theme} thema","zet {setting} (aan|uit)","zet een doel van {thousand} in {rule}","wat is {term}","hoe speel je {rule}","wat doe ik tegen {weapon}"],
"ru":["сколько {count} (у меня|я делаю|я сделал) (в среднем|за матч|всего|максимум|) {where} {when}","сколько {count} {where}","сколько {count} {when}","сколько матчей я сыграл {where} {when}","сколько матчей я (выиграл|проиграл) {where} {when}","как часто я (умираю|побеждаю|проигрываю) {where}","сколько я играл {when}","сколько x p я (набрал|потерял) {when}","какой {rate} {where} {when}","{rate} {where} {when}","{rate} (с|против) {weapon}","моя статистика {where} {when}","мой рекорд {count} {where}","моя лучшая карта {where} {when}","моя худшая карта {where} {when}","на какой карте я чаще всего (побеждаю|проигрываю|умираю|играю) {where} {when}","с каким оружием я чаще всего (побеждаю|проигрываю|играю) {where} {when}","какому оружию я чаще всего проигрываю {where}","в какое время я играю лучше","с кем я чаще побеждаю","я лучше играю в {rule} или в {rule}","а {where}","а {when}","какие карты {soon}","какие карты в {hour} часов","открой {page}","отфильтруй по {rule}","найди {map}","найди {weapon}","поставь {theme} тему","(включи|выключи) {setting}","поставь цель {thousand} в {rule}","что такое {term}","как играть в {rule}","что делать против {weapon}"],
"ja":["{where}の{count}は","{when}の{count}は","{when}{where}何{count}","平均{count}は","{where}の平均{count}は","{when}何試合やった","{when}何回(勝った|負けた)","{when}どれくらい遊んだ","{rate}は","{where}の{rate}は","{when}の{rate}は","{weapon}の{rate}は","{count}の最高記録は","一番(得意な|苦手な)(ステージ|ブキ)は","{where}で一番(得意な|苦手な)(ステージ|ブキ)は","どのステージで一番(勝ってる|負けてる)","どのブキで一番(勝ってる|負けてる)","どのブキに一番負けてる","何時ごろが一番強い","誰と一番勝ってる","{rule}と{rule}どっちが得意","{rule}は","{when}は","{soon}のステージは","{hour}時のステージは","{page}を開いて","{rule}に絞って","{map}を検索して","{weapon}を検索して","{theme}のテーマにして","{setting}を(オン|オフ)にして","{rule}の目標を{thousand}にして","{term}って何","{rule}の立ち回りは","{weapon}の対策は"],
"ko":["{where} {count} 몇이야","{when} {count} 몇이야","{when} {count} 몇 개야","평균 {count} 몇이야","{where} 평균 {count}","{when} 몇 판 했어","{when} 몇 번 (이겼어|졌어)","{when} 얼마나 했어","{rate} 어때","{where} {rate}","{when} {rate}","{weapon} {rate}","최고 {count} 기록","제일 (잘하는|못하는) (맵|무기)","{where} 제일 (잘하는|못하는) (맵|무기)","어떤 맵에서 제일 많이 (이겨|져)","어떤 무기로 제일 많이 (이겨|져)","어떤 무기한테 제일 많이 져","몇 시에 제일 잘해","누구랑 할 때 제일 많이 이겨","{rule}랑 {rule} 중에 뭐가 나아","{rule}는","{when}는","{soon} 무슨 맵이야","{hour} 시에 무슨 맵이야","{page} 열어 줘","{rule}만 보여 줘","{map} 검색해 줘","{weapon} 검색해 줘","{theme} 테마로 바꿔 줘","{setting} (켜 줘|꺼 줘)","{rule} 목표를 {thousand}으로 설정해 줘","{term} 뭐야","{rule} 어떻게 해야 해","{weapon} 상대로 어떻게 해"],
"zh-CN":["我{where}平均多少{count}","我{when}多少{count}","{where}多少{count}","{when}打了多少场","{when}我(赢了|输了)多少场","{when}玩了多久","我的{rate}是多少","{where}的{rate}","{when}的{rate}","我用{weapon}的{rate}","最高{count}是多少","我最(擅长|不擅长)的(地图|武器)","{where}我最(擅长|不擅长)的(地图|武器)","我在哪张地图(赢得|输得)最多","我用什么武器(赢得|输得)最多","我最常输给什么武器","我几点打得最好","我和谁一起赢得最多","{rule}和{rule}我哪个更强","那{rule}呢","那{when}呢","{soon}什么地图","{hour}点什么地图","打开{page}","只看{rule}","搜索{map}","搜索{weapon}","换成{theme}主题","(打开|关闭){setting}","把{rule}的目标设成{thousand}","什么是{term}","{rule}怎么打","怎么对付{weapon}"],
}
# What follows an answer: "and my deaths?", "and against a roller?".
for _l,_t in {
"de":["und meine {count}","und {rate}","und (mit|gegen) {weapon}"],
"es":["y mis {count}","y {rate}","y (con|contra) {weapon}"],
"it":["e i miei {count}","e {rate}","e (con|contro) {weapon}"],
"nl":["en mijn {count}","en {rate}","en (met|tegen) {weapon}"],
"ru":["а {rate}","а (с|против) {weapon}","а сколько {count}"],
"ja":["じゃあ{rule}は","じゃあ{count}は","{count}は","{weapon}は","じゃあ{weapon}は"],
"ko":["그럼 {where}","그럼 {when}","그럼 {count}","그럼 {weapon}"],
"zh-CN":["那{count}呢","那{weapon}呢","那{map}呢"],
}.items(): TURNS[_l]+=[x for x in _t if x not in TURNS[_l]]
# What is turned on and off, as it is said.
SETTINGS={
"de":{"focus":"(den|) fokusmodus","notify":"(die|) benachrichtigungen","lossSound":"(den|) stopp ton / (den|) ton bei niederlagen","unlockSound":"(den|) erfolgston / (den|) ton bei erfolgen","weekNotice":"(den|) wochenbericht am sonntag / (den|) sonntagsbericht","eventThemes":"(die|) event designs / (die|) dekoration","autostart":"(den|) start mit windows / (den|) autostart","bestMapAlerts":"(die|) warnungen für beste arenen","presence":"(den|meinen|) discord status / discord","voice":"(die|deine|) stimme / (die|) sprachausgabe","coach":"(die|deine|) tipps / (den|) coach","stop.lossStreakOn":"(die|) warnungen / (die|) warnung bei niederlagen","stop.idealOn":"(die|) warnung zur dauer","stop.formOn":"(die|) formwarnung"},
"es":{"focus":"(el|) modo concentración","notify":"(las|) notificaciones","lossSound":"(el|) sonido de derrota / (el|) sonido de parada","unlockSound":"(el|) sonido de (los|) logros","weekNotice":"(el|) informe del domingo","eventThemes":"(los|) temas de evento / (las|) decoraciones","autostart":"(el|) inicio con windows","bestMapAlerts":"(los|) avisos de mejores mapas","presence":"(el|mi|) estado de discord / discord","voice":"(la|tu|) voz","coach":"(los|tus|) consejos / (el|) coach","stop.lossStreakOn":"(los|) avisos / (el|) aviso de derrotas","stop.idealOn":"(el|) aviso de duración","stop.formOn":"(el|) aviso de forma"},
"it":{"focus":"(la|) modalità concentrazione","notify":"(le|) notifiche","lossSound":"(il|) suono di sconfitta / (il|) suono di stop","unlockSound":"(il|) suono dei trofei / (il|) suono degli obiettivi","weekNotice":"(il|) resoconto della domenica","eventThemes":"(i|) temi evento / (le|) decorazioni","autostart":"(l'|) avvio con windows","bestMapAlerts":"(gli|) avvisi delle mappe migliori","presence":"(lo|il mio|) stato discord / (lo|il mio|) stato di discord / discord","voice":"(la|tua|) voce","coach":"(i|) consigli / (il|) coach","stop.lossStreakOn":"(gli|) avvisi / (l'|) avviso di sconfitte","stop.idealOn":"(l'|) avviso di durata","stop.formOn":"(l'|) avviso di forma"},
"nl":{"focus":"(de|) focusmodus","notify":"(de|) meldingen","lossSound":"(het|) verliesgeluid / (het|) stopgeluid","unlockSound":"(het|) prestatiegeluid","weekNotice":"(het|) weekverslag van zondag / (het|) zondagsverslag","eventThemes":"(de|) eventthema's / (de|) versieringen","autostart":"(het|) opstarten met windows","bestMapAlerts":"(de|) meldingen voor beste kaarten","presence":"(de|mijn|) discord status / (de|mijn|) discordstatus / discord","voice":"(de|je|) stem","coach":"(de|je|) adviezen / (de|) coach","stop.lossStreakOn":"(de|) waarschuwingen / (de|) waarschuwing bij verlies","stop.idealOn":"(de|) waarschuwing voor de duur","stop.formOn":"(de|) vormwaarschuwing"},
"ru":{"focus":"режим концентрации","notify":"уведомления","lossSound":"звук поражения / звук остановки","unlockSound":"звук достижений","weekNotice":"воскресный отчет","eventThemes":"темы событий / украшения","autostart":"запуск с windows / автозапуск","bestMapAlerts":"уведомления о лучших картах","presence":"статус (дискорд|дискорда|в дискорде) / дискорд","voice":"голос / озвучку","coach":"советы / тренера","stop.lossStreakOn":"предупреждения / предупреждение о поражениях","stop.idealOn":"предупреждение о длительности","stop.formOn":"предупреждение о форме"},
"ja":{"focus":"集中モード","notify":"通知","lossSound":"負けた時の音 / ストップの音","unlockSound":"実績の音","weekNotice":"日曜のレポート","eventThemes":"イベントテーマ / 飾り","autostart":"windows の自動起動 / 自動起動","bestMapAlerts":"得意ステージのお知らせ","presence":"ディスコードのステータス / ディスコード","voice":"声 / 読み上げ","coach":"アドバイス / コーチ","stop.lossStreakOn":"連敗のお知らせ / お知らせ","stop.idealOn":"長さのお知らせ","stop.formOn":"調子のお知らせ"},
"ko":{"focus":"집중 모드","notify":"알림","lossSound":"패배 소리 / 정지 소리","unlockSound":"업적 소리","weekNotice":"일요일 리포트","eventThemes":"이벤트 테마 / 장식","autostart":"윈도우 자동 실행 / 자동 실행","bestMapAlerts":"좋은 맵 알림","presence":"디스코드 상태 / 디스코드","voice":"목소리 / 음성","coach":"조언 / 코치","stop.lossStreakOn":"연패 알림 / 경고","stop.idealOn":"길이 알림","stop.formOn":"폼 알림"},
"zh-CN":{"focus":"专注模式","notify":"通知","lossSound":"连败提示音 / 停止提示音","unlockSound":"成就提示音","weekNotice":"周日报告","eventThemes":"活动主题 / 装饰","autostart":"开机启动 / 随系统启动","bestMapAlerts":"最佳地图提醒","presence":"discord 状态 / discord","voice":"声音 / 语音","coach":"建议 / 教练","stop.lossStreakOn":"连败提醒 / 提醒","stop.idealOn":"时长提醒","stop.formOn":"状态提醒"},
}
LISTS={
"de":{"count":"splats / kills / tode / assists / spezials / siege / niederlagen / matches / k o s / medaillen / punkte","rate":"meine siegquote / mein verhältnis / meine x p / meine power / mein durchschnitt","when":" / heute / heute abend / gestern / diese woche / letzte woche / diesen monat / letzten monat / diese saison / letzte saison / diese session / dieses jahr","hour":"neun / zehn / elf / zwölf / dreizehn / vierzehn / fünfzehn / sechzehn / siebzehn / achtzehn / neunzehn / zwanzig / einundzwanzig / zweiundzwanzig / dreiundzwanzig","thousand":"zweitausend / zweitausendeinhundert / zweitausendzweihundert / zweitausenddreihundert / zweitausendvierhundert / zweitausendfünfhundert / zweitausendsechshundert / zweitausendachthundert / dreitausend","theme":"schwarze / lila / grüne / blaue / rote","setting":"den fokusmodus / die benachrichtigungen / die stimme / den discord status","soon":"heute abend / morgen / morgen früh / morgen abend / später / danach"},
"es":{"count":"bajas / muertes / asistencias / especiales / victorias / derrotas / partidas / medallas / puntos","rate":"mi porcentaje de victorias / mi ratio / mi x p / mi potencia / mi media","when":" / hoy / esta noche / ayer / esta semana / la semana pasada / este mes / el mes pasado / esta temporada / la temporada pasada / esta sesión / este año","hour":"nueve / diez / once / doce / una / dos / tres / cuatro / cinco / seis / siete / ocho","thousand":"dos mil / dos mil cien / dos mil doscientos / dos mil trescientos / dos mil cuatrocientos / dos mil quinientos / dos mil seiscientos / dos mil ochocientos / tres mil","theme":"negro / morado / verde / azul / rojo","setting":"el modo concentración / las notificaciones / la voz / el estado de discord","soon":"esta noche / mañana / mañana por la mañana / mañana por la noche / más tarde / después"},
"it":{"count":"splat / morti / assist / speciali / vittorie / sconfitte / partite / medaglie / punti","rate":"la mia percentuale di vittorie / il mio rapporto / i miei x p / la mia potenza / la mia media","when":" / oggi / stasera / ieri / questa settimana / la settimana scorsa / questo mese / il mese scorso / questa stagione / la scorsa stagione / questa sessione / quest'anno","hour":"nove / dieci / undici / dodici / una / due / tre / quattro / cinque / sei / sette / otto","thousand":"duemila / duemilacento / duemiladuecento / duemilatrecento / duemilaquattrocento / duemilacinquecento / duemilaseicento / duemilaottocento / tremila","theme":"nero / viola / verde / blu / rosso","setting":"la modalità concentrazione / le notifiche / la voce / lo stato discord","soon":"stasera / domani / domani mattina / domani sera / più tardi / dopo"},
"nl":{"count":"splats / kills / doden / assists / specials / overwinningen / nederlagen / wedstrijden / medailles / punten","rate":"mijn winstpercentage / mijn ratio / mijn x p / mijn power / mijn gemiddelde","when":" / vandaag / vanavond / gisteren / deze week / vorige week / deze maand / vorige maand / dit seizoen / vorig seizoen / deze sessie / dit jaar","hour":"negen / tien / elf / twaalf / een / twee / drie / vier / vijf / zes / zeven / acht","thousand":"tweeduizend / eenentwintighonderd / tweeëntwintighonderd / drieëntwintighonderd / vierentwintighonderd / vijfentwintighonderd / zesentwintighonderd / achtentwintighonderd / drieduizend","theme":"zwarte / paarse / groene / blauwe / rode","setting":"de focusmodus / de meldingen / de stem / de discord status","soon":"vanavond / morgen / morgenochtend / morgenavond / later / daarna"},
"ru":{"count":"сплэтов / киллов / смертей / ассистов / спецприёмов / побед / поражений / матчей / нокаутов / медалей / очков","rate":"процент побед / моё соотношение / мой x p / моя сила / моё среднее","when":" / сегодня / сегодня вечером / вчера / на этой неделе / на прошлой неделе / в этом месяце / в прошлом месяце / в этом сезоне / в прошлом сезоне / за сессию / в этом году","hour":"девять / десять / одиннадцать / двенадцать / час / два / три / четыре / пять / шесть / семь / восемь","thousand":"две тысячи / две тысячи сто / две тысячи двести / две тысячи триста / две тысячи четыреста / две тысячи пятьсот / две тысячи шестьсот / две тысячи восемьсот / три тысячи","theme":"чёрную / фиолетовую / зелёную / синюю / красную","setting":"режим концентрации / уведомления / голос / статус дискорда","soon":"сегодня вечером / завтра / завтра утром / завтра вечером / позже / потом"},
"ja":{"count":"キル / デス / アシスト / スペシャル / 勝ち / 負け / 試合 / ノックアウト / 表彰 / 塗りポイント","rate":"勝率 / キルレ / エックスパワー / パワー / 平均","when":"今日 / 今夜 / 昨日 / 今週 / 先週 / 今月 / 先月 / 今シーズン / 前シーズン / 今年","hour":"九 / 十 / 十一 / 十二 / 一 / 二 / 三 / 四 / 五 / 六 / 七 / 八","thousand":"二千 / 二千百 / 二千二百 / 二千三百 / 二千四百 / 二千五百 / 二千六百 / 二千八百 / 三千","theme":"黒 / 紫 / 緑 / 青 / 赤","setting":"集中モード / 通知 / 声","soon":"今夜 / 明日 / 明日の朝 / 明日の夜 / 後"},
"ko":{"count":"킬 / 데스 / 어시스트 / 스페셜 / 승리 / 패배 / 경기 / 메달 / 포인트","rate":"승률 / 킬뎃 / 엑스파워 / 파워 / 평균","when":"오늘 / 오늘 밤 / 어제 / 이번 주 / 지난주 / 이번 달 / 지난달 / 이번 시즌 / 지난 시즌 / 올해","hour":"아홉 / 열 / 열한 / 열두 / 한 / 두 / 세 / 네 / 다섯 / 여섯 / 일곱 / 여덟","thousand":"이천 / 이천백 / 이천이백 / 이천삼백 / 이천사백 / 이천오백 / 이천육백 / 이천팔백 / 삼천","theme":"검은색 / 보라색 / 초록색 / 파란색 / 빨간색","setting":"집중 모드 / 알림 / 목소리","soon":"오늘 밤 / 내일 / 내일 아침 / 내일 저녁 / 나중에"},
"zh-CN":{"count":"击倒 / 阵亡 / 助攻 / 特殊武器 / 胜场 / 败场 / 奖牌 / 涂地","rate":"胜率 / 击倒阵亡比 / 战力 / 分数 / 平均","when":"今天 / 今晚 / 昨天 / 这周 / 上周 / 这个月 / 上个月 / 这个赛季 / 上赛季 / 今年","hour":"九 / 十 / 十一 / 十二 / 一 / 两 / 三 / 四 / 五 / 六 / 七 / 八","thousand":"两千 / 两千一 / 两千二 / 两千三 / 两千四 / 两千五 / 两千六 / 两千八 / 三千","theme":"黑色 / 紫色 / 绿色 / 蓝色 / 红色","setting":"专注模式 / 通知 / 声音","soon":"今晚 / 明天 / 明天早上 / 明天晚上 / 之后"},
}
WITH={"de":{"shooter":"einem Kleckser","blaster":"einem Blaster","roller":"einem Roller","brush":"einem Pinsel","charger":"einem Konzentrator","slosher":"einem Schwapper","splatling":"einem Splatling","dualies":"Dopplern","brella":"einem Pluviator","stringer":"einem Stringer","splatana":"einem Splatana"},
"ru":{"shooter":"краскоматом","blaster":"бластером","roller":"валиком","brush":"кистью","charger":"нагнетателем","slosher":"ведроганом","splatling":"брызгомётом","dualies":"спуртомётами","brella":"сплат-зонтом","stringer":"тетиватором","splatana":"сплат-катаной"}}
# Russian weapons keep their name as it is: "с оружием X", "против оружия X"; a kind of weapon is declined.
sys.path.insert(0,D)
from ru import RU_SAY
RU={**RU_SAY,"f.weapon":"с оружием {v}","f.foe":"против оружия {v}","f.ally":"с оружием {v} в команде","f.weapon.class":"с {v}","f.foe.class":"против {v}","f.ally.class":"с {v} в команде"}
CLASS_MORE={"es":{"shooter":"los lanzatintas","dualies":"armas duales / arma dual"},"it":{"shooter":"armi a ripetizione / arma a ripetizione / gli splasher","charger":"armi a carica / arma a carica","splatana":"lame / lama"},"nl":{"charger":"lader(s)","splatling":"spetlingen","slosher":"morser(s)"},"ru":{"shooter":"краскомат / краскомата / краскоматы / краскоматом / краскоматов","charger":"нагнетатель / нагнетателя / нагнетатели / нагнетателем / нагнетателей","brella":"сплат зонт / сплат зонта / сплат зонты / сплат зонтом","splatana":"сплат катана / сплат катаны / сплат катаной","stringer":"тетиватор / тетиватора / тетиваторы / тетиватором / тетиваторов"}}
CLASS_LESS={"es":{"shooter":["lanzatintas"]},"it":{"shooter":["splasher"]},"de":{"shooter":["kleckser"]}}
RULES_MORE={"ru":{"clams":"устробол / устроболе / устробола / устроболу","rainmaker":"мегакарпе / мегакарпа","zones":"зона / зону / зоне","tower":"башни"},"de":{"tower":"turmkommando","clams":"muschel chaos"},"it":{"rainmaker":"bazookarp","zones":"zone splat"},"nl":{"rainmaker":"bazookarper","clams":"schelpenstrijd"},"es":{"zones":"pintazona","tower":"torreón"},"ja":{"tower":"タワー"},"ko":{"tower":"랭크 타워 / 타워 컨트롤"},"zh-CN":{"tower":"真格塔楼 / 占领塔楼"}}
NICK_JA={"マヒマヒリゾート＆スパ":"マヒマヒ","マテガイ放水路":"マテガイ","ヤガラ市場":"ヤガラ","ユノハナ大渓谷":"ユノハナ","ナメロウ金属":"ナメロウ","マサバ海峡大橋":"マサバ","キンメダイ美術館":"キンメダイ","海女美術大学":"海女美 / アマビ","チョウザメ造船":"チョウザメ","ザトウマーケット":"ザトウ","スメーシーワールド":"スメーシー","クサヤ温泉":"クサヤ","ヒラメが丘団地":"ヒラメ","ナンプラー遺跡":"ナンプラー","マンタマリア号":"マンタ / マンタマリア","コンブトラック":"コンブ","タラポートショッピングパーク":"タラポ / タラポート","オヒョウ海運":"オヒョウ","バイガイ亭":"バイガイ","ネギトロ炭鉱":"ネギトロ","カジキ空港":"カジキ","リュウグウターミナル":"リュウグウ","デカライン高架下":"デカライン","タカアシ経済特区":"タカアシ","ゴンズイ地区":"ゴンズイ","グランドバンカラアリーナ":"グラバン",
"スプラシューター":"スシ / スプシュ","スプラシューターコラボ":"スシコラ","プライムシューター":"プライム","ジェットスイーパー":"ジェッスイ","わかばシューター":"わかば","もみじシューター":"もみじ","シャープマーカー":"シャプマ","プロモデラーMG":"モデラー / 銀モデ","プロモデラーRG":"金モデ","N-ZAP85":"黒ザップ / ザップ","N-ZAP89":"赤ザップ","ボールドマーカー":"ボールド","ボトルガイザー":"ボトル","スペースシューター":"スペシュ","ホットブラスター":"ホッブラ","ロングブラスター":"ロンブラ","クラッシュブラスター":"クラブラ","ラピッドブラスター":"ラピブラ / ラピ","Rブラスターエリート":"ラピエリ / エリート","カーボンローラー":"カーボン","スプラローラー":"スプロラ","ダイナモローラー":"ダイナモ","ヴァリアブルローラー":"ヴァリロ / ヴァリ","ワイドローラー":"ワイロ","フィンセント":"フィンセ","スプラチャージャー":"スプチャ","リッター4K":"リッター","14式竹筒銃・甲":"竹筒 / 竹","ソイチューバー":"ソイチュ","バケットスロッシャー":"バケスロ","スクリュースロッシャー":"スクスロ / 洗濯機","オーバーフロッシャー":"オフロ","エクスプロッシャー":"エクス","スプラスピナー":"スプスピ","バレルスピナー":"バレル","ハイドラント":"ハイドラ","クーゲルシュライバー":"クーゲル","ノーチラス47":"ノーチラス / ノーチ","スパッタリー":"スパ","スプラマニューバー":"スプマニュ / マニュ","ケルビン525":"ケルビン","デュアルスイーパー":"デュアル","クアッドホッパーブラック":"クアッド","ガエンFF":"ガエン","パラシェルター":"パラシェル","キャンピングシェルター":"キャンプ / キャンシェル","スパイガジェット":"スパガ","トライストリンガー":"トラスト","ジムワイパー":"ジム","ドライブワイパー":"ドラワイ","デンタルワイパーミント":"デンタル"}
# More ways of asking what 1.9.1 already knew, and of ordering.
ASK_MORE={
"de":{"xp":"meine x p / wie viel x p habe ich / meine x p in {rule} / wie viel x p habe ich in {rule}","louder":"etwas lauter / ein bisschen lauter","softer":"etwas leiser / ein bisschen leiser","sleep":"hör auf zu lauschen"},
"es":{"xp":"mi x p / cuánto x p tengo / mi x p en {rule} / cuánto x p tengo en {rule}","louder":"un poco más alto / más volumen","softer":"un poco más bajo / menos volumen","tip":"qué me aconsejas"},
"it":{"xp":"i miei x p / quanti x p ho / i miei x p in {rule} / quanti x p ho in {rule}","louder":"un po' più forte / più volume","softer":"un po' più piano / meno volume"},
"nl":{"xp":"mijn x p / hoeveel x p heb ik / mijn x p in {rule} / hoeveel x p heb ik in {rule}","louder":"iets harder / wat harder","softer":"iets zachter / wat zachter"},
"ru":{"xp":"мой x p / сколько у меня x p / мой x p в {rule} / сколько у меня x p в {rule}","louder":"чуть громче / погромче","softer":"чуть тише / потише"},
"ja":{"xp":"私の x p は / x p はいくつ / {rule}の x p は","louder":"もっと大きな声で / 大きな声で / 声を大きくして / もう少し大きく","softer":"もっと小さな声で / 小さな声で / 声を小さくして / もう少し小さく","pause":"{n}分休憩 / {n}分休む / {n}分休憩する","sleep":"聞くのをやめて / もう聞かないで"},
"ko":{"xp":"내 x p / x p 몇이야 / {rule} x p","louder":"더 크게 / 좀 더 크게 / 소리 키워 줘","softer":"더 작게 말해 줘 / 좀 더 작게 / 소리 줄여 줘","pause":"{n} 분 휴식 / {n} 분 쉴게 / {n} 분만 쉴게 / {n} 분 쉬자"},
"zh-CN":{"xp":"我的 x p / x p 是多少 / 我{rule}的 x p","louder":"大声一点 / 声音大一点 / 大点声 / 再大声点","softer":"小声一点 / 声音小一点 / 小点声 / 再小声点","open":"开启{page} / 查看{page} / 看{page}","pause":"休息{n}分钟 / 我休息{n}分钟"},
}
for _l,_x in {"de":"was läuft später / welche arenen später","es":"qué mapas hay luego / qué hay más tarde","it":"che mappe ci sono dopo / cosa c'è più tardi","nl":"welke kaarten zijn er later / wat is er later","ru":"какие карты позже / что будет позже / какие карты потом","ja":"後のステージは / この後のステージは","ko":"나중에 무슨 맵이야 / 이따 무슨 맵이야","zh-CN":"之后什么地图 / 等下什么地图 / 待会儿什么地图"}.items(): ASK_MORE[_l]["next"]=_x
WORDS_MORE={"zh-CN":{"go.open":"开启 / 查看 / 看","go.search":"搜寻 / 寻找 / 找找","go.click":"点选 / 按一下","go.on":"启动","go.set":"设定成 / 设定为 / 调整为"},"nl":{"themes.x":""},"ja":{"go.open":"開けて / 見る"},"ko":{"go.open":"틀어 줘","o.best":"나아 / 나은"}}
THEMES_MORE={"nl":{"black":"zwarte / donkere","purple":"paarse","night":"blauwe / nachtblauwe","abyss":"groene","wine":"rode / wijnrode"},"de":{"black":"schwarze / schwarzes / dunkle / dunkles","night":"blaue / blaues","abyss":"grüne / grünes","wine":"rote / rotes"}}
import round2
def make(l,i):
    P=f"/home/claude/splats/voice/lang/{l}.json"; S=json.load(open(P,encoding="utf-8")); B=json.load(open(D+f"base/{l}.json",encoding="utf-8")); d=json.loads(json.dumps(B))
    d["say"].update({k:v[i] for k,v in SAY.items()}); d["ask"].update({k:v[i] for k,v in ASK.items()})
    for k,x in ASK_MORE.get(l,{}).items(): d["ask"][k]=" / ".join(dict.fromkeys((d["ask"][k]+" / "+x).split(" / ")))
    for c,x in WITH.get(l,{}).items(): d["say"][f"cls.{c}.with"]=x
    if l=="ru": d["say"].update(RU)
    if l=="ru": d["say"].update({k:v.replace("в «{mode}»","в режиме «{mode}»") for k,v in d["say"].items()})
    if l=="de": d["say"].update({k:DE_MODE(v) for k,v in d["say"].items()}); d["say"]["f.mode"]="im Modus {v}"
    d["words"]={k:v[i] for k,v in WORDS.items()}
    for k,v in REST.items():
        s,_,x=k.partition(".")
        if s in("links","leads"): d[s]=v[i]
        else: d.setdefault(s,{})[x]=v[i]
    for k,x in WORDS_MORE.get(l,{}).items():
        if k in d["words"]: d["words"][k]+=" / "+x
    for k,x in THEMES_MORE.get(l,{}).items(): d["themes"][k]+=" / "+x
    for c,x in CLASS_MORE.get(l,{}).items(): d["classes"][c]+=" / "+x
    for c,x in CLASS_LESS.get(l,{}).items(): d["classes"][c]=" / ".join(w for w in d["classes"][c].split(" / ") if w not in x)
    for r,x in RULES_MORE.get(l,{}).items(): d["rules"][r]=" / ".join(dict.fromkeys((d["rules"][r]+" / "+x).split(" / ")))
    d["numbers"]=numbers(l); d["big"]={str(n):big(l,n) for n in range(500,5001,50)}
    d["small"]=SMALL[l]; d["same"]=SAME.get(l,[]); d["notnames"]=NOT.get(l,""); d["aloud"]=aloud(l); d["typed"]=TYPED[l]; d["turns"]=TURNS[l]; d["lists"]=LISTS[l]; d["settings"]=SETTINGS[l]
    if not d["leads"]: d.pop("leads")
    if l=="ja": d["nick"]=NICK_JA
    if l in ("ja","ko","zh-CN","ru"):
        tag={"ja":"ja-JP","ko":"ko-KR","zh-CN":"zh-CN","ru":"ru-RU"}[l]
        names=[v for k,v in json.load(open("/home/claude/scratch/voix/names.json",encoding="utf-8")).items() if k.startswith("weapon|") and k.endswith("|"+tag)]
        d["figures"]={n:said(l,int(n)) for n in sorted({x for v in names for x in re.findall(r"\d+",v)},key=int) if 0<int(n)<10000}
    round2.apply(l,d)
    return d
def write(l,d):
    P=f"/home/claude/splats/voice/lang/{l}.json"
    with open(P,"w",encoding="utf-8") as f: json.dump(d,f,ensure_ascii=False,indent=1); f.write("\n")
if __name__=="__main__":
    import os
    os.makedirs(D+"base",exist_ok=True)
    for l in L+["zh-TW"]:
        p=D+f"base/{l}.json"
        if not os.path.exists(p): open(p,"w",encoding="utf-8").write(open(f"/home/claude/splats/voice/lang/{l}.json",encoding="utf-8").read())
    for i,l in enumerate(L): write(l,make(l,i))
    # Traditional Chinese: what is said and read in its characters; what is heard stays in the simplified ones of Vosk.
    cc=opencc.OpenCC("s2twp"); cn=json.load(open("/home/claude/splats/voice/lang/zh-CN.json",encoding="utf-8")); tw=json.load(open(D+"base/zh-TW.json",encoding="utf-8"))
    def conv(o): return cc.convert(o) if isinstance(o,str) else [conv(x) for x in o] if isinstance(o,list) else {k:conv(v) for k,v in o.items()} if isinstance(o,dict) else o
    out=json.loads(json.dumps(tw)); out["say"].update({k:conv(v) for k,v in cn["say"].items() if k not in tw["say"]})
    for k in ("ask","words","rules","modes","terms","classes","ordinals","themes","links","leads","big","numbers","small","same","notnames","turns","lists","settings","figures"): out[k]=cn[k]
    for k in ("offer","examples","aloud"): out[k]=conv(cn[k])
    out["typed"]=cn["typed"]; out["simplified"]=True
    names=lambda f,t:list(json.load(open(f"/home/claude/scratch/ecoute/noms/{f}.json",encoding="utf-8"))[t].values())
    short={"龙宫转运站":"龙宫","臭鱼干温泉":"臭鱼干","醋饭海洋世界":"醋饭","十路通高架桥下":"十路通","贝见亭":"贝见","鳗鲶区":"鳗鲶","鱼露遗迹":"鱼露","鬼头刀SPA度假区":"鬼头刀","比目鱼住宅区":"比目鱼","真鲭跨海大桥":"真鲭","座头购物中心":"座头","蛮颓大巨蛋":"大巨蛋","鲟鱼造船厂":"鲟鱼","鬼蝠鲼玛利亚号":"鬼蝠鲼 / 玛利亚","金眼鲷美术馆":"金眼鲷","旗鱼机场":"旗鱼","葱鲔鱼煤矿场":"葱鲔鱼 / 煤矿","鱼肉碎金属":"鱼肉碎","塔拉波特购物公园":"塔拉波特","高脚经济特区":"高脚","竹蛏疏洪道":"竹蛏","大比目鱼海运中心":"大比目鱼","海女美术大学":"海女","昆布赛道":"昆布","烟管鱼市场":"烟管鱼","温泉花大峡谷":"温泉花"}
    a,b=names("CNzh","CommonMsg/VS/VSStageName"),names("TWzh","CommonMsg/VS/VSStageName"); assert set(short)<=set(a),set(short)-set(a)
    cn["nick"]=short; out["nick"]={y:short[x] for x,y in zip(a,b) if x in short}
    write("zh-CN",cn); write("zh-TW",out)
    fr=json.load(open("/home/claude/splats/voice/lang/fr.json",encoding="utf-8"))
    for l in L+["zh-TW","en"]:
        d=json.load(open(f"/home/claude/splats/voice/lang/{l}.json",encoding="utf-8"))
        lack={k:[x for x in fr[k] if x not in d.get(k,{})][:8] for k in ("ask","say","words","terms","classes","modes","offer","examples","ordinals")}
        print(l,{k:v for k,v in lack.items() if v},[k for k in fr if k not in d])
