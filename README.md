# Wuthering Waves DPS Calculator

**WUWA LAB** permet de préparer une Box locale, de modifier les armes et les Échos, de simuler le DPS personnel et de comparer des équipes de un à trois personnages. Les calculs des fiches personnelles restent dans le navigateur. Utiliser **Sauvegarde** pour conserver une copie JSON avant de changer de navigateur ou d’adresse du site.

| Page | Utilisation |
|---|---|
| `/character-box` et `/echoes` | Construire les fiches et contrôler les statistiques finales |
| `/personal-dps` | Choisir une variante, une séquence et un chronomètre ou relever une action sur une vidéo locale |
| `/team-dps` | Tester l’ordre des membres, les relais, la recharge, les bonus et le deuxième passage |
| `/audit` et `/audit?vue=trios` | Comparer les fiches modèles à cible fixe et exporter les résultats |
| `/data` et `/methode` | Consulter le catalogue, les sources et les limites des simulations |
| `/sauvegarde` | Exporter, vérifier et restaurer ses données locales |

Voir le [protocole d’audit](docs/lab-audit.md), les [règles de calcul](docs/wuwa-lab-combat-context.md) et les [protections du dépôt](docs/security.md). Les mesures en jeu, les simulations communautaires et les estimations ont des niveaux de confiance différents.

## Prérequis

- Node.js 22.19 minimum pour Wrangler, ou Node.js 24 LTS
- npm

## Commandes

```bash
npm ci --ignore-scripts  # même installation verrouillée que la CI
npm run ui-data:generate # reconstruit les catalogues locaux, y compris les kits du labo
npm run dev        # démarre le serveur de développement
npm run lab:audit  # rejoue les scénarios, écrit .tmp/audit-lab.json
npm run lab:report # ajoute les duos et l'équipement, actualise /audit
npm run build      # crée le build de production
npm run build:cloudflare # crée le Worker Cloudflare avec OpenNext
npm run start      # sert le build de production
npm run preview    # construit puis prévisualise le Worker localement
npm run deploy     # construit puis déploie le Worker (authentification requise)
npm run upload     # construit puis téléverse une version du Worker
npm run cf-typegen # régénère les types des bindings Cloudflare
npm run assets:sync:dry # vérifie la synchronisation d'assets sans écrire les téléchargements
npm run assets:sync # synchronise les assets via le wrapper de sécurité
npm run assets:test-security # teste les scénarios hostiles du pipeline d'assets sans réseau
npm run game-data:import:audit # audite Encore Release sans promouvoir les données RAW
npm run game-data:import # récupère et promeut un snapshot RAW seulement si tout est valide
npm run game-data:test-security # teste l'importeur Encore avec un transport simulé sans réseau
npm run lint       # exécute ESLint
npm run typecheck  # génère les types des routes et vérifie TypeScript
npm test           # exécute les tests Vitest une fois
npm run test:watch # exécute Vitest en mode interactif
```

L'importeur de données Encore est documenté dans [`docs/game-data-import.md`](docs/game-data-import.md). Le workflow GitHub `Encore import audit` est manuel et n'a pas le droit d'écrire dans le dépôt ; il sert à inspecter le schéma Release réel avant d'ajouter des mappings normalisés.

Ouvrez [http://localhost:3000](http://localhost:3000) après avoir lancé le serveur de développement.

## Déploiement sur Cloudflare Workers

Le build Cloudflare utilise l'adaptateur officiel OpenNext pour Workers. Le développement
local habituel reste inchangé avec `npm run dev`. `npm run preview` exécute quant à lui le
résultat adapté dans le runtime Workers local de Wrangler.

Les branches de travail du projet utilisent le téléversement d'une version de prévisualisation. La branche de production sert le Worker public. Vérifier la prévisualisation et la CI de la révision proposée avant la fusion.

Pour connecter une nouvelle copie du dépôt depuis le dashboard Cloudflare, suivre ces étapes.

1. Ouvrez **Workers & Pages**, puis **Create application** et **Import a repository**.
2. Autorisez GitHub et sélectionnez ce dépôt.
3. Utilisez `npm run build:cloudflare` comme commande de build et
   `npx wrangler deploy` comme commande de déploiement. Le répertoire racine doit rester
   `/` et aucune variable d'environnement n'est nécessaire actuellement.
4. Enregistrez et lancez le premier build. Cloudflare publiera le Worker à l'adresse
   `https://wuwa-dps-calculator.<votre-sous-domaine>.workers.dev`, visible dans les
   paramètres du Worker. Un domaine personnalisé peut ensuite être ajouté dans
   **Settings > Domains & Routes**.

La configuration ne déclare ni base de données, ni R2, ni service externe. Si des données
ISR sont ajoutées plus tard, un cache persistant pourra être configuré séparément.

## Stack

- Next.js avec App Router
- React
- TypeScript en mode strict
- Tailwind CSS via son plugin PostCSS officiel
- ESLint avec les règles Next.js Core Web Vitals et TypeScript
- Vitest

Le code applicatif se trouve dans `src/app/`. L'alias TypeScript `@/*` cible `src/*`.
