# VeriClaim | NullRoot
HackShield E2 • Data & AI • 10 décembre 2026 

## Team members:
| Nom complete | Gmail | github |
|---|---|---|
| Hamza Bouzian | bouzianh78@gmail.com | 78hamza |
| Ahrabare Zakariae | ahrabare122@gmail.com  | Zakka01 |

## Du dossier à la décision
Le prototype traite un sinistre automobile. Il distingue la couverture du contrat, le montant éligible et la personne qui doit vérifier le dossier. Chaque décision renvoie aux preuves utilisées.

### Contributions de l’équipe
À partir du kit de départ et de ses contrats de données, nous avons intégré une API FastAPI, une interface Next.js, la lecture de devis, deux modèles de vision, la sélection des clauses, un contrôle de cohérence et une file de revue SQLite protégée par clé. Le tableau de bord présente les résultats reproductibles.

### Parcours d’un dossier
1. Le coordinateur valide le formulaire. Le lecteur enregistre séparément la déclaration du client et le montant demandé.
2. Le spécialiste documentaire extrait la date, le total en euros et les pièces du devis. Tesseract lit les scans. Une extraction ambiguë exige une revue.
3. YOLO11m détecte les dommages. YOLO11n localise les pièces. Le rapprochement mesure la fraction de la boîte du dommage couverte par celle de la pièce. Le système conserve les scores séparément. Une photo sans détection ne prouve rien sur l’absence de dégâts.
4. L’audit compare montants, dates et pièces. Un désaccord de pièce peut déclencher une revue humaine. Une différence de montant ou un devis antérieur au sinistre ajoute 0,45 par signal. Ce score heuristique ne mesure pas une probabilité de fraude.
5. Le moteur sélectionne les clauses applicables à la date du sinistre. L’arbitre reçoit uniquement les preuves structurées validées. Le contrôle final vérifie les références et le calcul. Un modèle de langage facultatif explique les clauses sans fixer la décision.

### Mode LLM facultatif et validation des sources
Le service lit `LLM_MODEL`, `LLM_BASE_URL` et, si nécessaire, `LLM_API_KEY`. Il envoie les faits structurés, les incohérences et les clauses à une API compatible OpenAI. La réponse JSON doit contenir une interprétation et des extraits exacts associés aux identifiants des clauses. Si A-01 s’applique et figure parmi les passages, sa citation est obligatoire.

Le statut `policy_support.status` distingue modèle désactivé (`disabled`), service indisponible (`unavailable`), réponse rejetée (`rejected`) et explication acceptée (`generated`). La validation des citations ne garantit pas la justesse du raisonnement. La décision et le calcul restent déterministes.

Les huit tests de tests/test_claim_demo.py ont réussi. Les réponses du modèle y sont simulées. Le test réel consiste à comparer CLM-SYN-001 sans puis avec modèle. Le montant attendu reste de 1 550 €. Qualité, coût et latence du modèle réel restent à mesurer.

### Exemple de changement contractuel
POL-SYN-AUTO-005, collision de 1 850 €. Le 30 juin 2026, la franchise de 300 € laisse 1 550 €. Le 1er juillet, A-01 porte la franchise à 700 €, soit 1 150 €. Les tests EV-13 et EV-14 utilisent un autre montant (1 420 €), donc 1 120 € puis 720 €.

## Protocole et résultats
Les quatre dossiers fournis dans data/synthetic-dataset sont évalués séparément des 17 scénarios de data/evaluation/cases.json. Le second protocole appelle l’API ASGI avec une base temporaire. Certaines pannes et observations sont simulées. Les chiffres proviennent de web/data/evaluation.json au commit évalué.

### Quatre cas fournis • 4/4 décisions, routes et citations requises
- CLM-SYN-001 — Collision couverte, 1 550 € éligibles après franchise (C-01, C-05).
- CLM-SYN-002 — Justificatif manquant, revue humaine (C-03).
- CLM-SYN-003 — Incohérences, revue fraude (C-01, C-04).
- CLM-SYN-004 — Panne mécanique exclue (C-02).
Un devis illisible supplémentaire déclenche une revue. La suite complète compte 41 tests réussis.

### Mesures sur les 17 scénarios
- Décisions correctes 17/17 (100 %). Orientations correctes 16/17 (94,1 %).
- 9 automatiques, 6 revues humaines ordinaires (35,3 %) et 2 revues fraude. Au total, 8/17 nécessitent un examinateur (47,1 %).
- 33/33 champs attendus et 79/79 citations valides et étayées selon les contrôles programmés. Sur les trois tests contractuels, 3/3 versions et montants corrects, 7/7 clauses requises et aucune clause hors périmètre.
- Fraude • 1 vrai positif, 1 faux positif, 15 vrais négatifs et 0 faux négatif. Précision 50 %, rappel 100 %, F1 66,7 %. Un seul cas positif limite fortement la portée du rappel.

