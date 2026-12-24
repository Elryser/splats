# -*- coding: utf-8 -*-
# les abréviations des pages, telles qu'elles se disent
import json
P="/home/claude/splats/voice/lang/fr.json"
A=[
 [r"(\d+)\s*/\s*(\d+)\s*/\s*(\d+)(?!\d)", "$1 éliminations, $2 assistances, $3 morts"],
 [r"(\d+)\s*/\s*(\d+)", "$1 sur $2"],
 [r"(?<![\d,.])1 V\s*[–-]\s*", "1 victoire, "], [r"(\d+) V\s*[–-]\s*", "$1 victoires, "], [r"(?<![\d,.])1 D(?![\w'’])", "1 défaite"], [r"(\d+) D(?![\w'’])", "$1 défaites"],
 [r"(?<=[\s])V(?=[\s])", "victoire"], [r"(?<=[\s])D(?=[\s])", "défaite"],
 [r"(?<![\d,.])1 m\.(?!\w)", "1 match"], [r"(\d) m\.(?!\w)", "$1 matchs"],
 [r"(\d+)h(\d\d)(?!\d)", "$1 heures $2"], [r"(\d) j(?![\w'’])", "$1 jours"], [r"(\d) min(?![\w.])\.?", "$1 minutes"],
 [r"[Éé]lim\. \+ assist\w*\.?", "éliminations et assistances"], [r"[Éé]lim\.", "éliminations"], [r"[Aa]ssists?(?![\w])\.?", "assistances"], [r"[Ss]pé(?=\s)", "spéciaux"], [r"moy\.", "moyenne"], [r"préc\.", "précédente"], [r"/ min(?!\w)", "par minute"],
 [r"(\d) pts?\.?(?!\w)", "$1 points"], [r"\bpts\b", "points"], [r"n[°o] ?(?=\d)", "numéro "], [r"×\s?(\d+)", "$1 fois"], [r"★\s?(\d+)", "$1 étoiles"], [r"★", " étoiles"], [r"(?<=S)\+", " plus "], [r"≈", "environ "],
 [r"(?<=[\s(,:])\+(?=\d)", "plus "], [r"(?<=[\s(,:])[−-](?=\d)", "moins "], [r"(\d)\s*[–-]\s*(\d)", "$1 à $2"], [r"(\d) h (?=\d\d)", "$1 heures "], [r"(\d) h(?![\w'’])", "$1 heures"],
 [r"(?<![\d,.])1 (élimination|assistance|mort|match|victoire|défaite|jour|heure|minute|point|étoile|session)s(?!\w)", "1 $1"],
 [r"win %", "taux de victoire"], [r"Win %", "Taux de victoire"], [r"% victoires", "taux de victoire"], [r"#\d{3,4}", ""], [r"KO", "K.O."], [r"SplatNet", "l'appli Nintendo"], [r"(?<=\d)e(?=\s)", "e"],
]
if __name__=="__main__":
    d=json.load(open(P,encoding="utf-8"));d["aloud"]=A;json.dump(d,open(P,"w",encoding="utf-8"),ensure_ascii=False,indent=1);open(P,"a").write("\n");print(len(A))
