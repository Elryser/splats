# -*- coding: utf-8 -*-
import json
P="/home/claude/splats/voice/lang/fr.json"
S={
 "go.noNext":"Il n'y a pas d'autre page. // C'est la seule page.",
 "ai.wait":"Laisse-moi réfléchir. // Attends, je regarde. // Deux secondes, je réfléchis. // Bonne question, je regarde.",
 "go.pageNoFilter":"C'est ouvert. Par contre, cette page ne se filtre pas par règle. // Voilà. Cette page n'a pas de filtre par règle.",
 "at.itemNow":"{rule} en ce moment",
 "go.cant":"Ça, je ne peux pas le faire d'ici. // Pas possible sur cette page.","go.losses":"{n} {n#défaite|défaites} {where}.","go.wins":"{n} {n#victoire|victoires} {where}.","go.matches":"{n} {n#match|matchs} {where}.",
 "go.newMatches":"J'ai {n} {n#nouveau match|nouveaux matchs}. // {n} {n#nouveau match récupéré|nouveaux matchs récupérés}.","go.synced":"C'est à jour, rien de nouveau. // Rien de neuf depuis tout à l'heure.",
 "go.noVoice":"Il n'y a pas d'autre voix sur ce PC pour ta langue.","go.saved":"C'est sauvegardé. // Voilà, tout est à l'abri.","go.updateAsk":"La version {v} est prête. Je l'installe ? SPLATS redémarre tout seul. // Il y a la {v}. Tu veux que je l'installe maintenant ?",
 "missed":"Là, je n'ai pas compris. Tu peux le dire autrement ? // Désolé, je n'ai pas saisi. Essaie avec d'autres mots. // Celle-là m'a échappé. Tu peux répéter ? // Je n'ai pas compris, redis-le-moi.",
 "name.wr":"ton taux de victoire","name.win":"tes victoires","name.loss":"tes défaites","name.game":"ton nombre de matchs","name.kill":"tes éliminations","name.assist":"tes assistances","name.ka":"tes éliminations et assistances","name.death":"tes morts","name.kd":"ton ratio","name.special":"tes spéciaux","name.paint":"ton encrage","name.ko":"tes K.O.","name.koloss":"les K.O. contre toi","name.time":"ton temps de jeu","name.duration":"la durée des matchs","name.xp":"ton XP","name.medal":"tes médailles","name.winrun":"tes victoires de suite","name.lossrun":"tes défaites de suite",
 "help":"Demande-moi n'importe quoi sur tes matchs, une page de SPLATS ou les maps du moment. Je peux aussi ouvrir une page, filtrer, chercher, ou te coacher. Essaie « coache-moi ». // Tes stats, tes maps, tes armes, tes sessions, ton XP : pose ta question comme tu la penses. Et dis « ouvre les builds » ou « filtre en Zones », je le fais.",
}
O={1:"le premier / la première / premier / première / le un / numéro un / celui du haut",2:"le deuxième / la deuxième / le second / deuxième / le deux / numéro deux",3:"le troisième / la troisième / troisième / le trois / numéro trois",4:"le quatrième / quatrième / le quatre / numéro quatre",5:"le cinquième / cinquième / le cinq / numéro cinq",6:"le sixième / le six / numéro six",7:"le septième / le sept / numéro sept",8:"le huitième / le huit / numéro huit",9:"le neuvième / le neuf / numéro neuf"}
TYPED=[[r"(?<![\p{L}])win ?rate(?![\p{L}])","win rate"],[r"(?<![\p{L}])wr(?![\p{L}])","win rate"],[r"(?<![\p{L}])k\.?o\.?(?![\p{L}])","k o"],[r"(?<![\p{L}])xp(?![\p{L}])","x p"],[r"(?<![\p{L}])assists?(?![\p{L}])","assist"],[r"(?<![\p{L}])scrims?(?![\p{L}])","scream"],[r"(?<![\p{L}])week-?end(?![\p{L}])","week end"],[r"(?<![\p{L}])top ?500(?![\p{L}\d])","top cinq cents"],[r"(?<![\p{L}])obs(?![\p{L}])","o b s"],[r"(?<![\p{L}])k\/?d(?![\p{L}])","k d"],[r"%"," pour cent "],[r"(?<=\d) ?h(?![\p{L}])"," heures"],[r"(?<![\p{L}])cb de(?![\p{L}])","combien de"],[r"(?<![\p{L}])(cb|cbn|cmb)(?![\p{L}])","combien"],[r"(?<![\p{L}])pk(?![\p{L}])","pourquoi"],[r"(?<![\p{L}])pcq(?![\p{L}])","parce que"],[r"(?<![\p{L}])(cé|ces) quoi(?![\p{L}])","c'est quoi"],[r"(?<![\p{L}])stp|svp(?![\p{L}])"," "],[r"bazookarpe","bazooka carpe"]]
EX={
 "stats":"Combien de morts je fais en moyenne en Tour ? / C'est quoi mon taux de victoire avec {weapon} ? / Mon record d'éliminations en Zones ? / Et la semaine dernière ?",
 "maps":"Sur quelle map je gagne le plus ? / Je vaux quoi sur {map} ? / Il y a quoi ce soir ? / Quand est-ce que je peux jouer {map} ?",
 "sessions":"Fais le point / À quelle heure je joue le mieux ? / Est-ce que les pauses m'aident ? / C'était quoi ma meilleure session ?",
 "xp":"C'est quoi mon XP en Zones ? / Combien vaut un set gagné ? / Je suis à combien du top 500 ? / Mets un objectif à 2500 en Tour",
 "team":"Qui fait le plus de kills dans l'équipe ? / Quelle map on doit demander ? / Contre quelle arme je perds le plus ?",
 "coach":"Coache-moi / Comment on joue en Tour ? / Comment battre un fusil ? / Tes conseils, ça marche ?",
 "drive":"Ouvre les builds / Filtre en Palourdes / Descends / Clique sur Performance / Lis-moi la page / Affiche les numéros",
 "search":"Cherche {map} / Ouvre le premier / Où est-ce que je change le thème ? / Mets le thème violet",
 "talk":"Pause de cinq minutes / Répète / Parle plus fort / Tais-toi / Coupe le micro",
}
if __name__=="__main__":
    d=json.load(open(P,encoding="utf-8"))
    d["say"].update(S);d["ordinals"]={str(k):v for k,v in O.items()};d["typed"]=TYPED;d["examples"]=EX;d["links"]="et / et du coup / et sinon / et donc";d["offer"]={"yes":"Oui","no":"Non","more":"Plus de détails","why":"Pourquoi ?","tip":"Un conseil ?","how":"Comment je fais ?"}
    W=d["words"]
    for x in ("battre","contrer","je bats"):
        if x not in W["r.against"].split(" / "): W["r.against"]+=" / "+x
    json.dump(d,open(P,"w",encoding="utf-8"),ensure_ascii=False,indent=1);open(P,"a").write("\n")