### EV-08 • Une erreur d’orientation
Le montant initial de 1 000 € omettait la taxe. Le devis corrigé atteint 1 200 €. La règle signale l’écart et oriente vers la fraude au lieu de la revue ordinaire. La couverture reste indéterminée, ce qui explique l’écart entre les deux métriques.

### Temps et coût
Moyenne 25,04 ms par dossier, p95 84,24 ms sur les 17 cas. Sans service payant, le coût d’API externe est de 0 €. À titre illustratif, une machine à 1 €/h utilisée pendant 0,02504 s coûte environ 0,000007 € par cas. Cette estimation exclut veille, stockage, revue et inférence réelle sur GPU.

## Vérification et limites
### Reproduction depuis la racine
Après installation complète selon le README, exécuter les commandes suivantes. La dernière régénère le tableau de bord et les durées peuvent varier.

```bash
uv run --no-sync python -m pytest -q
make check-ocr
uv run --no-sync python -m scripts.evaluate_backend
uv run --no-sync python -m scripts.evaluate_scorecard
```

### Contrôle multimodal réel
Le navigateur affiche « Needs review » pour la démonstration combinant formulaire avant et devis arrière. Le scan web/public/demo/repair-estimate.pdf donne 1 850 € au 19 septembre 2026. Le test API avec damage.jpg a exécuté les deux modèles. Le conflit de pièces ne suffit pas à conclure à une fraude. La file refuse une requête sans clé (401).

