# Atelier

Les scripts qui ont servi à écrire et à essayer l'assistant de SPLATS. Gardés ici pour ne rien perdre : **SPLATS n'en a pas besoin**, et
rien de cette branche n'est livré aux joueurs.

- `assistant/textes` : les scripts qui ont produit les fichiers de `voice/lang`. **La référence est `voice/lang`**, sur la branche `main` : on y
  modifie les phrases directement. Relancer ces scripts effacerait les corrections faites depuis.
- `assistant/bancs/comprendre` : des listes de questions écrites, et ce que l'assistant y répond.
- `assistant/bancs/ecouter` : des phrases dites par des voix de synthèse, et ce que le moteur du micro (Vosk) en comprend.
- `outils` : ajouter un texte dans les 11 langues d'un coup, faire des captures de la démo sur PC et sur téléphone.

Les chemins (`/home/claude/...`) sont ceux de l'espace où ils ont tourné : à adapter. Les voix et les modèles (3 Go) n'y sont pas, ils se
téléchargent chez Vosk et sherpa-onnx.
