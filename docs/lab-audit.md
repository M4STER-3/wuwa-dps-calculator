# Reproduire et interpréter l’audit WUWA LAB

## Comparer deux configurations

Dans **Audit**, choisir le personnage, la rotation et la séquence. Les fiches modèles viennent du catalogue du site. La cible de référence a le niveau 90, une résistance de 10 % et la classe 4C. Le lien vers le simulateur présente les paramètres avant tout chargement. Le tableau public ne lit aucune Box personnelle.

- **DPS solo** = dégâts moyens du personnage divisés par la durée de sa propre rotation.
- **Contribution en équipe** = dégâts attribués au personnage, y compris ses attaques hors terrain, divisés par la durée du trio. La part du trio rapporte ses dégâts à ceux de toute l’équipe.
- **DPS d’équipe** = somme des dégâts attribués aux membres rapportée au temps commun. Ne pas additionner leurs DPS solo.
- **DPS sur deux passages** = somme des dégâts des deux passages divisée par leur durée cumulée, attente comprise. Une case vide signale une répétition indisponible. Deux passages ne suffisent pas à démontrer qu’une boucle tient en continu.

La fiche finale `UserBuild.finalStats` contient déjà les statistiques permanentes. Le moteur de combat applique les effets conditionnels en fonction de la cible, du propriétaire des dégâts et du moment de chaque impact. Un essai d’Échos recalcule une copie de la fiche en amont et laisse intacte la fiche de la Box.

Pour estimer les bonus transmis, le laboratoire rejoue la même chronologie en neutralisant les modificateurs alliés du donneur pendant le calcul des dégâts. Il conserve les attaques, soins et transferts d’énergie. Il faut vérifier que les deux passages comparés ont les mêmes coups, les mêmes propriétaires et le même ordre. Les gains de plusieurs donneurs peuvent interagir. La somme de leurs gains isolés ne reconstitue pas nécessairement le gain collectif.

## Énergie, Concerto et changements

Le calcul automatique enchaîne les blocs des membres dans l’ordre choisi. Une Libération disponible au départ peut manquer au passage suivant. La simulation repart de l’état final et suit les dépenses, les gains, les plafonds et les temps de récupération. Le gain de base de Résonance et les remboursements fixes sont comptés séparément. La cible de recharge dépend de la fenêtre entre deux dépenses comparables.

Le mode automatique peut supposer un relais malgré un Concerto insuffisant. Il faut donc lire séparément le DPS sur deux passages et le nombre de relais acquis. Un relais acquis exige la jauge ou une aptitude spéciale observée dans la simulation. Les actions de préparation ont un coût en temps et sont rejouées. Le mode strict permet de contrôler les ressources sans supposer de sortie.

| Fiches modèles des 32 trios | Deux passages | Avec six relais acquis |
|---|---:|---:|
| Départ | 9 | 2 |
| Échos ajustés seuls | 31 | 5 |
| Relais préparés, séries terminées | 12 | 12 |
| Préparation et Échos ajustés | 32 | 32 |

Les propositions d’Échos respectent les emplacements et les valeurs de recharge modélisées. Elles peuvent remplacer une statistique offensive. Le laboratoire ne connaît ni le stock réel de pièces du joueur ni ses esquives, ses interruptions ou les déplacements de l’ennemi.

## Chronométrer

1. Dans **DPS personnel**, reprendre la variante et le rang utilisés dans la séquence filmée. Choisir le **chrono du défi** pour exclure les arrêts du minuteur documentés ou le **temps avec animations** pour conserver les cinématiques.
2. Dans **Mesurer une action**, sélectionner l’étape exacte, le nombre d’images par seconde et la vidéo locale. Le navigateur lit la vidéo sur l’appareil. Les relevés sont stockés sous forme de nombres.
3. Marquer la première image du geste puis la première image où le geste suivant peut commencer. La différence divisée par la cadence donne la durée. Pour le chrono du défi, retrancher les arrêts du minuteur dans le relevé. Inscrire les impacts dans l’ordre. Utiliser l’option des coups tardifs pour un projectile ou une sortie qui frappe après le changement.
4. Rejouer la même équipe et vérifier les pertes de bonus au voisinage des derniers coups. Répéter sur une ouverture et une boucle. Comparer les temps d’équipe sous **DPS équipe → Chronos**, en tenant compte des alertes de la source.