### Sources des données et des modèles
- Kit HackShield E2 • dossiers synthétiques et contrats du dépôt. Les scénarios EV complètent ces cas. VehiDE reste une piste d’évaluation, sans entraînement ni mesure sur ce corpus ici.
- Photo de démonstration • Santeri Viinamäki, Broken car front bumper, Wikimedia Commons, CC BY-SA 4.0. Lien et attribution dans le README.
- Dommages • [shanexf/car-damage-yolo11m-ft](https://huggingface.co/shanexf/car-damage-yolo11m-ft) • models/damage_best.pt
- Pièces • [konst22/yolo11n-carparts-seg](https://huggingface.co/konst22/yolo11n-carparts-seg) • models/car_parts.pt
Les fiches indiquées ne permettent pas de confirmer les droits de redistribution des fichiers locaux. Vérifier la provenance et les autorisations avant redistribution.

### Limites et perspectives
Les scans difficiles et les pièces partiellement visibles peuvent produire des erreurs. L’essai réel valide le raccordement des modèles. Il ne mesure ni les dommages manqués ni les fausses localisations. Le pilote photo complémentaire en fin de rapport mesure ces deux limites sur cinq images. Ajouter des cas de taxes, calibrer les alertes et tester la charge simultanée. Les pièces escaladées restent en SQLite. Réserver cette démonstration aux données de test.

## Annexe • résultats par scénario

| ID | Scénario | Décision | Route observée | Route attendue | ms |
|---|---|---|---|---|---:|
| EV-01 | Front bumper impact; estimate agrees with form | covered | automatic | automatic | 84.24 |
| EV-02 | Damage to right front door; deductible exceeds repair cost | covered | automatic | automatic | 14.87 |
| EV-03 | Collision before the policy starts | not_covered | automatic | automatic | 11.78 |
| EV-04 | Engine failure without impact | not_covered | automatic | automatic | 11.13 |
| EV-05 | Estimate has yet to arrive | undetermined | human_review | human_review | 11.06 |
| EV-06 | Estimate PDF is damaged | undetermined | human_review | human_review | 18.92 |
| EV-07 | Estimate predates the collision and total differs | undetermined | fraud_review | fraud_review | 16.83 |
| EV-08 | Original amount omitted tax; corrected estimate received | undetermined | fraud_review | human_review | 16.88 |
| EV-09 | Claimed part differs from the estimate | undetermined | human_review | human_review | 13.16 |
| EV-10 | Scanned estimate with OCR service unavailable | undetermined | human_review | human_review | 18.87 |
| EV-11 | Complete claim during policy and vision model outages | covered | automatic | automatic | 80.24 |
| EV-12 | Photo bytes are unreadable and estimate is missing | undetermined | human_review | human_review | 13.71 |
| EV-13 | Claim before deductible amendment | covered | automatic | automatic | 13.71 |
| EV-14 | Same claim on amendment effective date | covered | automatic | automatic | 13.72 |
| EV-15 | Same date under a different policy | covered | automatic | automatic | 13.06 |
| EV-16 | Damage detector raises an unexpected exception | covered | automatic | automatic | 37.05 |
| EV-17 | Simulated part detections and scan disagree | undetermined | human_review | human_review | 36.39 |

## Audit complémentaire sur la version 4fa7255

Depuis la racine après installation, exécuter `uv run --no-sync python -m scripts.evaluate_supplement`.
Le script utilise une base temporaire et ne modifie pas le tableau de bord.
Il exporte [la décision CLM-SYN-001](results/example-decision.json) depuis le champ `decision` de la réponse API.
Les montants décimaux sont sérialisés en chaînes. La confiance de décision est conventionnelle (0,9 en automatique, 0,5 en revue), sans calibration statistique.

### Distribution et qualité du routage

[Traces agrégées et résultats individuels](results/audit.json) sur les 17 scénarios.
Sur 12 dossiers évalués, 10 scores valent 0, un vaut 0,45 (EV-08) et un vaut 0,90 (EV-07).
Les 5 dossiers non évalués sont comptés séparément. Pour une collision, un signal suffit à déclencher la revue fraude.
Précision par route prédite : automatique 9/9, revue ordinaire 6/6 et revue fraude 1/2.
Le rappel de la revue ordinaire vaut 6/7 (85,7 %). Aucune décision sans citation valide (0/17).
Le contrôle du soutien utilise les identifiants attendus par scénario. Il ne mesure pas la fidélité sémantique du texte libre.
Aucun faux négatif observé sur un seul positif étiqueté.

### Tentatives sans résultat exploitable

| Étape | Échecs / tentatives | Taux | Contexte |
|---|---:|---:|---|
| Extraction | 2/14 | 14,29 % | PDF corrompu et panne OCR |
| Vision | 3/4 | 75 % | Image invalide et deux indisponibilités |
| Interprétation | 1/1 | 100 % | Unique appel volontairement indisponible |
| Audit de cohérence | 0/17 | 0 % | |
| Recherche de clauses | 0/17 | 0 % | |
| Validation du dossier | 0/17 | 0 % | |
| Contrôle de décision | 0/17 | 0 % | |

Le dénominateur exclut les 3 devis absents, les 13 photos absentes et les 16 désactivations du LLM.
Les pannes injectées servent à tester le repli. Ces taux ne mesurent ni la qualité ni la disponibilité en production.
Les réponses finales ont été revalidées avec ClaimResult (0 erreur sur 17).
Aucune requête LLM supplémentaire après la première par dossier, donc aucune régénération observée.
Les erreurs internes d’un modèle réel ne sont pas mesurées.

### Six essais distincts après gel du code

Les [attendus NR-01 à NR-06](results/challenge-cases.json) ont été fixés avant leur première exécution, sans ajuster le code métier ni les prompts.
[Résultats](results/challenge-results.json) : 6/6 décisions, 6/6 orientations et 2/2 montants vérifiés.
Les cas couvrent le premier jour de garantie, la franchise modifiée exactement atteinte, le devis absent, le devis antérieur d’un jour, le lendemain de l’expiration et un conflit de pièces.
Ce lot synthétique interne a été conçu en connaissant les règles. Il reste distinct des 17 cas et ne remplace pas un jeu externe indépendant.

## Pilote visuel sur cinq photos • 11 décembre

Le [lot public attribué et annoté](data/vision-pilot/README.md) comprend deux pare-chocs endommagés, deux pare-brise endommagés et une porte témoin sans dommage visible. Les rectangles ont été fixés avant inférence. Les deux poids ont tourné sur CPU avec les paramètres existants. Le protocole exige confiance ≥ 0,50, IoU ≥ 0,50 et une correspondance unique par annotation.

| Critère | Vrais positifs | Faux positifs | Faux négatifs | Précision | Rappel |
|---|---:|---:|---:|---:|---:|
| Boîte de dommage, type ignoré | 2 | 2 | 2 | 50 % | 50 % |
| Boîte et pièce correcte | 0 | 0 | 4 | Indéfinie (0 prédiction localisée) | 0 % |

Le modèle repère le pare-brise brisé à 0,91, mais ne lui associe aucune pièce admissible. La porte témoin reçoit une fausse alerte de rayure à 0,60. Le faible effectif et le cadrage rapproché limitent la généralisation. Le recouvrement avec les données d’entraînement est inconnu. Les résultats bruts et les deux commandes figurent dans le dossier du pilote.
