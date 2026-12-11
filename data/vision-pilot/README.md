# Pilote photo • détection et localisation

Cinq photos publiques distinctes de la démo initiale, dont quatre vues de dommage et un témoin sans dommage visible. Les quatre rectangles et les pièces attendues ont été annotés visuellement **avant** l’inférence. Un rectangle couvre chaque zone principale : pare-chocs avant désolidarisé, pare-chocs avant éraflé, pare-brise brisé, pare-brise fissuré. Le témoin est un recadrage de porte. Voir [les licences et transformations](SOURCES.md) et [les coordonnées normalisées](manifest.json).

## Reproduire

Depuis la racine, installer les dépendances vision avec `uv sync --frozen --extra vision`. Configurer dans le fichier local `.env` les chemins vers les deux poids (variables `YOLO_WEIGHTS` et `YOLO_PART_WEIGHTS`). Les fichiers utilisés pour ce pilote ont les empreintes SHA-256 suivantes :

| Poids | SHA-256 |
|---|---|
| damage_best.pt | c3897968f77c7624a32a269ea6c8d92100f14d4383743f8be353de2f92e2d3e1 |
| car_parts.pt | 6e94225e0934a8e405d083b7757bf5adeaee2c87d05c9868d2c7ea6799a92092 |

```bash
uv run --no-sync --env-file .env python -m scripts.evaluate_vision_damage data/vision-pilot/manifest.json
uv run --no-sync --env-file .env python -m scripts.evaluate_vision_parts data/vision-pilot/manifest.json
```

Le premier test mesure la position du dommage indépendamment de son type et de la pièce. Les boîtes sont parcourues par confiance décroissante, avec confiance ≥ 0,50 et intersection sur union (IoU) ≥ 0,50. Une annotation accepte une seule prédiction. Le deuxième test utilise l’évaluateur du projet et exige en plus la bonne pièce. La zone marquée combine les traces d'un même impact ; une deuxième prédiction sur la même zone compte donc comme faux positif pour ce protocole.

| Photo | Région attendue | Dommage détecté et apparié | Prédictions en trop | Dommages manqués | Pièces correctes |
|---|---|---:|---:|---:|---:|
| bumper-gap | Pare-chocs avant | 0 | 0 | 1 | 0 |
| bumper-scuff | Pare-chocs avant | 1 | 1 | 0 | 0 |
| windshield-shattered | Pare-brise | 1 | 0 | 0 | 0 |
| windshield-crack | Pare-brise | 0 | 0 | 1 | 0 |
| door-control | Aucune | 0 | 1 | 0 | 0 |
| **Total** | **4 régions** | **2** | **2** | **2** | **0** |

**Dommage seul** : précision 2/4 (50 %) ; rappel 2/4 (50 %). **Dommage avec bonne pièce** : rappel 0/4. Les 4 prédictions de dommage au-dessus du seuil sont restées sans pièce admissible ; la précision de localisation par pièce est donc indéfinie. Les deux modèles ont exécuté l’inférence sur chaque photo.

La porte témoin a déclenché une alerte de rayure à 0,60. Le pare-brise brisé a été détecté à 0,91, sans attribution de pièce. Les gros plans, l’absence de contexte et les seuils sont des pistes à étudier, sans attribution causale ici. Une absence de localisation ne permet pas d’établir une contradiction avec le devis.

Environnement : CPU, versions verrouillées par uv.lock, code évalué 28952a1. Les 5 photos ont été choisies pour des scénarios variés et ne forment pas un échantillon aléatoire. Le chevauchement avec les données d’entraînement des poids publics est inconnu. Ces résultats sont distincts des 17 décisions synthétiques.

[Prédictions et scores par boîte](../../results/vision-pilot-detections.json) · [Sortie de l’évaluateur de pièces](../../results/vision-pilot.json)
