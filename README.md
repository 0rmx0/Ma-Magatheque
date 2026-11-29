# Ma Mangathèque

Application web pour lister tous les mangas que l'on possède.

## Fonctionnalités

- **Liste des séries et des tomes possédés** (page d'accueil), affichable en grille de
  couvertures ou en liste (choix mémorisé), avec **champ de recherche** (titre/auteur/éditeur,
  insensible aux accents) et **filtre par tag** (multi-sélection) ; les tags sont visibles aussi
  dans la vue liste. Un clic sur une série ouvre sa page dédiée
  (`/series/[id]`) où les tomes s'affichent aussi en couvertures ou en liste.
- **Ajout d'un tome par série** via le bouton « Ajouter un tome » de chaque série (carte
  d'accueil ou page `/series/[id]`) : saisie manuelle (n°, ISBN, titre) ou scan de
  code-barres rattaché à cette série (`POST /api/scan` avec `seriesId`).
- **Scan de code-barres** (EAN-13 / ISBN) via la caméra **ou saisi manuellement** dans le
  panneau de scan : les métadonnées du tome sont
  récupérées automatiquement (catalogue BnF en priorité, puis Sudoc, Google Books et
  OpenLibrary ; en dernier recours Nautiljon et Manga-News ; couverture via Google Books /
  OpenLibrary / AniList / Nautiljon / Manga-News, et sonde OpenLibrary par ISBN pour la
  couverture du tome) et la série est créée ou complétée automatiquement.
- **Import** de fichier CSV, JSON ou Excel (`.xlsx`) pour ajouter des tomes en masse (menu
  **Paramètres**, avec la sauvegarde/restauration de la base). Les séries importées affichent
  un badge de statut (« À continuer » / « Arrêtée », colonne « Continu/Stop » du tableur) et un
  badge « Trous » / « Complète » calculé depuis les tomes possédés (n° manquants entre 1 et le
  plus grand tome possédé).
- Base de données **PostgreSQL**.

## Design

**Logo** (thème manga : bulle de dialogue à contour d'encre, sparkle, lignes de vitesse, trame de
points), dessiné en vectoriel dans VectorCraft : source `design/logo.vectorcraft`, exports
`app/icon.svg` (favicon), `public/logo.svg`, `public/logo-512.png`, `public/logo-192.png`.

Maquette UI (4 écrans : accueil couvertures/liste, détail série, panneau d'ajout de tome) :
`design/ma-magatheque-ui.figcraft`, réalisée avec FigCraft (preset « Modern Obsidian Dark » :
fond `#09090B`, cartes `#18181B`, accent indigo `#6366F1`, police Plus Jakarta Sans, rayons
16/12px). Les tokens sont reflétés en variables CSS dans `app/globals.css`.
**Animations de feedback** (succès/échec après un scan ou un ajout) : icônes dessinées dans
VectorCraft (`design/icons-feedback.svg`), motion prototypée dans EffectCraft
(`design/feedback-anim.ecproj`), puis animées en pur CSS (tracé + pop + shake, zéro dépendance)
dans `components/FeedbackToast.tsx`.
L'interface est **responsive mobile-first** : grille de couvertures 2 colonnes, barre
d'outils sticky avec boutons tactiles (44px), champs en 16px (pas de zoom iOS), en-tête de
série compact sur `/series/[id]`.

## Stack

Next.js 15 (App Router) · React 19 · TypeScript · Prisma · PostgreSQL · ZXing (scan caméra) ·
PapaParse (CSV) · zod (validation).

## Prérequis

- Node.js >= 20
- Docker (pour PostgreSQL en local)

## Installation

```bash
npm install
cp .env.example .env
npm run db:up        # PostgreSQL sur 127.0.0.1:5432
npm run db:migrate   # crée le schéma
npm run dev          # http://localhost:3000
```

## Commandes utiles

| Commande | Description |
| --- | --- |
| `npm run dev` | serveur de développement |
| `npm run build` | build de production |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run db:up` / `npm run db:down` | démarre / arrête PostgreSQL |
| `npm run db:migrate` | migrations Prisma |
| `npm run db:studio` | interface Prisma Studio |

## API

| Méthode | Route | Description |
| --- | --- | --- |
| `GET` | `/api/series` | liste les séries avec leurs tomes |
| `POST` | `/api/series` | crée une série (champ `tags` optionnel : tableau de chaînes) |
| `GET` | `/api/series/[id]` | détail d'une série |
| `PATCH` | `/api/series/[id]` | met à jour les tags d'une série (`{ "tags": ["shonen", …] }`) |
| `DELETE` | `/api/series/[id]` | supprime une série et ses tomes |
| `POST` | `/api/series/[id]/volumes` | ajoute un tome manuellement à une série |
| `POST` | `/api/scan` | `{ "isbn": "..." }` → lookup métadonnées + ajout du tome |
| `POST` | `/api/import` | `{ "format": "csv" \| "json" \| "xlsx", "content": "..." }` → import en masse (`content` en base64 pour `xlsx`) |
| `POST` | `/api/import` | `{ "format": "csv" \| "json", "content": "..." }` → import en masse |
| `POST` | `/api/metadata/refresh` | rafraîchit les métadonnées/couvertures de tous les tomes avec ISBN (`seriesId` optionnel) |
| `GET` | `/api/backup` | télécharge la sauvegarde JSON de toute la bibliothèque |
| `POST` | `/api/backup` | restaure une sauvegarde JSON (remplace toute la bibliothèque, validée par zod) |

## Format d'import

**CSV** (séparateur `;`, première ligne d'en-têtes) :

```csv
série;auteur;éditeur;tome;isbn;titre;cover
One Piece;Eiichiro Oda;Glénat;1;9782344014668;One Piece - Tome 1;https://...
```

**JSON** : tableau d'objets (ou objet avec une clé `volumes`) avec les clés `series`,
`author`, `publisher`, `number`, `isbn`, `title`, `coverUrl`.

**XLSX / Excel** (contenu envoyé en base64) : une feuille dont la première ligne est l'en-tête.
Deux mises en page sont reconnues :

- liste de séries (type tableur de collection) : en-têtes « TITRE MANGA », « Dernier Numéro »
  (tomes possédés : « 1>6 » = tomes 1 à 6, « 1>9-12-13-14 » = 1 à 9 + 12, 13, 14, « 1-2-5 » =
  tomes 1, 2 et 5, « Unique » → tome 1), « Auteur », « Illustrateur », « Editeur FR », « Type »,
  « Genre », « Thème » (Type/Genre/Thème deviennent des tags), « Continu/Stop » (devient le
  statut de la série : `CONTINU` / `STOP`) ; les colonnes « Volumes », « Manque » et « FINI »
  sont ignorées ;
- un tome par ligne, comme le CSV : en-têtes « série », « tome », « isbn », « titre », « auteur »,
  « éditeur », « cover ».

Dans la liste des séries, chaque carte affiche un badge « À continuer » / « Arrêtée » (statut)
et « Trous (n) » / « Complète » selon les tomes réellement possédés.

Les doublons (ISBN déjà présent, ou même n° de tome dans la même série) sont ignorés.

## Licence

MIT