Sur 74 variantes pour 56 personnages, les références couvrent 836 des 854 actions de personnage et 2 992 des 3 002 impacts. Les dénominateurs comptent les occurrences, y compris les gestes répétés. Les transitions sans action et les Échos ont un suivi distinct. Les 18 durées manquantes concernent le temps occupé par une sortie. Connaître l’instant du dernier impact ne suffit pas à connaître le moment du changement. Les dix impacts encore estimés concernent Calcharo, Carlotta, Chixia, Lingyang, Luuk Herssen, Yangyang Xuanling et Zani. Les Échos ont 73 fenêtres publiées sur 74 et 195 impacts documentés sur 215. La transformation Lampylumen Myriad reste à mesurer.

| Référence | Utilisation et limite |
|---|---|
| [WuwaLAB](https://wuwalab.com/characters/verina/) et [I.R.I.S.](https://iriscalcs.moe/) | Animations et impacts associés à l’identifiant d’action, à sa variante et au nombre de coups. Le détail de chaque geste renvoie à la fiche utilisée. |
| [WuWaSim](https://github.com/Philipp-DI/WuWaSim/blob/cc34d74dd0099267d037d027acca9d37efb9ce01/data/actionable-times.json) | Durées de gestes et repères d’action compatibles. Une durée seule ne date pas les coups. |
| [WuWa Calc](https://github.com/jjc-astra/wuwa-calc-data/tree/241dde8831126efaa4efbaf1d49afd394370dded/data) | Échos et 96 simulations de trios. Le comparatif conserve les durées, présences et alertes de la source. Une équipe identique peut jouer une rotation différente. |
| [Prydwen](https://www.prydwen.gg/wuthering-waves/characters/) | Durées totales de référence pour les variantes concernées. Le réglage de durée est explicite et distinct du chronométrage par geste. |

Les données de ces sources sont des références communautaires. Un contrôle de parité valide la cohérence interne des calculateurs. Il ne chiffre pas l’erreur par rapport au jeu.

## Régénérer les données

Depuis la racine du dépôt, avec Node 22.19 ou 24 LTS et le verrou npm versionné, exécuter les commandes suivantes.

```bash
npm ci --ignore-scripts
npm run ui-data:generate
npm run lab:report
npm run lint
npm run typecheck
npm test
npm run build
npm run build:cloudflare
npm exec --offline wrangler -- deploy --dry-run
```

`npm run lab:audit` limite le contrôle aux scénarios de référence. Les options `-- --pairs` et `-- --gear` activent respectivement les 3 080 paires ordonnées avec le second membre à S0 puis S6 et les 14 548 essais d’équipement à statistiques finales fixes. Les 503 cas admissibles couvrent les variantes et séquences compatibles. Le contrôle solo contre équipe d’un seul membre compare les dégâts, la durée, les soins et les boucliers sur les deux chronomètres.

`npm run lab:report` active les deux options, écrit le détail dans `.tmp/audit-lab.json`, puis projette dans `src/data/combat-audit.json` les résultats nécessaires au site. Examiner le diff et les cas limites avant de publier. Les tableaux de référence sont indépendants des données des utilisateurs.

Les chronos communautaires sont versionnés à part. Pour les reproduire à partir d’une copie locale de la révision de WuWa Calc citée ci-dessus, utiliser `node scripts/project-team-clocks.mjs /chemin/vers/wuwa-calc-data`. Le script lit les nombres issus des fichiers JSON et contrôle la somme des présences et des attentes. Ne pas exécuter de code contenu dans des descriptions ou des fichiers de jeu.

## Sauvegarde et publication

La Box, les brouillons, les relevés et les équipes nommées sont propres au navigateur et à l’origine du site. Une adresse de prévisualisation a son propre stockage. Exporter une copie depuis l’adresse de départ et examiner l’aperçu d’importation avant de la restaurer ailleurs. Le fichier personnel ne doit pas être ajouté au dépôt.

Vérifier la CI du commit exact de la branche et la prévisualisation Cloudflare sur ordinateur et mobile. Conserver la règle de [validation visuelle avant fusion](handoff-v4-precise-dps.md). Après la fusion, contrôler que le Worker de production sert bien la version attendue.
