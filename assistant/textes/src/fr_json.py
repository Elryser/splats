# -*- coding: utf-8 -*-
# écrit dans voice/lang/fr.json le vocabulaire français (mots, modes, nombres, sons pareils)
import json,re,sys
P="/home/claude/splats/voice/lang/fr.json"
WORDS={
 # ce qu'on compte
 "m.wr":"win rate / taux de victoire(s) / pourcentage(s) (de victoire(s)) / pour cent de victoire(s) / win ratio / taux de (win|réussite) / ratio de victoire(s) / win",
 "m.win":"victoire(s) / matchs gagnés / gagné / gagne / remporté(s) / fois gagné",
 "m.loss":"défaite(s) / matchs perdus / perdu / perds / perd",
 "m.game":"match(s) / partie(s) / game(s) / combat(s)",
 "m.kill":"kill(s) / élimination(s) / tué(s) / tue / frag(s) / kil",
 "m.assist":"assist / assistance(s) / passes décisives",
 "m.ka":"kills (et|plus) assist / éliminations (et|plus) assistances",
 "m.death":"mort(s) / meurs / meurt / mourir / fois mort",
 "m.kd":"ratio / ratio kill(s) mort(s) / ratio élimination(s) mort(s) / k d / kill(s) par mort",
 "m.special":"spéciaux / spécial(e)(s) / arme(s) spéciale(s) / ultime(s)",
 "m.paint":"encrage / encré(s) / encre / encrer / point(s) d'(encrage|encre) / peinture / peint / surface",
 "m.ko":"k o",
 "m.time":"temps / heure(s) / temps de jeu / heures de jeu / minutes",
 "m.duration":"durée / dure / duré / durent",
 "m.xp":"x p / expérience / puissance (x)",
 "m.medal":"médaille(s)",
 "m.streak":"de suite / d'affilée / à la suite / consécutives",
 # comment
 "a.avg":"en moyenne / par (match|partie|game) / (ma|la) moyenne / moyenne",
 "a.min":"par minute / à la minute / minute",
 "a.total":"en tout / au total / total",
 "a.max":"maximum / au maximum / record(s) / plus (gros|grosse|grand|grande) / au mieux / max / le plus haut / plus haut",
 "a.last":"(le|au|du|mon|ce) dernier match / (la|à la|ma) dernière (partie|game) / dernier match / (la|à la) dernière",
 "a.prev":"(l'|mon |le |du |au |à l')avant dernier match / avant dernier match / (le|du|au) match d'avant / (le|du|au) match précédent / celui d'avant / celle d'avant / match précédent",
 # lequel
 "o.best":"meilleur(e)(s) / le mieux / mieux / plus fort(e) / fort / bon(s) / bonne(s)",
 "o.worst":"pire(s) / le moins bien / moins bien / plus mauvais(e) / mauvais(e)(s) / plus faible(s) / éviter / nul",
 "o.most":"le plus (de|d') / le plus / le plus souvent / la plus / les plus / plus souvent / plus de / plus",
 "o.least":"le moins (de|d') / le moins / le moins souvent / la moins / les moins / moins de",
 # par quoi
 "b.map":"map(s) / carte(s) / terrain(s) / stage(s)",
 "b.weapon":"arme(s)",
 "b.rule":"mode(s) / mode(s) de jeu / règle(s)",
 "b.hour":"heure(s) / moment(s) de la journée / moment(s)",
 "b.day":"jour(s) / jour(s) de la semaine",
 "b.mate":"coéquipier(s) / partenaire(s) / ami(s) / pote(s) / mate(s) / avec qui",
 "b.player":"joueur(s) / adversaire(s) / ennemi(s) / contre qui / quelqu'un",
 "b.foe":"arme(s) (adverse|adverses|ennemie|ennemies|en face)",
 # avec, contre
 "r.with":"avec / au / dans mon équipe / dans l'équipe / allié(e)",
 "r.against":"contre / face (à|aux|au) / en face / adverse(s)",
 "r.team":"dans mon équipe / dans l'équipe / de mon côté",
 "r.cross":"croise(s) / croisé(s) / rencontre / rencontré / affronte / affronté / vois",
 "r.beats":"me (bat|battent) (le plus|souvent) / me pose(nt) (le plus de|des|un) problème(s) / me gêne(nt) (le plus) / m'embête / me tue(nt) (le plus)",
 "q.count":"combien de fois / combien (de|d') / combien",
 "v.play":"joue / joué(s) / jouée(s) / jouer / utilise / prends",
 "m.sum":"bilan / résultat(s) / stats / statistique(s) / chiffres",
 # quand
 "w.day":"aujourd'hui / ce soir / ce matin / cet après midi / (de|dans) la journée / (de|dans) la soirée / du jour",
 "w.yesterday":"hier / hier soir / d'hier",
 "w.week":"cette semaine / (de|dans) la semaine / ces derniers jours / ces sept derniers jours",
 "w.lastweek":"(la|de la) semaine (dernière|passée|d'avant)",
 "w.month":"ce mois ci / ce mois / du mois / ces dernières semaines",
 "w.lastmonth":"(le|du) mois (dernier|passé|d'avant)",
 "w.season":"cette saison / de la saison / la saison en cours / la saison / ma saison",
 "w.lastseason":"(la|de la|à la) saison (dernière|passée|d'avant|précédente)",
 "w.session":"cette session / (de|dans) la session / ma session / (dans|de) ma session / la session / depuis tout à l'heure / depuis le début de la session / là",
 "w.lastsession":"(ma|la|de la|de ma) (dernière session|session d'avant|session précédente)",
 "w.weekend":"(le|les|ce|du) week end(s)",
 "w.morning":"le matin / les matins / matin",
 "w.afternoon":"l'après midi / les après midi / après midi",
 "w.evening":"le soir / les soirs / en soirée / soir",
 "w.night":"la nuit / les nuits / nuit / après minuit",
 "w.year":"cette année / de l'année",
 "w.ever":"depuis le début / depuis toujours / de tous les temps / depuis le début du jeu / de ma vie",
 "last.n":"(sur |dans |de |)(mes |les |)({n} derniers|{n} dernières) (matchs|parties|games) / {n} derniers / {n} dernières",
 "after.n":"après {n} défaites (de suite|d'affilée)",
}
MODES={"x":"match(s) x / en x / mode x","anarchy":"anarchie / match(s) anarchie","anarchy_series":"série(s) / anarchie série(s)","anarchy_open":"ouvert(e)(s) / anarchie ouvert(e) / open","turf":"guerre(s) de territoire / territoire / match(s) classique(s)","private":"privé(e)(s) / partie(s) privée(s) / match(s) privés / scream","fest":"festival / match(s) festival","challenge":"défi(s)"}
RULES={"zones":"zone / zones / défense de zone / défense de zones","tower":"tour / la tour / expédition / expédition risquée","rainmaker":"mission / mission bazooka / bazooka / bazooka carpe / mission bazooka carpe / carpe","clams":"palourdes / pluie de palourdes / pluie"}
SMALL="c' est ces quoi quel mon ma mes je j' e a en on fait fai fais combien de d' du des le la les l' un une que qu' ce qui y il sur au aux pour dan dans et ou me m' te t' se s' ça ne n' pas etre suis suis es sont sont avon avons ton ta tes ces donne dis moi montr voir est ai ait eu eut avoir avai alor bon si on nou nous par plu tou tout toute depui moi"
SAME=[["^(et|est|he|es|ai|ait|aient|hey)$","e"],["^(ces|ses|sait|sais)$","ces"],["^(mets|mais|met)$","mes"],["^(qu'elle|quelle|quelles|quels)$","quel"],["^(clique|clic|clics|cliquer)$","cliq"],["^(ou)$","ou"],["^(as|ah)$","a"],["^(veux|peux|peut|veut)$","peu"],["^(sauf)$","sauf"],["(?<=.{3})(ees|ee|es|er|ez|ent|e|s|x|t|d|z)$",""]]
U="zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize dix-sept dix-huit dix-neuf".split()
D={20:"vingt",30:"trente",40:"quarante",50:"cinquante",60:"soixante"}
def num(n):
    if n<20: return U[n]
    d=n//10*10; u=n%10
    return D[d] if not u else f"{D[d]} et un" if u==1 else f"{D[d]}-{U[u]}"
N={str(n):num(n) for n in range(1,61)};N["1"]="un / une";N["21"]+=" / vingt et une";N["31"]+=" / trente et une";N["41"]+=" / quarante et une";N["51"]+=" / cinquante et une";N["100"]="cent";N["200"]="deux cents"
if __name__=="__main__":
    d=json.load(open(P,encoding="utf-8"));d["words"]=WORDS;d["modes"]=MODES;d["rules"]=RULES;d["same"]=SAME;d["small"]=SMALL;d["numbers"]=N
    json.dump(d,open(P,"w",encoding="utf-8"),ensure_ascii=False,indent=1);open(P,"a").write("\n");print(len(WORDS),"mots")
