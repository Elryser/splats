# -*- coding: utf-8 -*-
# les autres questions : phrases, termes, réponses
import json
P="/home/claude/splats/voice/lang/fr.json"
ASK={
 "prev":"(c'était quoi) (mon|le) match d'avant / (c'était quoi) mon avant dernier match / et celui d'avant / celui d'avant / le match précédent / l'avant dernier match / et le match d'avant",
 "lastplayed":"quand est-ce que j'ai joué pour la dernière fois / j'ai joué quand pour la dernière fois / c'était quand mon dernier match / mon dernier match c'était quand / ça fait combien de temps que j'ai pas joué / depuis quand j'ai pas joué / la dernière fois que j'ai joué",
 "lastscore":"(quel était|c'était quoi) le score du dernier match / le score du dernier match / j'ai gagné de combien / j'ai perdu de combien / c'était combien le dernier match / le score final",
 "lastfoes":"contre qui j'ai joué (au dernier match) / quelles armes il y avait en face / il y avait quoi en face / leurs armes / les armes d'en face / (c'était quoi) l'équipe d'en face / j'étais contre quoi / qui il y avait en face",
 "lastmates":"avec qui j'ai joué (au dernier match) / quelles armes j'avais dans mon équipe / (c'était quoi) mon équipe au dernier match / les armes de mon équipe / mes mates jouaient quoi",
 "lasttop":"qui a fait le plus de kills (au dernier match) / qui a le plus tué (au dernier match) / qui était le meilleur du match / qui a carry le match / j'étais le meilleur du match",
 "sessions":"combien de sessions (j'ai fait) / j'ai fait combien de sessions / combien de sessions j'ai joué",
 "bestsession":"(c'était quoi) ma meilleure session / ma plus belle session / mon meilleur soir",
 "worstsession":"(c'était quoi) ma pire session / ma plus mauvaise session / mon pire soir",
 "longsession":"(c'était quoi) ma plus longue session / ma session la plus longue",
 "dayrow":"combien de jours (de suite|d'affilée) j'ai joué / j'ai joué combien de jours (de suite|d'affilée) / je joue depuis combien de jours d'affilée / ma série de jours",
 "whenmap":"(c'est) quand {map} / quand est-ce qu'il y a {map} / quand est-ce que je peux jouer {map} / quand est-ce que je peux jouer sur {map} / {map} c'est quand / quand revient {map} / la prochaine fois qu'il y a {map}",
 "fest":"(c'est quand) le prochain festival / le festival c'est quand / il y a un festival / c'est quand le festival / quand est le prochain festival / le festival finit quand / le prochain festival c'est quand / il y a un festival bientôt",
 "challenge":"il y a un défi en ce moment / il y a un match challenge / (c'est quand) le prochain challenge / le prochain défi c'est quand / les matchs challenge / c'est quoi le challenge / il y a un challenge en ce moment",
 "build":"(c'est quoi) mon build / (c'est quoi) mon build actuel / (c'est quoi) mon build habituel / quel stuff je porte / quel build je porte / je porte quoi / je porte quel stuff / mon stuff / (c'est quoi) mon équipement / (c'est quoi) mon build avec {weapon} / (c'est quoi) mon build habituel avec {weapon} / mon stuff avec {weapon}",
 "bestbuild":"(c'est quoi) mon meilleur build / quel build marche le mieux / avec quel build je gagne le plus / mon meilleur stuff / quel build je devrais mettre / mon meilleur build avec {weapon}",
 "ability":"combien j'ai de {ability} / j'ai combien de {ability} / combien de {ability} (sur moi|dans mon build) / est-ce que j'ai de (la |l'|){ability} / j'ai de la {ability}",
 "teamkills":"qui fait le plus de kills dans l'équipe / qui tue le plus dans l'équipe / qui fait le plus de kills dans mon équipe / le meilleur tueur de l'équipe",
 "teamdeaths":"qui meurt le plus dans l'équipe / qui meurt le plus dans mon équipe / qui meurt trop dans l'équipe",
 "teamsafe":"qui meurt le moins dans l'équipe / qui meurt le moins dans mon équipe",
 "teamspecials":"qui fait le plus de spéciaux dans l'équipe / qui lance le plus de spéciaux dans l'équipe",
 "teampaint":"qui encre le plus dans l'équipe / qui encre le plus dans mon équipe",
 "division":"(c'est quoi) ma division / dans quelle division je suis / je joue dans quelle division / je suis dans quelle division",
 "first":"qui est premier (du top cinq cents) / c'est qui le premier (du top cinq cents) / qui est premier du classement / qui est numéro un / qui est top un / c'est qui le meilleur joueur (du monde) / le premier du classement",
 "firstweapon":"c'est qui le meilleur joueur (au|avec le) {weapon} / qui est le meilleur (au|avec le) {weapon} / qui est premier (au|avec le) {weapon} / le meilleur joueur (au|avec le) {weapon}",
 "stars":"combien d'étoiles j'ai (sur|avec) (le |la |l'|){weapon} / combien d'étoiles (sur|avec) (le |la |l'|){weapon} / combien d'étoiles j'ai / mes étoiles (sur|avec) (le |la |l'|){weapon} / combien il me manque pour la prochaine étoile",
 "version":"t'es à quelle version / tu es à quelle version / c'est quelle version / quelle version de splats / ta version / la version du logiciel",
 "synced":"quand est-ce que tu as synchronisé / c'était quand la dernière synchro / tu as synchronisé quand / mes matchs sont à jour / combien de matchs tu as enregistrés / tu as combien de matchs",
 "backup":"c'était quand ma dernière sauvegarde / ma dernière sauvegarde / mes données sont sauvegardées / de quand date ma sauvegarde",
 "news":"(c'est quoi) les nouveautés / quoi de neuf dans splats / qu'est-ce qui a changé dans splats / c'est quoi les dernières nouveautés / les nouveautés de la mise à jour",
 "missed":"combien de matchs j'ai ratés / combien de matchs manqués / il manque des matchs / est-ce qu'il manque des matchs / splats a raté des matchs",
 "define":"c'est quoi {term} / ça veut dire quoi {term} / qu'est-ce que c'est {term} / qu'est-ce que ça veut dire {term} / explique-moi {term} / ça sert à quoi {term} / {term} c'est quoi / {term} ça veut dire quoi",
 "teamopps":"contre quelles équipes on a joué / on a déjà joué contre quelle équipe / nos adversaires / on a joué contre qui avec l'équipe",
 "serieswon":"combien de séries j'ai gagnées / combien de séries j'ai réussies / j'ai gagné combien de séries / combien de séries j'ai faites",
 "promos":"j'ai réussi combien de séries de promotion / combien de promotions j'ai réussies / mes séries de promotion / combien de séries de promotion",
 "upd":"il y a une mise à jour / est-ce qu'il y a une mise à jour / splats est à jour / tu es à jour / il y a une nouvelle version",
}
TERMS={
 "xp":"l'x p / la x p / la puissance x","sure":"pas encore sûr / peu de données / pas sûr","form":"la forme / le score de forme / une bonne forme","ghost":"un fantôme / le fantôme","tilt":"le tilt / tilter / tilt","matchup":"un matchup / les matchups",
 "ko":"un k o","set":"un set / une série de match x","forecast":"un pronostic","meta":"le mot méta","arsenal":"l'arsenal power / la puissance d'arsenal","build":"un build","decisive":"un match décisif / un match sous pression","factor":"un facteur de victoire",
 "bestnine":"le best nine","crown":"une couronne","mark":"un repère","cue":"une consigne","trial":"un essai","mastery":"la maîtrise","top":"le top cinq cents","winrate":"le win rate / un win rate","peak":"un pic / le pic","series":"une série d'anarchie","ideal":"la durée idéale","focus":"le mode concentration","benchmark":"le comparatif",
}
SAY={
 "at.hour":"à {time}","at.in":"dans {n} {n#heure|heures}","at.evening":"ce soir","at.morning":"ce matin","at.afternoon":"cet après-midi","at.night":"cette nuit","at.tomorrow":"demain","at.tomorrow.morning":"demain matin","at.tomorrow.afternoon":"demain après-midi","at.tomorrow.evening":"demain soir","at.tomorrow.night":"la nuit de demain",
 "at.one":"{when}, en {mode}, ce sera {rule} sur {a} et {b}. // {when} : {rule}, sur {a} et {b}, en {mode}.",
 "at.list":"{when}, en {mode}, il y aura {list}. // {when} en {mode} : {list}.","at.item":"{rule} à {time}",
 "at.none":"Je ne connais pas encore les maps {when}. Nintendo les donne un jour à l'avance. // {when}, je ne sais pas encore : les rotations ne sont annoncées qu'un jour avant.",
 "whenmap.now":"{map}, c'est maintenant, en {rule}, en {mode} ! Encore {left}. // Tout de suite ! {map} est en {rule}, en {mode}, pour encore {left}.",
 "whenmap.next":"{map} revient à {time}, en {rule}, en {mode}. C'est dans {left}. // Dans {left}, à {time} : {map} en {rule}, en {mode}.",
 "whenmap.none":"{map} n'est pas dans les rotations annoncées. // Pas de {map} dans les prochaines heures.",
 "fest.now":"Oui, {title} : c'est en ce moment, et ça se termine dans {left}. // On est en plein dedans : {title}. Encore {left}.",
 "fest.next":"Le prochain, c'est {title}, dans {left}. Entre {teams}, tu choisis quoi ?","fest.none":"Aucun festival annoncé pour l'instant. // Nintendo n'a rien annoncé pour les jours qui viennent.",
 "challenge.now":"Oui : {name}. C'est en {rule}, sur {a} et {b}, encore {left}. // En ce moment, il y a {name}, en {rule}. Il reste {left}.",
 "challenge.next":"Le prochain, c'est {name}, {date} à {time}, en {rule}. // {name}, {date} à {time}. Ce sera en {rule}, sur {a} et {b}.","challenge.none":"Pas de match challenge annoncé pour l'instant.",
 "match.prev.win":"Celui d'avant, tu l'as gagné, sur {map} en {rule}. // Avant ça, victoire sur {map}, en {rule}.","match.prev.loss":"Celui d'avant, tu l'as perdu, sur {map} en {rule}. // Avant ça, défaite sur {map}, en {rule}.","match.prev.none":"Celui d'avant n'a pas compté, sur {map}.",
 "match.it.win":"Tu l'as gagné, sur {map} en {rule}.","match.it.loss":"Tu l'as perdu, sur {map} en {rule}.","match.it.none":"Il n'a pas compté, sur {map}.",
 "match.stats":"{k} {k#élimination|éliminations} et {d} {d#mort|morts}, avec {weapon}. // Tu as fait {k} {k#élimination|éliminations} pour {d} {d#mort|morts}, avec {weapon}.",
 "lastplayed":"Ton dernier match {where}, c'était {date} à {time}. // C'était {date}, à {time}. Ça fait {left}.","lastplayed.today":"Il y a {left}, à {time}. // C'était {date} à {time}, donc il y a {left}.",
 "score.win":"{a} à {b}, pour toi. // Tu as gagné {a} à {b}.","score.loss":"{a} à {b}. // Tu as perdu {b} à {a}.","score.ko":"Il n'y a pas eu de score : tu les as mis K.O. en {left} ! // K.O. pour toi, en {left}.","score.koloss":"C'était un K.O. pour eux, au bout de {left}.","score.none":"Nintendo n'a pas donné le score de ce match.",
 "foes":"En face, il y avait {list}. // Ils jouaient {list}.","foes.best":"Le plus dangereux, c'était {name} : {k} {k#élimination|éliminations} pour {d} {d#mort|morts}. // {name} vous a fait le plus mal, avec {k} {k#élimination|éliminations}.",
 "mates":"Avec toi, il y avait {list}. // Ton équipe jouait {list}.",
 "top.me":"C'est toi ! {k} {k#élimination|éliminations} pour {d} {d#mort|morts}. // Toi, tout simplement : {k} {k#élimination|éliminations}.","top.mate":"C'est {name}, de ton équipe : {k} {k#élimination|éliminations} pour {d} {d#mort|morts}.","top.foe":"C'est {name}, en face, avec {weapon} : {k} {k#élimination|éliminations} pour {d} {d#mort|morts}.","top.you":"Toi, tu en as fait {k}.",
 "sessions":"{n} {n#session|sessions} {where}, pour {m} {m#match|matchs}. Elles durent {left} en moyenne. // {where}, tu as fait {n} {n#session|sessions}, {left} en moyenne.",
 "session.best":"C'était {date} : {w} matchs gagnés sur {n}. // Sans hésiter, c'était {date} : {w} sur {n}.","session.worst":"C'était {date} : {w} {w#gagné|gagnés} sur {n}. Ça arrive. // C'était {date}, {w} sur {n}. On oublie.","session.long":"C'était {date} : {n} matchs, en {left}.","session.xpUp":"Et {n} points d'XP gagnés. // Tu avais pris {n} points.","session.xpDown":"Avec {n} points d'XP en moins.",
 "dayrow":"Tu joues depuis {n} {n#jour|jours} d'affilée. // Ça fait {n} {n#jour|jours} de suite.","dayrow.none":"Là, aucune série en cours.","dayrow.top":"Ton record, c'est {n} jours. // Ta plus longue série, c'est {n} jours de suite.","dayrow.record":"C'est ton record !",
 "build.item":"{x} en {name}","build.usual":"Avec {weapon}, tu portes surtout {list}. // Ton build habituel avec {weapon} : {list}.","build.now":"Sur ton dernier match avec {weapon} : {list}. // En ce moment, avec {weapon}, tu portes {list}.","build.best":"Celui qui gagne le plus avec {weapon} : {list}. // Avec {weapon}, ton meilleur build, c'est {list}.","build.wr":"Tu gagnes {p} % de tes matchs avec, sur {n}.","build.none":"Je n'ai pas de match avec cette arme.","build.few":"Il me faut au moins 10 matchs avec un même build pour le juger.",
 "ability":"{x} points de {name}, avec {weapon}. // Tu as {x} en {name} sur ton build.","ability.has":"Oui, tu as {name} sur ton build.","ability.none":"Non, pas de {name} sur ton build avec {weapon}. // Zéro {name} sur ce build.",
 "team.kills":"C'est {name} : {x} éliminations par match.","team.kills.me":"C'est toi ! {x} éliminations par match.","team.deaths":"C'est {name} : {x} morts par match.","team.deaths.me":"C'est toi : {x} morts par match. Voilà une piste.","team.safe":"C'est {name} : {x} morts par match seulement.","team.safe.me":"C'est toi ! {x} morts par match seulement.","team.specials":"C'est {name} : {x} spéciaux par match.","team.specials.me":"C'est toi ! {x} spéciaux par match.","team.paint":"C'est {name} : {x} points d'encre par match.","team.paint.me":"C'est toi ! {x} points d'encre par match.","team.you":"Toi, tu es à {x}.","team.none":"Je n'ai pas assez de matchs privés avec ton équipe pour le dire.",
 "opps":"Vous en avez croisé {n}. La dernière : {name}, {w} {w#set gagné|sets gagnés} sur {k}. // {n} {n#équipe|équipes}. La plus récente, c'est {name} : {w} {w#set|sets} pour vous, sur {k}.","opps.none":"Je n'ai pas encore de set contre une autre équipe.",
 "serieswon":"{w} {w#série gagnée|séries gagnées} {where}, sur {n}. // Tu en as gagné {w} {where}, sur {n}.","serieswon.none":"Je n'ai pas de série terminée {where}.","promos":"{w} {w#réussie|réussies} {where}, sur {n}.","promos.none":"Je n'ai pas vu de série de promotion {where}.",
 "when.wd":"le {v}","when.mo":"en {v}",
 "cls.shooter":"un lanceur","cls.blaster":"un blaster","cls.roller":"un rouleau","cls.brush":"un pinceau","cls.charger":"un fusil","cls.slosher":"un seau","cls.splatling":"un badigeonneur","cls.dualies":"des armes doubles","cls.brella":"un para-encre","cls.stringer":"un transperceur","cls.splatana":"un éclatana",
 "go.noTheme":"Je n'ai que des fonds sombres : noir, noir profond, violet, bleu nuit, vert abysse ou bordeaux. Lequel ?",
 "division":"Tu joues dans la {name}.","first":"En {rule}, le premier, c'est {name} : {n} d'XP, avec {weapon}. // C'est {name}, à {n} en {rule}. Il joue {weapon}.","first.next":"Le numéro {k}, c'est {name}, à {n}, avec {weapon}.",
 "firstweapon":"Le meilleur avec {weapon} en {rule}, c'est {name} : numéro {k} du classement, à {n}. // {name}, numéro {k} en {rule}, à {n} d'XP.","firstweapon.none":"Personne ne joue {weapon} dans le top 500 en {rule}. Il y a une place à prendre !",
 "stars":"{weapon} est au niveau {n}, avec {w} {wn#victoire|victoires}. // Niveau {n} avec {weapon}, et {w} {wn#victoire|victoires}.","stars.left":"Il te reste {n} points d'expérience pour l'étoile suivante.","stars.none":"L'appli Nintendo ne donne rien pour {weapon}.",
 "version":"Je suis en version {v}. // C'est la version {v}.","version.new":"La {v} est sortie. Dis « installe la mise à jour » et je m'en occupe.","version.last":"C'est la dernière.",
 "synced":"J'ai regardé il y a {left}, et j'ai {n} matchs de toi. // Dernière synchro il y a {left}. En tout, j'ai {n} matchs.","synced.none":"Je n'ai pas encore pu récupérer tes matchs.",
 "backup":"Ta dernière sauvegarde a été faite {date}. // La dernière, c'était {date}.","backup.none":"Il n'y a pas encore de sauvegarde. Dis « fais une sauvegarde », et c'est réglé.",
 "news":"Dans la version {v} : {list}.","missedMatches":"Il en manque à {n} {n#moment|moments} ces trois derniers mois, la dernière fois {date}. Ça arrive quand SPLATS reste fermé trop longtemps.","missedMatches.none":"Aucun ces trois derniers mois, j'ai tout.",
 "where":"C'est dans {page}, à « {name} ». Je l'ouvre ? // Regarde dans {page}, à « {name} ». Tu veux que je l'ouvre ?","where.page":"C'est la page {page}. Je te l'ouvre ? // Va sur {page}. Je l'ouvre ?","where.none":"Je ne trouve pas ça dans SPLATS.",
 "def.xp":"L'XP, c'est ta puissance en Match X : plus elle monte, plus tu joues contre des bons. Elle bouge à la fin de chaque set.","def.sure":"« Pas encore sûr », ça veut dire que l'écart peut venir du hasard. Il faut plus de matchs avant d'y croire.",
 "def.form":"La forme compare tes stats à la minute avec ton habitude, avec la même arme et dans le même mode. 50, c'est toi d'habitude ; au-dessus, tu joues mieux.","def.ghost":"Ton fantôme, c'est toi la saison dernière, au même jour. S'il est derrière, tu vas plus vite.","def.tilt":"Le tilt, c'est quand une défaite te fait mal jouer le match d'après. Une pause de cinq minutes suffit souvent.",
 "def.matchup":"Un matchup, c'est ton taux de victoire quand une arme est en face.","def.ko":"Un K.O., c'est gagner avant la fin du temps, en allant au bout de l'objectif.","def.set":"Un set de Match X, c'est cinq matchs au plus : trois gagnés, il est à toi ; trois perdus, il est fini.",
 "def.forecast":"Le pronostic, c'est le nombre de victoires sur dix que je te vois faire, d'après tes matchs. À toi de me faire mentir.","def.meta":"La méta, ce sont les armes que les meilleurs jouent le plus en ce moment.","def.arsenal":"L'Arsenal Power, c'est ta puissance avec chaque arme, d'après l'appli Nintendo.",
 "def.build":"Un build, ce sont les bonus de tes trois vêtements : dix points pour un grand, trois pour un petit.","def.decisive":"Un match décisif, c'est quand le set se joue dessus : une victoire de plus, ou une défaite de trop.","def.factor":"Un facteur de victoire, c'est une stat qui change quand tu gagnes : moins de morts, plus d'encrage...",
 "def.bestnine":"Le Best Nine, c'est la somme de tes neuf meilleures puissances d'arme.","def.crown":"La couronne, c'est pour ceux qui ont fini dans le top 500 la saison d'avant.","def.mark":"Un repère, c'est une date que tu poses, quand tu changes de sensibilité par exemple. SPLATS compare avant et après.","def.cue":"La consigne, c'est la chose à laquelle penser pendant ta prochaine session.",
 "def.trial":"Un essai, c'est tester quelque chose pendant quelques matchs : SPLATS les marque tout seul, puis compare.","def.mastery":"La maîtrise, ce sont les étoiles de tes armes, de zéro à dix.","def.top":"Le top 500, ce sont les cinq cents meilleurs joueurs de ta division, dans chaque mode.","def.winrate":"Le taux de victoire, c'est la part de tes matchs que tu gagnes. À plus de cinquante, tu montes.",
 "def.peak":"Le pic, c'est la plus haute puissance que tu as atteinte.","def.series":"Une série d'anarchie s'arrête à cinq victoires ou à trois défaites.","def.ideal":"La durée idéale, c'est le nombre de matchs après lequel tu commences à moins gagner.","def.focus":"Le mode concentration cache ton taux de victoire et ta puissance pendant que tu joues. Les alertes restent.","def.benchmark":"Le comparatif te met à côté des autres joueurs de ton arme que tu croises.",
}
WORDS={
 "t.at":"(à|vers|pour|vers les) {n} heure(s)","t.in":"dans {n} heure(s)","t.tomorrow":"demain","t.tonight":"ce soir","t.morning":"ce matin","t.now":"maintenant / en ce moment / là maintenant",
 "rot":"(les|la|des) (rotation|rotations) / rotation(s) / les maps / il y a quoi / il y aura quoi / qu'est-ce qu'il y a / on a quoi / on joue quoi / ça sera quoi / ce sera quoi / les modes",
}
if __name__=="__main__":
    d=json.load(open(P,encoding="utf-8"));d["ask"].update(ASK);d["say"].update(SAY);d["terms"]=TERMS;d["words"].update(WORDS)
    S=[["^(mois)$","moisk"],["^(parts?)$","partk"]]
    for x in S:
        if x not in d["same"]: d["same"].insert(0,x)
    if " avec" not in " "+d["small"]: d["small"]+=" avec"
    d["words"]["w.ever"]=d["words"]["w.ever"].replace(" / depuis le début du jeu","")
    W=d["words"]
    def plus(k,v):
        have=W[k].split(" / ");W[k]=" / ".join(have+[x for x in v.split(" / ") if x not in have])
    W["x.long"]="plus long(s) / plus longue(s)";W["x.short"]="plus court(s) / plus courte(s) / plus rapide(s)";W["v.compare"]="compare / comparer / la différence entre / différence entre"
    W["go.page"]="la page / la page (des|du|de la|de|de l') / l'onglet / l'onglet (des|du|de la|de)"
    W["go.filter"]=W["go.filter"].replace(" / uniquement / que"," / uniquement")
    plus("r.beats","me pose(nt) problème(s) / me fait mal / me font mal / m'éclate(nt)");plus("m.xp","point(s) (gagné|gagnés|pris|perdu|perdus) / point(s) / pris combien");plus("o.best","bien / très bien / fort")
    d["notnames"]="marche / marché"
    d["leads"]="";d["leads"]=""
    W["last"]="dernier / dernière / derniers / dernières"
    d["words"]["go.where"]=d["words"]["go.where"].replace("|)/ comment","|) / comment")
    d["leads"]="tu peux me lire / tu peux me montrer / tu peux me dire / tu me dis / est-ce que tu peux me dire / raconte-moi / résume-moi / résume / fais-moi un résumé de / je voudrais savoir / je me demande / tu sais / tu peux me donner / rappelle-moi / c'est quoi / c'était quoi / est-ce que / dis-moi / tu peux me dire / je veux savoir / donne-moi / montre-moi / lis-moi / quel est / quelle est / quels sont / quelles sont / c'est / parle-moi de / explique-moi / et / alors / quid de"
    d["classes"]={"shooter":"lanceur(s) / tireur(s) / shooter(s)","blaster":"éclablasteur(s) / blaster(s)","roller":"rouleaux / les rouleaux","brush":"pinceau(x) / épinceau(x)","charger":"fusil(s) / chargeur(s) / sniper(s)","slosher":"seau(x)","splatling":"badigeonneur(s) / gatling(s)","dualies":"double(s) / arme(s) double(s) / dualies / les doubles","brella":"parapluie(s) / para encre(s)","stringer":"arc(s) / transperceur(s)","splatana":"éclatana(s) / katana(s) / sabre(s)"}
    more={"continue":"faut que j'arrête / il faut que j'arrête / je devrais arrêter / est-ce que je devrais m'arrêter / est-ce que je devrais continuer / je dois continuer","ghost":"je suis en avance / je suis en avance sur la saison dernière / je suis en retard / je suis en retard sur la saison dernière / je suis mieux que la saison dernière","teamkills":"qui est le meilleur de l'équipe / qui est le meilleur de mon équipe / qui est le plus fort de l'équipe","sessions":"combien de temps durent mes sessions / mes sessions durent combien de temps","ach":"quel succès est le plus proche / le succès le plus proche","weapon":"quelle arme jouer sur ces maps / quelle arme je joue ici / quelle arme prendre / quelle arme pour ces maps","stars":"combien de victoires il me manque pour le badge (du|de la|des) {weapon} / combien il me manque pour le prochain badge (du|de la|des) {weapon} / le badge (du|de la|des) {weapon}","rank":"combien il me manque pour monter de rang / combien de points il me manque pour passer / combien il me manque pour passer / combien de points pour passer au rang d'après","tip":"qu'est-ce que je dois travailler / sur quoi je dois travailler / comment progresser / comment je peux progresser / qu'est-ce que je dois améliorer / qu'est-ce que je peux améliorer / comment m'améliorer","last":"c'était quoi mon dernier match / mon dernier match / le dernier match","xp":"mon x p en {rule} / c'est quoi mon x p en {rule} / j'ai combien d'x p en {rule}"}
    for k,v in more.items():
        have=d["ask"][k].split(" / ");d["ask"][k]=" / ".join(have+[x for x in v.split(" / ") if x not in have])
    d["words"]["w.session"]=d["words"]["w.session"].replace(" / là","")
    json.dump(d,open(P,"w",encoding="utf-8"),ensure_ascii=False,indent=1);open(P,"a").write("\n");print(len(d["ask"]),len(d["say"]))
