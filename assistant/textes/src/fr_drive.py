# -*- coding: utf-8 -*-
# les ordres : verbes, pages, réglages, thèmes, langues
import json
P="/home/claude/splats/voice/lang/fr.json"
WORDS={
 "go.open":"ouvre(-moi) / montre(-moi) / affiche(-moi) / va (sur|dans|à|aux|au|en|voir) / vas-y sur / retourne (à|sur|dans|aux|au) / fais(-moi) voir / je veux voir / je voudrais voir / passe (à|sur) / emmène-moi (sur|dans|à|au|aux) / amène-moi (sur|dans|à|au|aux) / voir / ouvrir / montre",
 "go.click":"clique (sur|sur le bouton) / appuie (sur|sur le bouton) / choisis / sélectionne / coche / décoche / touche / clique",
 "go.filter":"filtre (sur|avec|par|en) / filtre / passe en / affiche (seulement|que) / montre (seulement|que) / garde (seulement|que) / seulement / uniquement / que",
 "go.clear":"enlève / retire / supprime / vire / efface / annule",
 "go.filters":"(les|le|tous les|ce) filtre(s) / filtre d'arme / tout",
 "go.on":"active / allume / remets / rallume / réactive / mets en route",
 "go.off":"désactive / éteins / coupe / arrête / enlève / retire",
 "go.set":"mets(-moi) / change (de|pour) / change / passe / remets / règle / fixe",
 "go.what":"(le|un|une|la) (joueur|joueuse|map|carte|arme|page) / l'arme / le pseudo / joueur / joueuse",
 "go.search":"(cherche|recherche|trouve)(-moi) / je cherche / fais une recherche sur / lance une recherche sur",
 "go.number":"(le |au |sur le |)numéro / le",
 "go.goal":"(un|mon|l'|cet) objectif / objectif",
 "go.mark":"(ajoute|pose|mets|note) un repère / nouveau repère / repère",
 "go.where":"où (est-ce que |)(je|on) (peux |peut |)(change|changer|trouve|trouver|règle|régler|vois|voir|voit) / où (se trouve|est|sont|se règle) / comment (je|on) (fais|fait|peux|peut) (pour |)(changer|régler|voir|trouver|)/ comment (changer|régler|voir|trouver) / comment on",
 "all.modes":"tous les modes / toutes les règles","all.seasons":"toutes les saisons / toute la période / tout l'historique","all.weapons":"toutes les armes",
 "that":"ça / celui-là / celle-là / ce match / cette page / là-dessus",
}
PAGES={
 "home":"accueil / l'accueil / la page d'accueil","rotations":"les rotations / rotations / les rotations à venir","sessions":"les sessions / mes sessions / sessions","sessions#fatigue":"la fatigue / fatigue / ma fatigue / la fatigue et le tilt",
 "xp":"match x / la page match x / ma courbe / la courbe / mon x p / les courbes","xp|mx.tabTop500":"le top cinq cents / top cinq cents","xp|mx.tabMeta":"la méta / méta / la méta de la semaine","xp|mx.tabRanking":"le classement / classement / le classement x",
 "maps":"les maps / mes maps / maps et modes / la page des maps","analysis":"l'analyse / les analyses / analyse / mes stats / la page analyse","analysis/retenir":"à retenir / ce qui compte / ce qu'il faut retenir","analysis/perf":"la performance / performance / mes performances","analysis/matchups":"les matchups / matchups / les armes adverses","analysis/builds":"les builds / mes builds / builds / mon build / mon équipement","analysis/review":"la revue / revue / mes morts / revoir mes morts / la revue des morts",
 "team":"l'équipe / mon équipe / la page équipe / équipe","team|team.tabRoster":"le roster / roster / les joueurs de l'équipe","team|team.tabComps":"les compos / compos","team|team.tabOpponents":"les adversaires / adversaires","prep":"la préparation / préparer un set / la feuille de set / prépare un set",
 "history":"l'historique / mon historique / historique / mes matchs / mes derniers matchs / tous mes matchs","profile":"mon profil / le profil / profil",
 "achievements":"mes défis / les défis de la semaine","achievements/season":"la saison / les succès de saison","achievements/mastery":"la maîtrise / maîtrise / la maîtrise des armes","achievements/badges":"les badges / mes badges / badges / les badges du jeu","achievements/all":"les succès / mes succès / tous les succès / succès","achievements/records":"mes records / les records / records",
 "week/day-0":"le bilan du jour / bilan du jour","week/week-0":"le bilan de la semaine / bilan de la semaine / mon bilan / le bilan","week/month-0":"le bilan du mois / bilan du mois / le calendrier / calendrier","week/season-0":"le bilan de la saison / bilan de la saison",
 "series":"anarchie série / les séries / mes séries / l'historique des séries","settings":"les réglages / réglages / les paramètres / paramètres / les options","settings/voice":"les réglages de la voix / la voix / les réglages du micro","settings/share":"les réglages discord / discord","settings/phone":"les réglages du téléphone / le téléphone","settings/backup":"la sauvegarde / les sauvegardes","settings/rotations":"les alertes de rotation","settings/updates":"les mises à jour","settings/patches":"les patchs",
 "studio":"la régie / régie / la régie o b s / le studio","last":"ce match / mon dernier match / le dernier match / dernier match / le match","session":"la session / ma session / ma dernière session / la dernière session",
}
SETTINGS={
 "focus":"(le |)mode concentration / la concentration","notify":"(les |)notifications","lossSound":"(le |)son (du stop|des défaites|de défaite)","unlockSound":"(le |)son des succès","weekNotice":"(le |)bilan du dimanche","eventThemes":"(les |)thèmes d'événement / les décorations","autostart":"(le |)(lancement|démarrage) avec windows","bestMapAlerts":"(les |)alertes de (mes |)(meilleures |)maps",
 "presence":"(le |mon |)statut discord / discord","voice":"(la |ta |)voix / la voix entre les matchs","coach":"(les |tes |)conseils / (le |)coach","stop.lossStreakOn":"(l'|les |)alerte(s) de défaites / les alertes","stop.idealOn":"(l'|)alerte de durée","stop.formOn":"(l'|)alerte de forme",
}
THEMES={"black":"noir / le noir / sombre","purple":"violet","oled":"noir profond / tout noir","night":"bleu nuit / bleu / nuit","abyss":"vert abysse / vert / abysse","wine":"bordeaux / rouge"}
LANGS={"fr-FR":"français","en-US":"anglais","de-DE":"allemand","es-ES":"espagnol","it-IT":"italien","nl-NL":"néerlandais / hollandais","ja-JP":"japonais","ko-KR":"coréen","ru-RU":"russe","zh-CN":"chinois"}
if __name__=="__main__":
    d=json.load(open(P,encoding="utf-8"));d["words"].update(WORDS);d["pages"]=PAGES;d["settings"]=SETTINGS;d["themes"]=THEMES;d["langs"]=LANGS
    d["words"]["theme"]="(le |au |en |un |de |)thème(s)";json.dump(d,open(P,"w",encoding="utf-8"),ensure_ascii=False,indent=1);open(P,"a").write("\n");print(len(d["words"]),len(PAGES))
def cent(n):
    from fr_json import num
    c,r=divmod(n,100); s="" if not c else ("cent" if c==1 else f"{num(c)} cent"+("s" if not r else ""))
    return (s+" "+num(r)).strip() if r else s
def big(n):
    from fr_json import num
    m,r=divmod(n,1000); s="" if not m else ("mille" if m==1 else f"{num(m)} mille")
    return (s+" "+(cent(r) if r else "")).strip()
if __name__=="__main__":
    import sys;sys.path.insert(0,"/home/claude/scratch/voix/src")
    d=json.load(open(P,encoding="utf-8"));d["big"]={str(n):big(n) for n in range(500,5001,50)};json.dump(d,open(P,"w",encoding="utf-8"),ensure_ascii=False,indent=1);open(P,"a").write("\n");print(d["big"]["2500"],"|",d["big"]["2750"],"|",d["big"]["1800"],"|",d["big"]["2050"])
