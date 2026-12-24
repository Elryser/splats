# -*- coding: utf-8 -*-
import json
P="/home/claude/splats/voice/lang/fr.json"
ASK={
 "joke":"raconte(-moi|) une blague / dis(-moi|) une blague / une blague / fais-moi rire / tu connais une blague",
 "weather":"quel temps (il fait|fait il|fait-il) / il fait quel temps / c'est quoi la météo / la météo / il va pleuvoir (demain|) / il pleut",
 "robot":"tu es (un robot|une i a|humain|réel|vivant) / t'es (un robot|une i a|humain|réel) / est-ce que tu es (humain|un robot|une i a)",
 "taste":"c'est quoi ton arme préférée / ton arme préférée / tu joues quelle arme / c'est quoi ta map préférée / tu joues à splatoon",
 "badges":"combien de badges (j'ai|j'ai eu|j'ai obtenu) / j'ai combien de badges / combien de badges il me manque / combien de badges il me reste / il me manque combien de badges / mes badges (du jeu|) / combien il me manque de badges",
 "nextbadge":"(c'est quoi|quel est) mon prochain badge / (c'est quoi|quel est) le badge le plus proche / quel badge est le plus proche / le badge le plus facile (à avoir|) / quel badge je peux avoir / quels badges je peux avoir / mon prochain badge / un badge facile",
 "factors":"(c'est quoi) mes facteurs de victoire / qu'est-ce qui me fait gagner / ce qui me fait gagner / pourquoi je gagne / comment je gagne / qu'est-ce qui fait que je gagne",
 "lossways":"comment je perds / comment je perds le plus souvent / de quelle façon je perds / je perds comment / comment je perds mes matchs",
 "kotime":"à quel moment je prends des k o / quand est-ce que je prends des k o / je me fais mettre k o quand / je prends mes k o à quel moment",
 "patch":"depuis la mise à jour / depuis le dernier patch / est-ce que je joue mieux depuis la mise à jour / est-ce que je joue mieux depuis le patch / est-ce que je suis meilleur depuis le dernier patch / avant et après le patch / est-ce que le patch m'a changé quelque chose",
 "pausehelp":"est-ce que les pauses m'aident / est-ce que les pauses servent / est-ce que je joue mieux après une pause / l'effet d'une pause / faire une pause ça m'aide / relancer direct ou faire une pause / ça sert à quelque chose les pauses / une pause ça change quoi",
 "setvalue":"combien vaut un set / combien vaut un set gagné / combien vaut un set perdu / combien je gagne par set / combien rapporte un set / combien coûte un set perdu / combien je prends par set / un set ça rapporte combien / combien de sets j'ai gagnés",
 "meta":"(c'est quoi) la méta / la méta en ce moment / l'arme la plus jouée du top cinq cents / (c'est quoi) l'arme la plus jouée du top cinq cents / les armes du top cinq cents / quelle arme est méta / les armes les plus jouées au top / quelles armes montent (dans le top cinq cents) / les armes en hausse / quelle arme monte",
 "deathcause":"qu'est-ce qui me tue / qu'est-ce qui me tue le plus / pourquoi je meurs / pourquoi je meurs autant / comment je meurs / de quoi je meurs / je meurs de quoi",
 "toreview":"combien de matchs il me reste à revoir / combien de matchs à revoir / les matchs à revoir / quels matchs je dois revoir / il me reste des matchs à revoir",
 "lastxp":"c'était quoi mon x p la saison dernière / mon x p de la saison dernière / j'avais combien d'x p / j'étais à combien la saison dernière / j'ai fini à combien la saison dernière",
 "teamsets":"combien de scream on a fait / combien de sets on a fait / nos derniers scream / nos derniers sets / les derniers sets de l'équipe / le dernier scream / on a gagné combien de sets / notre bilan en équipe",
 "teambest":"(c'est quoi) notre meilleure map / quelle map on doit demander / quelle map on doit prendre / notre meilleure map en équipe / la meilleure map de l'équipe / quelle map choisir en équipe / les maps à demander",
 "teamworst":"(c'est quoi) notre pire map / quelle map il faut éviter avec l'équipe / quelle map on doit éviter / la pire map de l'équipe / les maps à éviter en équipe",
 "lastmedals":"j'ai eu quelles médailles (au dernier match) / mes médailles du dernier match / quelles médailles j'ai eues / les médailles du dernier match",
 "mastered":"combien d'armes j'ai maîtrisées / combien d'armes au niveau cinq / combien d'armes au niveau dix / combien d'armes j'ai montées",
}
MORE={
 "bestbuild":"je devrais changer de build / est-ce que je devrais changer de build / mon build est bon / est-ce que mon build est bon / quel build je devrais essayer",
 "goal":"combien de sets il me faut (pour atteindre mon objectif|pour mon objectif) / combien de sets avant mon objectif / combien de matchs avant mon objectif","rank":"combien il me manque pour passer (s|s plus|s plus dix|s plus vingt|s plus cinquante) / combien de points pour passer (s|s plus|s plus dix|s plus vingt)",
 "top":"je suis combien ancienne / je suis le combien / ",
 "better":"est-ce que je m'améliorer en ce moment / est-ce que je ma meilleure en ce moment",
 "do.down":"descend / descend encore / descend un peu",
 "set":"où on est ma série / on est ma série",
 "challenge":"hier défi en ce moment / y a un défi",
 "tip":"un autre conseil / encore un conseil / d'autres conseils / un conseil de plus",
 "howto":"comment je la bats / comment je le bats / comment la battre / comment le battre / comment les battre / comment je fais contre / comment jouer contre / comment je joue contre elle / comment je joue dessus / comment jouer dessus",
 "top2":"je suis combientième / quelle est ma place / ma place / mon classement / mon classement actuel / quelle place je ferais au classement / je serais combientième / ma place théorique",
 "coach":"qu'est-ce que je dois retenir / ce que je dois retenir / qu'est-ce que je dois travailler / sur quoi je dois travailler / qu'est-ce que je dois améliorer / qu'est-ce que je peux améliorer / comment progresser / comment je peux progresser / comment m'améliorer",
}
SAY={
 "joke":"Deux calamars se battent. À la fin, ils sont en nage. // Un rouleau entre dans un bar. Depuis, tout est repeint. // Pourquoi un sniper ne s'énerve jamais ? Il sait prendre du recul. // C'est l'histoire d'une palourde qui voulait marquer. Elle s'est ouverte trop tôt.",
 "weather":"Ici, il pleut de l'encre, comme tous les jours. Pour le reste, regarde par la fenêtre. // Je ne vois que la météo de Cité-Clabousse : risque d'encre toute la soirée.",
 "robot":"Je suis un programme, sur ton PC. Mais je connais tes matchs mieux que tes potes. // Pas humain, non. Juste un programme qui a regardé tous tes matchs.",
 "taste":"Je n'ai pas de mains, alors je regarde les tiennes. // J'aime bien celle avec laquelle tu gagnes. Demande-moi laquelle.",
 "badges":"Tu as {n} badges du jeu. // {n} badges du jeu, pour l'instant.","badges.left":"Il en reste {n}, dont {w} qui viennent des armes. // Il t'en manque {n}. La plupart se gagnent avec les armes.","badges.none":"Je n'ai pas encore la liste de tes badges. Elle arrive avec la prochaine synchro.",
 "badge.star":"Le plus proche : {name}, au niveau {star}. Encore {left} points d'expérience avec elle. // Avec {name}, il te reste {left} points pour passer au niveau {star}.","badge.stars4":"Celui des {n} armes au niveau 4 : tu en as {have}.","badge.level":"Celui du niveau {n} : tu es au {have}. // Le badge du niveau {n}. Tu es au {have}, ça vient tout seul en jouant.","badge.top":"Le top {n} : tu es {rank}e en {rule}. // Celui du top {n}. En {rule}, tu es {rank}e pour l'instant.","badge.power":"Celui des {n} d'XP : tu es à {have} en {rule}.",
 "factors.deaths":"Tes morts, surtout : {x} par match quand tu gagnes, {y} quand tu perds. // Ce qui change le plus quand tu gagnes, ce sont tes morts : {x}, contre {y} dans tes défaites.","factors.deaths.too":"Et tes morts comptent aussi : {x} contre {y}.",
 "factors.kills":"Tes éliminations : {x} par match quand tu gagnes, {y} quand tu perds. // Quand tu gagnes, tu es à {x} éliminations. Quand tu perds, à {y}.","factors.kills.too":"Tes éliminations comptent aussi : {x} contre {y}.",
 "factors.assists":"Tes assistances : {x} quand tu gagnes, {y} quand tu perds. Tu gagnes en jouant avec les autres.","factors.assists.too":"Et tes assistances : {x} contre {y}.",
 "factors.specials":"Tes spéciaux : {x} par match quand tu gagnes, {y} quand tu perds. // Ce sont tes spéciaux qui font la différence : {x} dans tes victoires, {y} dans tes défaites.","factors.specials.too":"Et tes spéciaux : {x} contre {y}.",
 "factors.paint":"Ton encrage : {x} points quand tu gagnes, {y} quand tu perds.","factors.paint.too":"Et ton encrage : {x} contre {y}.",
 "factors.none":"Rien ne ressort clairement pour l'instant : tes stats sont les mêmes quand tu gagnes et quand tu perds. // Aucune stat ne fait la différence à elle seule, chez toi.","factors.few":"Il me faut {n} matchs classés pour le savoir.",
 "loss.koFast":"Surtout par K.O. rapide : {p} % de tes défaites, avant trois minutes. // {k} défaites sur {n} sont des K.O. avant trois minutes. C'est au départ que ça se joue.","loss.koLate":"Surtout par K.O. en fin de match : {p} % de tes défaites. // {k} défaites sur {n} finissent en K.O. après trois minutes.",
 "loss.timeClose":"Surtout au temps, et de très peu : {p} % de tes défaites. // Le plus souvent, tu perds au temps, à quelques points : {k} fois sur {n}.","loss.timeWide":"Surtout au temps, et loin derrière : {p} % de tes défaites. // Le plus souvent, tu perds au temps, largement : {k} fois sur {n}.",
 "loss.koFast.too":"Ensuite, {k} K.O. rapides.","loss.koLate.too":"Ensuite, {k} K.O. en fin de match.","loss.timeClose.too":"Et {k} sont perdues de très peu.","loss.timeWide.too":"Et {k} sont perdues largement au temps.",
 "kotime":"Surtout entre {a} et {b} minutes : {k} K.O. sur {n}. // Le moment dangereux, c'est entre {a} et {b} minutes : {k} sur {n}.","kotime.few":"Tu n'en as presque jamais pris : {n} en tout. // Trop peu pour le dire, et c'est tant mieux : {n} K.O. contre toi.",
 "patch.up":"Oui ! {p} % de victoires depuis la {v}, contre {q} % avant. // La {v} te réussit : {p} %, et avant tu étais à {q}.","patch.down":"Un peu moins bien : {p} % depuis la {v}, contre {q} % avant. // Depuis la {v}, tu es à {p} %. Avant, c'était {q}.","patch.even":"Ça n'a rien changé : {p} % depuis la {v}, {q} % avant. // Pareil qu'avant, ou presque : {p} % contre {q}.","patch.few":"Je n'ai pas assez de matchs des deux côtés du patch pour comparer.",
 "pausehelp.zero":"Je ne peux pas encore le dire : je n'ai vu aucune pause après une défaite pendant tes sessions. Fais-en {k}, et je te réponds.",
 "pausehelp.yes":"Oui, vraiment : après une défaite et {min} minutes de pause, tu gagnes {pause} % du temps. Si tu relances direct, {direct} %. // Oui ! {pause} % après une pause, {direct} % sans. Ne t'en prive pas.","pausehelp.no":"Pas chez toi : {pause} % après une pause, {direct} % si tu enchaînes. Reste chaud, plutôt.","pausehelp.even":"Ça ne change pas grand-chose : {pause} % avec, {direct} % sans.","pausehelp.few":"Je ne peux pas encore le dire : tu n'as fait que {n} {n#pause|pauses} après une défaite. À {k}, je te réponds. // Il me faut {k} pauses après une défaite pour comparer, et tu en as fait {n}. Tu ne t'arrêtes jamais, toi !",
 "setvalue":"Un set gagné te rapporte {a} points en moyenne, et un set perdu t'en coûte {b}. // En moyenne, plus {a} quand tu gagnes le set, moins {b} quand tu le perds.","setvalue.even":"Il faut en gagner {p} % pour ne pas descendre. // Pour monter, vise plus de {p} % de sets gagnés.","setvalue.none":"Je n'ai pas encore vu assez de sets de Match X finis pour le dire.",
 "meta":"En {rule}, c'est {name}, à {p} % du top 500. Ensuite, {list}. // L'arme du moment en {rule}, c'est {name} : {p} % des 500 meilleurs. Derrière, il y a {list}.","meta.up":"Et ça monte pour {name} : {n} joueurs de plus en une semaine.",
 "deathcause.none":"Nintendo ne donne que ton nombre de morts, pas la raison. Revois {n} {n#match|matchs} dans la Revue, et je te dirai ce qui revient. Je l'ouvre ? // Je ne peux pas le deviner tout seul. Dans la Revue, tu notes pourquoi tu es mort : encore {n} {n#match|matchs}, et j'ai la réponse. On y va ?",
 "toreview":"{n} {n#match t'attend|matchs t'attendent} dans la Revue. On y va ? // Il y en a {n} dans la Revue. Je te l'ouvre ?","toreview.none":"Aucun, tu es à jour !",
 "lastxp":"{where}, tu as fini à {n}, avec un pic à {top}. // Tu étais à {n} à la fin, {where}. Ton plus haut, c'était {top}.",
 "teamsets":"{n} {n#set|sets} avec ton équipe, dont {w} {w#gagné|gagnés}. // Vous avez joué {n} {n#set|sets}, et vous en avez gagné {w}.","teamsets.won":"Le dernier, c'était {date} : gagné {a} à {b}.","teamsets.lost":"Le dernier, c'était {date} : perdu {b} à {a}.",
 "medals":"Tu as eu {list}. // {list}. Bien joué.","medals.none":"Aucune médaille au dernier match.","mastered":"Tu as {n} {n#arme|armes} au niveau 5 ou plus, dont {m} au niveau 10. // {n} {n#arme|armes} au niveau 5, et {m} au maximum, sur {k} jouées.",
 "when.date":"le {v}","when.recent":"{v}",
 "fig.winN":"{v} sur tes {n} derniers. // Tu en as gagné {v} sur les {n} derniers.","fig.lossN":"{v} sur tes {n} derniers. // Tu en as perdu {v} sur les {n} derniers.",
 "rank.nextN":"Ensuite, {name}, avec {x}. // Juste derrière, {name} : {x}.","rank.hour.next":"Ensuite, vers {name}, à {x}.","rank.day.next":"Ensuite, le {name}, à {x}.","rank.rule.next":"Ensuite, en {name}, à {x}.",
 "rank.rule.best":"C'est en {name} que tu gagnes le plus : {p} %, sur {n} {n#match|matchs}. // En {name} : {w} gagnés sur {n}, soit {p} %.","rank.rule.worst":"C'est en {name} que c'est le plus dur : {p} %, sur {n} {n#match|matchs}. // En {name} : {p} % de victoires seulement.","rank.rule.most":"C'est en {name} que tu joues le plus : {n} {n#match|matchs}.","rank.rule.least":"C'est en {name} que tu joues le moins : {n} {n#match|matchs}.",
 "nowTurf":"En {mode}, c'est {a} et {b}, encore {left}. // {a} et {b} en {mode}, pour encore {left}.",
 "openNone":"Il faut que SPLATS soit ouvert sur ton PC pour ça. // Ouvre SPLATS sur ton PC, et redemande-moi.",
 "advice":"{text}",
}
DROP=["Après une défaite","Facteurs de victoire","Comment tu perds","Quand tu prends le KO","Par patch","Ce que vaut un set X","Méta de la semaine · top 500","Armes en hausse dans le Top 500","Ce qui te tue","À revoir","Vos derniers sets","À jouer, à éviter","Votre pool de maps","Place théorique","Classement actuel","Maîtrise","Ce qui compte en ce moment","À travailler","Tes sessions","Médailles"]
if __name__=="__main__":
    d=json.load(open(P,encoding="utf-8"));d["ask"].update(ASK);d["say"].update(SAY)
    d.pop("silent",None)
    for k,v in MORE.items():
        k=k.rstrip("2");have=d["ask"][k].split(" / ");d["ask"][k]=" / ".join(have+[x for x in v.split(" / ") if x not in have])
    tip=[x for x in d["ask"]["tip"].split(" / ") if x not in MORE["coach"].split(" / ")];d["ask"]["tip"]=" / ".join(tip)
    for k in DROP: d["topics"].pop(k,None)
    d["topics"]["Votre pool de maps"]="notre pool de maps / le pool de maps / les maps de l'équipe";d["topics"]["Ce qui compte en ce moment"]="ce qui compte en ce moment / ce qui compte";d["topics"]["À travailler"]="les maps à travailler / les maps que je dois travailler / quelle map travailler";d["topics"]["Maîtrise"]="la maîtrise de mes armes / mes armes maîtrisées"
    W=d["words"]
    def plus(k,v):
        have=W.get(k,"").split(" / ") if W.get(k) else [];W[k]=" / ".join(have+[x for x in v.split(" / ") if x not in have])
    plus("m.sum","niveau / mon niveau");plus("m.wr","mine rate / mine règle / win règle / win régler / mon win");plus("m.paint","point(s) encrage");plus("rot","y a quoi / qu'il y a");plus("q.who","qui / c'est qui / qui est-ce qui")
    m=d["modes"]["x"].split(" / ");d["modes"]["x"]=" / ".join(m+[x for x in ["match hé","match ex","matchs hé"] if x not in m])
    for k,v in {"next":"il y a quoi plus tard / les maps plus tard / c'est quoi les maps plus tard","lastfoes":"qu'est-ce qu'il y avait en face / qu'est-ce qu'il y a en face / c'était qui en face"}.items(): d["ask"][k]=" / ".join(dict.fromkeys((d["ask"][k]+" / "+v).split(" / ")))
    if " mis" not in d["small"]: d["small"]+=" mis mise mets met"
    plus("v.howto","comment battre / comment contrer / comment gérer") if False else None
    W["v.beat"]="comment (battre|contrer|gérer|vaincre|taper|tuer|arrêter) / comment on (bat|contre|gère) / comment je (bats|contre|gère) / quoi faire contre / je fais quoi contre / comment jouer contre / comment on joue contre"
    json.dump(d,open(P,"w",encoding="utf-8"),ensure_ascii=False,indent=1);open(P,"a").write("\n");print(len(d["ask"]),len(d["say"]),len(d["topics"]))
