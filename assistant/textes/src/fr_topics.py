# -*- coding: utf-8 -*-
# les titres (et les noms de lignes) des pages, dits autrement
import json
P="/home/claude/splats/voice/lang/fr.json"
T={
 # Sessions, fatigue
 "Pronostic":"tes pronostics / le pronostic de ma session","Tes sessions":"mes dernières sessions / la liste de mes sessions",
 "Fatigue et tilt":"ma fatigue / la fatigue / le tilt / est-ce que je fatigue",
 "Selon l'heure":"mes heures / selon l'heure / à quelle heure je gagne","Au fil de la session":"est-ce que je joue moins bien quand je suis fatigué / au bout de combien de matchs je fatigue / au fil de la session / quand la session dure",
 "Selon les défaites juste avant":"après des défaites / quand j'enchaîne les défaites / après une série de défaites","Selon le jour":"selon le jour / les jours de la semaine",
 "Après une défaite":"est-ce que les pauses m'aident / est-ce que les pauses servent / est-ce que je joue mieux après une pause / l'effet d'une pause / faire une pause ça m'aide / relancer direct ou faire une pause","Selon les jours sans jouer":"après plusieurs jours sans jouer / quand je reviens après une pause de plusieurs jours / selon les jours sans jouer",
 "Objectifs de session":"mes objectifs de session / mon objectif de morts / mes objectifs de stats","Essai":"mon essai / où en est mon essai / mon test en cours",
 "Durée de session idéale":"combien de matchs je devrais jouer par session / la durée idéale d'une session / ma durée idéale / la meilleure durée / combien de temps je devrais jouer / quand est-ce que je devrais m'arrêter",
 "Échauffement":"est-ce que je suis bon à l'échauffement / mon échauffement / combien de matchs pour être chaud / est-ce que je démarre à froid / mes premiers matchs de session","Tes meilleures heures":"mes meilleures heures / quand est-ce que je joue le mieux",
 "Le fil de la session":"le fil de ma session","Ce qui a compté":"ce qui a compté dans ma session / qu'est-ce qui a compté",
 # Match X
 "Chaque point est un set":"ma courbe d'x p / mes sets","Ce que vaut un set X":"combien vaut un set / combien vaut un set gagné / combien vaut un set perdu / combien je gagne par set / combien rapporte un set / combien coûte un set perdu","Ton fantôme":"mon fantôme",
 "Tes derniers sets":"mes derniers sets / la liste de mes sets","Match X : solo ou duo":"solo ou duo / est-ce que je suis meilleur en duo","Duo":"en duo / mon duo","Solo":"en solo / tout seul",
 "XP par règle":"mes x p / toutes mes x p / mon x p dans chaque mode / le tableau de mes x p","Le 500e, saison après saison":"le cinq centième des saisons passées / le seuil du top cinq cents les autres saisons",
 "Méta de la semaine · top 500":"la méta / c'est quoi la méta / la méta en ce moment / l'arme la plus jouée du top cinq cents / les armes du top cinq cents / quelle arme est méta / les armes les plus jouées au top","Meilleur joueur par arme":"les meilleurs joueurs par arme",
 "Place théorique":"quelle place je ferais au classement / ma place théorique / je serais combientième","Classement actuel":"mon classement / ma place / je suis combientième / quelle est ma place","Meilleur classement":"mon meilleur classement / ma meilleure place",
 "Division":"ma division / dans quelle division je suis",
 "Saisons passées":"mes saisons passées / mes anciennes saisons / l'x p de la saison dernière",
 # Maps
 "À travailler":"les maps à travailler / les maps que je dois travailler","Tes terrains":"mes terrains / mes bonnes maps","Pas encore assez jouées":"les maps que je joue pas assez / les maps que je n'ai pas assez jouées",
 # Analyse
 "Ce qui compte en ce moment":"ce que je dois retenir / qu'est-ce que je dois retenir / ce qui compte / l'important","Tendance":"ma tendance / la tendance / mes vingt derniers matchs par rapport à la saison",
 "Tes repères":"mes repères / avant et après mon repère / est-ce que je joue mieux depuis que j'ai changé / depuis que j'ai changé ma sensi","Ta part dans l'équipe":"ma part dans l'équipe / est-ce que je meurs plus que mon équipe / est-ce que je tue plus que mon équipe / est-ce que je porte mon équipe / mon apport dans l'équipe / ma part de kills",
 "À la minute":"mes stats à la minute / par minute","Facteurs de victoire":"qu'est-ce qui me fait gagner / ce qui me fait gagner / mes facteurs de victoire / pourquoi je gagne / comment je gagne",
 "Matchs décisifs":"mon win rate dans les matchs décisifs / est-ce que je suis bon sous pression / sous pression / les matchs décisifs / mon taux dans les matchs décisifs / en dernière vie / est-ce que je tiens la pression / quand c'est décisif",
 "Comment tu perds":"comment je perds / comment je perds le plus souvent / mes défaites / de quelle façon je perds","Quand tu prends le KO":"à quel moment je prends des k o / quand est-ce que je prends des k o / quand je me fais mettre k o",
 "Médailles d'objectif":"mes médailles / les médailles d'objectif / combien de médailles","Par patch":"depuis la mise à jour / depuis le dernier patch / est-ce que je joue mieux depuis la mise à jour / est-ce que je suis meilleur depuis le dernier patch / avant et après le patch",
 "Contre chaque arme":"contre chaque arme / mes matchups / la carte des armes","Composition":"ma compo / la composition des équipes / est-ce que je gagne plus avec un chargeur / avec des longues portées","Armes en hausse dans le Top 500":"quelles armes montent / les armes qui montent dans le top cinq cents / les armes en hausse",
 "Couronnes du Top 500":"est-ce que je gagne contre les joueurs couronnés / combien de joueurs du top cinq cents j'ai croisés / les couronnes / combien de joueurs du top cinq cents j'ai croisés / contre les joueurs couronnés / est-ce que je gagne contre les joueurs du top / contre les tops joueurs","Adversaires récurrents":"les adversaires que je recroise / mes adversaires récurrents","Tes coéquipiers (Ouvert et Ligue)":"mes coéquipiers",
 "Ta progression avec chaque build":"ma progression avec mes builds","L'effet de chaque bonus, chez toi":"quel bonus je dois porter / quels bonus je devrais mettre / qu'est-ce que je dois porter comme bonus / quel stuff je dois mettre / quel bonus me réussit / l'effet des bonus / quels bonus marchent pour moi / l'effet de mon stuff","Tes étiquettes":"mes étiquettes / mes tags","Les autres {weapon} de tes lobbys":"quel build jouent les autres / les builds des autres joueurs / comment les autres jouent mon arme / le build des autres","A contre B":"la comparaison des builds",
 "Revoir tes morts":"revoir mes morts / la revue de mes morts","Ce qui te tue":"pourquoi je meurs autant / qu'est-ce qui me tue / qu'est-ce qui me tue le plus / pourquoi je meurs / comment je meurs / de quoi je meurs","À revoir":"les matchs à revoir / combien de matchs il me reste à revoir","Ta consigne pour la prochaine session":"ma consigne de session",
 # Équipe
 "Vos derniers sets":"nos derniers sets / nos derniers scream / les derniers sets de l'équipe / le dernier scream / combien de scream on a fait","Votre pool de maps":"notre pool de maps / les maps de l'équipe / notre meilleure map","À jouer, à éviter":"quelle map on doit demander / quelle map il faut éviter / les maps à demander / les maps à éviter / qu'est-ce qu'on doit jouer avec l'équipe","Ta feuille pour le match":"la feuille de set / la feuille du match",
 # Match
 "Face à face":"qui a fait le plus de kills / les stats du match / le face à face","Les builds des joueurs":"les builds du match / les builds des autres","Médailles":"mes médailles du match / j'ai eu quelles médailles","Code du replay":"le code du replay","Pourquoi ce match":"pourquoi j'ai gagné ce match / pourquoi j'ai perdu ce match","Adversaires":"contre qui j'ai joué / l'équipe d'en face / quelles armes il y avait en face","Ton équipe":"mon équipe du dernier match / avec qui j'étais",
 # Profil
 "Niveau":"mon niveau / je suis quel niveau","Rang actuel":"mon rang actuel","Rang max":"mon rang maximum / mon meilleur rang","Total de victoires":"combien de victoires depuis le début du jeu / mon total de victoires / toutes mes victoires","Points d'encrage":"combien de points d'encrage au total / mon encrage total depuis le début du jeu","Joue depuis":"depuis quand je joue / depuis quand je joue à splatoon / ça fait combien de temps que je joue à splatoon / depuis quand j'ai le jeu","Badges":"combien de badges j'ai / mon nombre de badges",
 "Best Nine":"mes neuf meilleures armes / le best nine","Trophées":"mes trophées / combien de coupes j'ai gagnées / mes coupes","XP max par mode":"mes x p max / mes meilleures x p","Arsenal Power max":"mon arsenal power / ma puissance d'arsenal",
 "Les derniers débloqués":"mes derniers succès / mon dernier succès","Succès":"combien de succès j'ai / combien de succès j'ai débloqués / mes points de succès","Badges de saison":"mes badges de saison","Tes semaines de la saison":"mes semaines complètes",
 "Les plus proches":"les badges les plus proches / quel badge je peux avoir bientôt / mon prochain badge","Par famille":"les badges par famille / il me manque quels badges",
 # Bilans
 "Records battus":"les records que j'ai battus / mes nouveaux records","Puissances":"mes puissances","Sessions difficiles":"mes sessions difficiles",
 # Anarchie
 "Rang et points":"mes points d'anarchie / combien de points pour monter","Points de la saison":"mes points de la saison","Objectif de rang":"mon objectif de rang","Points par règle (saison)":"combien de points me rapporte une série / combien rapporte une série / les points par mode en anarchie","Points par arme (saison)":"les points par arme en anarchie","Séries de promotion":"mes séries de promotion / combien de promotions j'ai réussies","Historique des séries":"mes anciennes séries / combien de séries j'ai gagnées","Série en cours":"ma série en cours / où en est ma série",
 "Puissance d'arme Série max":"ma puissance d'arme / ma puissance de série",
 # Réglages, appli
 "Matchs manqués":"combien de matchs j'ai ratés / les matchs manqués",
}
if __name__=="__main__":
    d=json.load(open(P,encoding="utf-8"));d["topics"]=T;json.dump(d,open(P,"w",encoding="utf-8"),ensure_ascii=False,indent=1);open(P,"a").write("\n")
    ui=json.dumps(json.load(open("/home/claude/splats/app/ui/i18n/fr.json",encoding="utf-8")),ensure_ascii=False);print(len(T),"titres ; inconnus de l'interface :",[t for t in T if json.dumps(t,ensure_ascii=False)[1:-1] not in ui])
