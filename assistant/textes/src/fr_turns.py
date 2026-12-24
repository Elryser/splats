# -*- coding: utf-8 -*-
# Des tournures : elles n'apprennent à Vosk que quel mot suit quel mot. {count}{rate}{where}{when}{map}{weapon}{rule}{mode}{page}{n}{label}{set}
T = """
et {where}
et {when}
et mes {count}
et mes {count} {where}
et mon {rate}
et mon {rate} {where}
et (avec|contre) (un|une|le|la|les) {weapon}
et (un|une|le|la|les) {weapon}
combien de {count} (j'ai|je|on a|on) (fait|fais|mis|mets|eu|lancé|joué|gagné|pris) (en moyenne|par match|au total|en tout|au maximum) {where} {when}
combien de {count} {where}
combien de {count} {when}
combien de {count} (en moyenne|par match|par minute|en tout|au total|au maximum|par partie|d'affilée|de suite) {where}
combien de {count} au dernier match
combien de {count} (sur|dans) mes {n} derniers matchs
combien de {count} j'ai en tout
combien d'éliminations (en moyenne|par match|par minute|au maximum|au dernier match) {where}
combien d'assist (je fais|j'ai fait) (en moyenne|par match)
combien d'x p (j'ai gagné|j'ai perdu|j'ai|il me manque) {when}
combien d'heures j'ai joué {when}
combien d'encre j'ai mis {when}
combien d'armes j'ai (maîtrisées|jouées|mesurées)
combien d'étoiles j'ai (sur|avec) (le|la|les) {weapon}
combien de temps j'ai joué {when}
combien de temps (dure|a duré) (un|le dernier) match (en moyenne)
j'ai joué combien (de temps|d'heures|de matchs) {when}
combien de fois (je meurs|j'ai gagné|j'ai perdu|j'ai joué|je gagne|je perds) (par match|par k o) {where} {when}
combien de fois j'ai joué (contre|avec|sur) (le|la|les) {weapon}
combien (je gagne|j'ai gagné|je perds|j'ai perdu) d'x p {when}
combien j'ai encré (en tout|au total|en moyenne) {when}
combien (je|j'ai) (gagne|gagné|perds|perdu) {where} {when}
combien il me manque pour (passer|monter|le badge|atteindre mon objectif|le top cinq cents)
combien de {things} (il me manque|il me reste|il me faut|j'ai|j'ai débloqués|j'ai gagnés|on a faits|tu as) {when}
combien vaut un set (gagné|perdu)
(c'est quoi|quel est|donne-moi|dis-moi) mon {rate} {where} {when}
mon {rate} {where} {when}
mon {rate} (avec|contre) (le|la|les) {weapon}
mon {rate} quand j'ai un {weapon} dans mon équipe
mon {rate} (sur|dans) mes {n} derniers matchs
mon {rate} dans les matchs décisifs
mon {rate} le week end
mes {n} derniers matchs
mes stats {where} {when}
mon record de {count} {where}
mon record d'éliminations {where}
mon plus gros match en encrage
ma moyenne de {count} {where}
mon meilleur (match|mode|jour|build|set|score) {where}
ma meilleure (map|arme|heure|session|saison|place|puissance) {where} {when}
mes meilleures (maps|armes|heures) {where} {when}
ma pire (map|arme|heure|session) {where} {when}
mon pire (mode|jour|match) {when}
sur quelle map (je gagne|je perds|je meurs|je joue|on gagne|on perd) (le plus|le moins|le mieux) {where} {when}
sur quelle map je fais (le plus|le moins) de {count}
avec quelle arme (je gagne|je perds|je meurs|je joue) (le plus|le moins|le mieux) {where} {when}
avec quelle arme je fais (le plus|le moins) de {count}
contre quelle arme (je gagne|je perds|je meurs) (le plus|le moins|le mieux) {where}
dans quel mode (je gagne|je perds|je joue|je suis) (le plus|le moins|le mieux) (mauvais|fort|bon) {when}
dans quel mode je fais (le plus|le moins) de {count}
à quelle heure (je joue|je gagne|je perds|je devrais) (le mieux|le plus|le moins|jouer|éviter de jouer)
quel jour (de la semaine) (je gagne|je joue|je perds) (le plus|le mieux|le moins)
quelle map (j'ai le plus joué|je joue le plus|je devrais éviter|il faut éviter|on doit demander|je dois éviter|je dois travailler) {where} avec l'équipe
quelle arme (j'ai le plus jouée|je joue le plus|je croise le plus|me pose le plus de problèmes|est la mieux dans mon équipe|me bat le plus)
quelles armes (il y avait en face|montent dans le top cinq cents|je joue le plus|je croise le plus)
quel (joueur|coéquipier|ami|adversaire) je croise le plus souvent
avec quel (joueur|coéquipier|ami|pote) je gagne (le plus|le mieux|le moins)
contre quel (joueur|adversaire) (je perds|je gagne) le plus
avec qui (je joue|je gagne|je perds|j'ai joué) le plus
contre qui (je joue|je gagne|je perds|j'ai joué) (le plus|au dernier match)
qui (fait|a fait|meurt|encre) le plus (de {count}) (dans l'équipe|dans mon équipe|au dernier match)
qui est (premier|deuxième|le premier) (du|au) top cinq cents en {rule}
c'est qui le meilleur joueur (au|avec le|avec la) {weapon}
est-ce que je (gagne|joue|perds|meurs) (mieux|plus|moins|moins bien|trop) (le soir|le matin|après une pause|quand je suis fatigué|depuis la mise à jour|depuis le dernier patch|que mon équipe|contre les joueurs couronnés|avec un chargeur dans l'équipe) {when}
est-ce que je suis (bon|meilleur|mauvais|plus fort) (sous pression|à l'échauffement|depuis le dernier patch|{where})
est-ce que les pauses m'aident
est-ce que je joue mieux depuis que j'ai changé (ma sensi|de manette|d'arme|de build)
quand est-ce que j'ai joué (le|la|les) {weapon} pour la dernière fois
quand est-ce que j'ai joué {where} pour la dernière fois
quand est-ce que (il y a|qu'il y a|je peux jouer) {map} en {rule}
quand est-ce que je peux jouer {rule} sur {map}
c'était quand (mon dernier match|ma dernière session|ma dernière sauvegarde|ma dernière victoire) {where}
c'est quand (le prochain festival|la prochaine {rule}|la fin de la saison)
c'est quoi (les|la) (maps|rotation) (en {mode}|à {hour} heures|de demain|de demain matin|de ce soir|ce soir|demain)
il y a quoi (ce soir|demain|à {hour} heures|en {mode}|après)
il y a (un défi|un festival|une mise à jour) en ce moment
(c'est quoi|quel est|quels sont|quelles sont|donne-moi|dis-moi|et) {label}
{label} {where}
{label} (du dernier match|de la semaine|de la saison|avec le {weapon}|en {rule})
(c'est quoi|quel est|quelle est) l'arme (que je joue le plus|la plus jouée du top cinq cents|qui me bat)
qu'est-ce qui me (fait gagner|fait perdre|tue le plus|réussit)
qu'est-ce que je dois (retenir|travailler|revoir|faire)
qu'est-ce qu'il y a (sur cette page|ici|en face)
comment je perds (le plus souvent) {where}
comment (on|je fais pour|je peux) {todo}
où (je peux|est-ce que je peux|est-ce que je|je) (voir|trouver|régler|changer|trouve|change|règle) {label}
où est-ce que je change (le thème|la langue|la voix|mes notifications)
je suis (à combien du top cinq cents|quel niveau|quel rang|combientième|à quel rang) en {rule}
j'ai (gagné|perdu) combien d'x p {when}
j'ai (gagné|perdu|réussi|raté|fait|eu|joué) combien de {things} {when}
je fais combien de {count} (par match|en moyenne|par minute) {where}
je (gagne|perds) (contre|avec) (le|la|les) {weapon}
je (gagne|perds) combien après {n} défaites de suite
{open} (la page|les|la|le|l'|mes|mon|ma) {page}
{open} {page}
{open} mes (matchs|défaites|victoires|stats|builds) {where}
{open} mes (matchs|défaites|victoires|stats|builds) avec (le|la|les) {weapon}
{open} (ma dernière défaite|ma dernière victoire|le match d'avant|l'avant dernier match|mon dernier match|le dernier match|ma dernière session)
{open} (le top cinq cents|le classement|la courbe|le calendrier|le bilan) {where} {when}
{open} les réglages (discord|de la voix|du thème|du son|du micro|du téléphone|des rotations)
{open} (les numéros|toutes les saisons|seulement les matchs x|tout|la suite)
(filtre|filtrer|mets|passe) (sur|en|avec) (les|la|le) {rule}
(filtre|filtrer|mets|passe) {where}
(filtre|filtrer) (sur|avec) (le|la|les) {weapon}
mets (la saison dernière|cette saison|toutes les saisons|tous les modes|toutes les armes)
(enlève|retire|efface|vire) (les filtres|le filtre|tout|l'arme|ce filtre)
(clique|appuie|va|appuyer|cliquer) sur {label}
(clique sur|appuie sur|prends|ouvre) (le numéro|le) {number}
(le numéro|numéro) {number}
(recherche|cherche|trouve) {map}
(recherche|cherche|trouve) {weapon}
(mets|passe|remets|change) (le thème|en thème|au thème) {theme}
(active|désactive|allume|éteins|coupe|remets|mets|enlève|arrête) (le|la|les|l') {setting}
mets (l'appli|spla|le logiciel|tout) en {lang}
mets (mon|un) objectif à {thousand} en {rule}
mon objectif c'est {thousand} en {rule}
(ajoute|pose) un repère
(fais|lance) (une sauvegarde|la mise à jour|une synchro|une copie)
installe la mise à jour
(envoie|poste) le récap sur discord
copie le code (du replay|replay)
(passe à|rends) l'antenne
"""
CMD = """retour / reviens / reviens en arrière / retourne en arrière / en arrière / reviens à la page d'avant / page d'avant / avance / page suivante / la page suivante / suivant / suivante / page précédente / la page précédente / précédent / précédente
descends / descends encore / descend un peu / plus bas / en bas / va en bas / tout en bas / va tout en bas / monte / remonte / remonte encore / plus haut / en haut / va en haut / tout en haut / remonte en haut / remonte tout en haut / continue de descendre
ferme / ferme ça / ferme la fenêtre / ferme cette fenêtre / quitte / annule / ferme le menu / ouvre le menu / affiche les numéros / montre les numéros / cache les numéros / enlève les numéros
actualise / actualise la page / recharge la page / rafraîchis la page / synchronise / lance la synchro / synchronise mes matchs / récupère mes matchs / récupère mes derniers matchs / mets à jour mes matchs
lis-moi la page / lis la page / lis cette page / lis-moi cette page / lis-moi ça / lis ça / explique-moi cette page / qu'est-ce qu'il y a sur cette page / il y a quoi sur cette page / résume la page / résume-moi la page
agrandis le texte / agrandis / zoome / dézoome / réduis le texte / plus grand / plus petit / plein écran / change de voix / une autre voix / cache la fenêtre / montre-toi / ouvre-toi / ouvre spla"""
C = {
 "count": "kills / kill / éliminations / assist / morts / spéciaux / spéciales / victoires / défaites / matchs / parties / games / k o / médailles / points / points d'encrage / matchs x / matchs classés / matchs en anarchie",
 "rate": "win rate / taux de victoire / pourcentage de victoires / ratio / ratio kills morts / x p / score / niveau / bilan / encrage / record",
 "things": "sets / succès / badges / médailles / coupes / points / séries / séries de promotion / sessions / défis / matchs à revoir / scrim / scream / trophées / étoiles / victoires / sauvegardes / jours / places",
 "when": " / aujourd'hui / ce soir / hier / cette semaine / la semaine dernière / ce mois-ci / ce mois ci / le mois dernier / cette saison / la saison dernière / cette session / cette année / depuis le début / en ce moment / depuis le début de la session",
 "hour": "neuf / dix / onze / douze / treize / quatorze / quinze / seize / dix-sept / dix-huit / dix-neuf / vingt / vingt et une / vingt-deux / vingt-trois / minuit / une / deux / trois / quatre / cinq / six / sept / huit",
 "n": "deux / trois / quatre / cinq / six / sept / huit / dix / quinze / vingt / trente / quarante / cinquante / cent",
 "number": "un / deux / trois / quatre / cinq / six / sept / huit / neuf / dix / onze / douze / treize / quatorze / quinze / seize / dix-sept / dix-huit / dix-neuf / vingt / vingt et un / vingt-deux / vingt-trois / vingt-quatre / vingt-cinq / trente / trente et un / quarante / cinquante / soixante / premier / première / deuxième / troisième / quatrième / dernier / dernière",
 "thousand": "mille cinq cents / mille huit cents / deux mille / deux mille cent / deux mille deux cents / deux mille trois cents / deux mille quatre cents / deux mille cinq cents / deux mille six cents / deux mille sept cents / deux mille huit cents / trois mille / deux mille deux cent cinquante / deux mille sept cent cinquante",
 "open": "ouvre / ouvre-moi / montre / montre-moi / affiche / affiche-moi / va dans / va sur / va à / retourne à / retourne sur / fais voir / je veux voir / passe à / voir / mets",
 "theme": "noir / violet / clair / vert / bleu / rouge / rose / orange / sombre / blanc / jaune",
 "lang": "français / anglais / allemand / espagnol / italien / japonais / coréen / russe / chinois / néerlandais",
 "setting": "mode concentration / notifications / son des succès / son du stop / statut discord / voix / alertes / alertes de rotation / écran de pause / thèmes d'événement / micro / lancement avec windows / bilan du dimanche / son / raccourci",
 "todo": "exporte mes matchs / changer la langue / changer le thème / faire une sauvegarde / lier discord / ajouter un repère / créer une équipe / filtrer / installer la voix",
}
