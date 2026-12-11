# VeriClaim Hackathon

VeriClaim est un prototype de tri et d'arbitrage de sinistres d'assurance. Le systeme recoit un dossier de sinistre automobile et produit une decision traceable, un score de risque de fraude et un projet de lettre.

**NullRoot • BRANCH_NullRoot** — [Rapport PDF](VeriClaim-NullRoot.pdf) · [Rapport technique](RAPPORT.md) · [Résultats détaillés](web/data/evaluation.json)

## Team members:
| Nom complete | Gmail | github |
|---|---|---|
| Hamza Bouzian | bouzianh78@gmail.com | 78hamza |
| Ahrabare Zakariae | ahrabare122@gmail.com  | Zakka01 |


## Premier lancement sur une nouvelle machine

Depuis la racine du projet, prévoir GNU Make, uv (Python 3.11 ou supérieur), Node.js 22 LTS et npm. Le premier téléchargement des dépendances et des modèles nécessite Internet.

### Activer les explications de clauses avec Ollama (facultatif)

1. Installer [Ollama](https://ollama.com/download) sur la machine du backend. Vérifier si le service répond déjà avec `curl -fsS http://127.0.0.1:11434/api/version`.
2. Si la connexion est refusée, ouvrir un terminal, lancer `ollama serve` et laisser ce terminal ouvert. Si une version JSON s’affiche, utiliser le service existant.
3. Dans un autre terminal, exécuter `ollama pull qwen3:0.6b` une fois. Vérifier le modèle avec `ollama list`.
4. Depuis la racine, exécuter `cp -n .env.example .env` pour conserver toute configuration existante. Dans ce fichier local, renseigner les valeurs suivantes avant de démarrer le backend.

```dotenv
LLM_PROVIDER=ollama
LLM_MODEL=qwen3:0.6b
LLM_BASE_URL=http://127.0.0.1:11434/v1
```

Pour la démo sans modèle de langage, laisser `LLM_MODEL` vide. Pour tester uniquement les explications, `make setup` suffit. Pour la démo complète avec analyse photo, suivre les étapes ci-dessous.

### Lancer le prototype complet

Dans le fichier local `.env`, renseigner les deux chemins ci-dessous et ajouter
`REVIEW_API_KEY` avec une valeur aléatoire privée de 16 caractères minimum pour la revue.
Ne jamais publier ce fichier ni la base SQLite.

```dotenv
YOLO_WEIGHTS=models/damage_best.pt
YOLO_PART_WEIGHTS=models/car_parts.pt
```

1. Terminal 1 — `make setup EXTRAS=vision` puis `make backend`.
2. Terminal 2 — `make frontend`. Ouvrir [la saisie](http://localhost:3000/claims/new).
3. **Run a sample → Run multimodal case**. Le formulaire indique le pare-chocs avant,
   le devis indique l’arrière. Résultat attendu **Needs review**, sans montant automatique.
4. Vérifier `ev-photo-observation`, `part_status` et les pièces associées aux détections.
   Le conflit formulaire/devis suffit à déclencher la revue même sans vision.

Pour vérifier le RAG après démarrage, ouvrir [CLM-SYN-001](http://127.0.0.1:9000/api/demo/CLM-SYN-001). La valeur `policy_support.status = generated` confirme que le backend a accepté une explication et ses citations. Dans le frontend, ouvrir **Run a sample → CLM-SYN-001 → Run sample review → Policy interpretation**.

### Pilote photo sur les deux modèles YOLO

[Photos, annotations, commandes et résultats](data/vision-pilot/README.md). Sur cinq photos réutilisables, deux des quatre dommages annotés sont localisés à IoU ≥ 0,50. Aucune prédiction ne satisfait le critère de pièce correcte.

### Vérifier les résultats

Après installation, lancer `uv run --no-sync python -m scripts.evaluate_supplement`.
Consulter [la décision exemple](results/example-decision.json), [les mesures sur 17 cas](results/audit.json),
[les six tests supplémentaires](results/challenge-results.json) et [les définitions des métriques](RAPPORT.md#audit-complémentaire-sur-la-version-4fa7255).
Les indisponibilités sont provoquées pour tester le repli. Les cas supplémentaires sont synthétiques et internes.

## Installation rapide

Depuis la racine du depot, avec `uv`, Node.js et npm installes :

```bash
make setup
make backend
```

Lancer `make frontend` dans un second terminal. Une installation Tesseract
avec les langues requises est reutilisee. Sinon, `make setup` telecharge
Micromamba et installe Tesseract et ses donnees dans `.ocr-runtime/`, sans
droits administrateur. Le premier lancement demande un acces Internet.
Le runtime local est detecte automatiquement par le backend.

Cette installation utilise les paquets conda-forge pour Linux (x86-64,
ARM64, PowerPC LE), macOS (Intel, Apple Silicon) et Windows 64 bits (x86-64,
ARM64) avec GNU Make et un shell compatible POSIX, ou WSL. La disponibilite
depend des paquets et de la compatibilite du systeme. `make setup EXTRAS=`
prepare seulement les dependances de base. Une nouvelle installation de
base ne supprime pas les dependances YOLO deja installees.

Sur la machine de vision, utiliser `make setup EXTRAS=vision` et renseigner
les chemins des poids dans `.env`. Le mode vision inclut OCR. Pour verifier
le devis scanne, executer `make check-ocr`.

## Demo locale : du dossier a la decision

```bash
make setup
make backend
```

Ouvrir http://127.0.0.1:9000 et choisir **Analyze demo claim**. Les liens de
citation pointent vers les preuves et clauses affichees sous le resultat.
L'interface accepte aussi un devis texte ou un PDF avec du texte selectionnable.
Pour un PDF scanne, `make setup` prepare les dependances OCR et le runtime.
Definir `OCR_LANG` si necessaire, par exemple `eng+fra`. Sans OCR disponible,
le dossier garde un etat explicite et part en revue humaine.

La commande `--env-file .env` charge `OCR_LANG`, `REVIEW_API_KEY` et les chemins
des poids depuis le fichier local ; un fichier `.env` n'est pas charge
automatiquement.

Si le processus FastAPI ne trouve pas Tesseract, definir `TESSERACT_CMD` dans
`.env` avec le chemin de l'executable (par exemple `/usr/bin/tesseract`), puis
redemarrer `make backend`. `make check-ocr` lit le devis scanne avec le meme
environnement que le backend.

### Frontend Next.js integre

Le frontend dans `web/` utilise les endpoints FastAPI via un proxy `/api`.
Apres `make setup`, lancer le backend et le frontend dans deux terminaux
depuis la racine du depot :

```bash
make backend
```

```bash
make frontend
```

Ouvrir http://127.0.0.1:3000. Le frontend permet de soumettre un formulaire,
un devis et une photo JPEG/PNG. Il affiche les preuves, les boites de detection
et le resultat du backend. Le backend reste la source unique des decisions.
Pour utiliser une autre adresse backend, definir `API_BASE_URL` avant de lancer
Next.js, par exemple `API_BASE_URL=http://127.0.0.1:8001 npm run dev`.
Pour un build de production, definir cette variable pendant `npm run build` :
les rewrites sont integrees au build.

| Cas | Resultat a montrer |
| --- | --- |
| `CLM-SYN-001` | Couvert, routage automatique, 1 550 EUR eligibles, clauses `C-01` et `C-05`. |
| `CLM-SYN-002` | Devis manquant, couverture indeterminee, revue humaine (`C-03`). |
| `CLM-SYN-003` | Dates et montants contradictoires, revue fraude sans accusation (`C-04`). |
| `CLM-SYN-004` | Panne mecanique exclue, decision automatique (`C-02`). |

### Mode LLM facultatif — tester l’explication des clauses

Le paramètre est `LLM_MODEL` (et non `LLM_MODE`). Sans valeur, la décision reste disponible.
Le modèle reçoit les faits structurés, les incohérences et les clauses retrouvées. Utiliser des données synthétiques.

1. Sans `LLM_MODEL`, lancer `make backend` et ouvrir [CLM-SYN-001](http://127.0.0.1:9000/api/demo/CLM-SYN-001). Vérifier `policy_support.status = disabled` et `decision.eligible_amount_eur = "1550"`.
2. Pour un serveur Ollama local déjà démarré, exécuter `ollama list`. Copier le nom exact d’un modèle de dialogue installé dans le fichier local `.env` à la racine. Remplacer la valeur illustrative ci-dessous.

```dotenv
LLM_PROVIDER=ollama
LLM_MODEL=qwen3:0.6b
LLM_BASE_URL=http://127.0.0.1:11434/v1
```

3. Si nécessaire, charger le modèle avec `ollama run qwen3:0.6b`, puis quitter la session avec `/bye`. Redémarrer le backend avec `make backend` et rouvrir le même lien. Le montant doit rester de 1 550 €.
4. Chercher `policy_support` dans le JSON. Seul `generated` confirme qu’une explication a été acceptée. Lire `interpretation` et comparer chaque élément de `quotes` à la preuve correspondante.

| Statut | Signification |
|---|---|
| `disabled` | Modèle absent ou variable vide. Vérifier le chargement de .env. |
| `unavailable` | Vérifier le serveur, le nom du modèle, la réponse HTTP et le délai de 120 secondes. |
| `rejected` | Format, interprétation ou citations invalides, ou avenant applicable non cité. |
| `generated` | Structure et extraits validés. Vérifier le sens de l’explication manuellement. |

Avec Ollama, le backend appelle `/api/chat` en imposant un schéma JSON. Le modèle explique le dossier et sélectionne des clauses. Le backend récupère leurs textes exacts dans les preuves. Dans **Submit a claim → Run a sample → Run sample review**, le résultat affiche **Policy interpretation** et les citations. Relancer aussi `make frontend` pour appliquer le délai du proxy (150 secondes). Pour un autre serveur compatible OpenAI, choisir `LLM_PROVIDER=openai` et une URL de base avec `/v1`. Définir `LLM_API_KEY` uniquement si le serveur exige un jeton. Ne jamais publier la clé.
Pour tester les contrôles sans appel réel, lancer `uv run --no-sync python -m pytest -q tests/test_claim_demo.py`.

Pour verifier le parcours : `uv run python -m pytest -q`.

Le backend expose aussi des runs sauvegardes (`GET /api/claims/{claim_id}`),
les taches de revue (`GET /api/reviews`, `POST /api/reviews/{claim_id}/resolve`)
et les metriques locales (`GET /api/metrics`). Ces endpoints necessitent
`REVIEW_API_KEY` (16 caracteres minimum) dans l'en-tete `X-Review-Key`.
La base SQLite est configuree
avec `VERICLAIM_DB_PATH` et contient les résultats structurés ainsi que les pièces originales des dossiers transmis en revue. Voir [understanding/backend-agents.md](understanding/backend-agents.md)
pour le flux des agents. Executer `uv run python -m scripts.evaluate_backend`
pour les quatre cas synthetiques et un devis illisible, sans modele de vision.
Les limites restantes sont notees dans
[understanding/backend-progress.md](understanding/backend-progress.md).

### Detection photo avec YOLO (optionnelle)

Installer les dependances et fournir un fichier `.pt` de confiance, issu d'un
modele YOLO de detection entraine sur les dommages automobiles :

```bash
make setup EXTRAS=vision
YOLO_WEIGHTS=models/damage_best.pt make backend
```

Dans **Submit a claim**, joindre une photo JPEG ou PNG et, si disponible, un
devis. L'interface dessine les boites de detection sur la photo. Le resultat
`ev-photo-observation` conserve les classes, scores et coordonnees normalisees
`[gauche, haut, droite, bas]`, avec le nom du fichier source. Une absence de
detection ne prouve pas l'absence de dommage. Une pièce localisée avec suffisamment de confiance peut déclencher une revue si elle contredit le devis.

Les poids YOLO generiques (COCO) detectent des objets tels que `car`, pas les
bosses ou rayures. Pour evaluer la detection de dommages, utiliser des poids
entraines sur les classes du projet et des photos annotees separees, par exemple
avec [VehiDE](data/vehide/README.md). Les cas integres utilisent des SVG et
continuent a fonctionner sans modele.
Un second modele optionnel `YOLO_PART_WEIGHTS` peut identifier les pieces de la
voiture. Les deux fichiers de poids sont présents dans cette branche. Voir [sources et limites](RAPPORT.md).

## Demarrage rapide

1. Lire [BRIEF.md](BRIEF.md), puis choisir un niveau d'ambition.
2. Prendre connaissance du contrat [contracts/evidence-store.schema.json](contracts/evidence-store.schema.json).
3. Executer la chaine sur [data/sample-claim](data/sample-claim/).
4. Mesurer le resultat avec [EVALUATION.md](EVALUATION.md).
5. Pour noter les equipes, suivre [EVALUATOR_GUIDE.md](EVALUATOR_GUIDE.md).
6. Completer [SUBMISSION.md](SUBMISSION.md) avant la soutenance.
7. Pour le workflow des branches et les acces directs, suivre [COLLABORATION.md](COLLABORATION.md).
8. Pour les resultats et metriques a fournir, suivre [RESULTS_EXPECTATIONS.md](RESULTS_EXPECTATIONS.md).

## Travail demande aux equipes

Construire un prototype qui transforme un dossier de sinistre automobile en decision exploitable et verifiable.

Le prototype doit au minimum :

- recevoir et valider un dossier de sinistre ;
- analyser au moins deux modalites, par exemple formulaire + image ou formulaire + document ;
- produire des conclusions structurees dans l'EvidenceStore ;
- rechercher les clauses pertinentes du contrat et citer les preuves utilisees ;
- calculer un score de risque de fraude avec des signaux explicables ;
- prendre une decision ou orienter le dossier vers une revue humaine ;
- gerer au moins un fichier manquant, une information contradictoire ou une sortie invalide ;
- fournir une demonstration, des tests et des mesures ;
- documenter les choix techniques, les limites, la latence et le cout estime.

Les equipes peuvent choisir le niveau de base, intermediaire ou avance decrit dans [BRIEF.md](BRIEF.md). Elles doivent privilegier une chaine complete et mesuree plutot qu'une couverture superficielle de toutes les modalites.

## Dataset principal recommande

Le projet recommande **VehiDE** pour l'analyse des dommages automobiles. Il contient environ 13 945 photos haute resolution et plus de 32 000 instances annotees. La page du dataset indique une licence Apache 2.0. Les instructions de telechargement reproductibles sont dans [data/vehide/README.md](data/vehide/README.md).

Les images ne sont pas incluses dans GitHub en raison de leur taille ; chaque equipe les telecharge localement.

Le pack de cas synthetiques inclut aussi des declarations, polices, clauses de contrat et resultats attendus pour tester le flux complet : [data/synthetic-dataset/README.md](data/synthetic-dataset/README.md).



## Principes non negociables

- Les donnees de demonstration sont synthetiques : ne jamais deposer de donnees personnelles reelles.
- L'arbitre ne lit que l'EvidenceStore, jamais les pieces brutes.
- Toute affirmation de decision doit citer un `evidence_id` existant.
- Une sortie invalide doit etre rejetee explicitement et rester observable.
- Les secrets restent dans un fichier `.env` local et ne sont jamais commites.

## Structure

```text
BRIEF.md                 Sujet et objectifs
ARCHITECTURE.md          Architecture cible et flux de demo
DATASETS.md              Donnees autorisees et regles de confidentialite
EVALUATION.md            Mesures et grille de notation
SUBMISSION.md            Checklist de rendu des equipes
EVALUATOR_GUIDE.md       Procedure de notation commune
contracts/               Contrats JSON de l'interface entre agents
data/sample-claim/       Dossier synthetique de demonstration
data/synthetic-dataset/  Cas, polices et contrat synthetiques
data/vehide/             Instructions pour le dataset image principal
```

## Services optionnels

Une implementation locale est acceptable. Les services suivants sont facultatifs : un fournisseur LLM, Supabase pour la persistance et Langfuse pour la tracabilite. Les equipes doivent documenter leurs choix et les limites de leur prototype.

## Licence des donnees

Chaque equipe doit verifier la licence des jeux de donnees externes utilises et l'indiquer dans sa presentation. Le dossier `data/sample-claim` est synthetique et fourni uniquement pour la demonstration.

## Advanced demo and reviewer workflow

1. Start FastAPI and Next.js. Configure `REVIEW_API_KEY` on the FastAPI server (at least 16 characters). Keep it out of committed files and client build variables. The local reviewer page asks for it at runtime.
2. Select **Run multimodal case** on claim intake. The synthetic form reports the front bumper. The image-only PDF estimate lists the rear bumper. The accompanying photograph is a real example of front bumper damage. This is a composite demo, not a real insurance claim.
3. Run `make setup` to install OCR dependencies, or `make setup EXTRAS=vision` to include YOLO. With OCR available, the case should surface the form/estimate disagreement and refer the reviewer to the cited lines. Without OCR, it should surface the extraction issue and still go to review. Open the photo to inspect it visually. YOLO results appear only if inference succeeds. A generic damage label does not establish which part was damaged.
4. Open **Review queue**, enter the review key, and select the case. Inspect the conflicting evidence and originals. Record an outcome and reason. Requesting more evidence records a resolved review task for this prototype. It does not send a message or start a new claim. The original automated decision remains available.
5. Open **Evaluation** for the separate synthetic cases and timings.

Escalated uploads within the existing size limits are stored in the local SQLite database with the decision and review task. Use synthetic claims with this prototype. Older saved reviews can lack original attachments. The protected `GET /api/claims/{claim_id}/sources/{kind}` route accepts `estimate` or `photo`, returns a private download, and returns 404 for missing originals. `POST /api/claims` accepts an optional structured `reported_part` alongside the existing multipart fields.

Photo credit: [Broken car front bumper](https://commons.wikimedia.org/wiki/File:Broken_car_front_bumper.jpg) by Santeri Viinamäki, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The bundled crop is distributed under the same license.

### Reproduce the evaluation

Run `python -m scripts.evaluate_scorecard` with the dev dependencies. It reads `data/evaluation/cases.json`, exercises the real ASGI API with temporary SQLite storage, and publishes `web/data/evaluation.json`. The cases are separate from the four development fixtures. They are synthetic and share the synthetic policy corpus. Citation support is checked against case-specific evidence expectations, not independently reviewed prose. Latency covers local API handling, processing, and persistence. It excludes browser and network overhead. The model outage cases use a simulated OCR failure, missing vision weights, and an unreachable policy model. The output records a false fraud referral on a tax correction, where the amount discrepancy alone currently triggers fraud review.

### Validate photo part localization on the vision machine

Run `python -m scripts.evaluate_vision_parts /path/to/manifest.json` with `YOLO_WEIGHTS` and, for a generic damage detector, `YOLO_PART_WEIGHTS`. Use unseen, annotated photos with a mix of locations and undamaged controls. Each box describes the **damaged region**, using normalized coordinates in the EXIF-corrected image. Example manifest shape (illustrative coordinates):

```json
[
  {"photo":"front-impact.jpg","annotations":[{"part":"front_bumper","box_xyxy":[0.2,0.5,0.7,0.8]}]},
  {"photo":"undamaged.jpg","annotations":[]}
]
```

The report gives per-photo counts, precision and recall for matching parts and boxes (IoU ≥ 0.5), and the number of detections that lacked a part. Capture the model versions and keep these images separate from detector training and threshold tuning.
