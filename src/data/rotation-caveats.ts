/** Scope of the proposed rotations. These are shown at the point of use,
 * independently from the raw in-game descriptions in the catalogue. */
export const rotationCaveats: Readonly<Record<string, string>> = {
  aemeath:
    "Finale requiert trois contributeurs en Tune Rupture ou deux en Fusion Burst. À S3, un seul suffit. En Fusion, le moteur suppose Stardust Resonance sur les deux Seraphic Duet et rétablit un cumul dès que la cible tombe à zéro.",
  calcharo:
    "Phantom Etching donne immédiatement cinq charges. Avec le chrono du défi et deux séries de Hounds Roar, la troisième attaque Death Messenger commence à 10,73 s sur 11 s. En cas de retard, compare avec la variante à deux attaques.",
  augusta:
    "Le départ suppose Crown of Wills préparé hors combat. Les neuf frappes Sunborne et Everbright Protector forment une seule animation. Une interruption change le résultat.",
  brant:
    "Vérifie la recharge et la disponibilité de Returned from Ashes. À S6, les dégâts secondaires sont regroupés avec la frappe principale pour le calcul des effets par coup.",
  cantarella:
    "Le scénario fixe le passage en Mirage et les attaques Phantom Sting. Les réactions à une esquive ou à une interruption ne sont pas garanties.",
  carlotta:
    "Le bonus de barre pleine part d’Imminent Oblivion. L’enchaînement suppose la préparation de cette attaque et la réussite des tirs Death Knell.",
  cartethyia:
    "L’Érosion suit les poses alliées et les dépenses de Fleurdelys. Après le plongeon à trois ombres, la première frappe de Fleurdelys sert de repère pour le changement de forme et le plafond S2. Le coup final suppose 120 de Conviction.",
  changli:
    "True Sight et Flaming Sacrifice supposent un enchaînement réussi. Chaque variante de True Sight n’a pas les mêmes fenêtres de bonus.",
  ciaccona:
    "Le modèle suppose le maintien du concert par le sylphe jusqu’au retour sur le terrain. Le choix des notes et les frappes périodiques du récital restent à confirmer.",
  chisa:
    "Sawring Blitz 2 comprend huit coups puis dix coups supplémentaires en maintenant l’attaque. Une interruption change le résultat. Cette rotation suppose un anneau plein.",
  verina:
    "La marque de photosynthèse doit être appliquée avant les attaques coordonnées. Le déclenchement S6 est indépendant. Surveille la recharge nécessaire au deuxième passage.",
  phrolova:
    "Les variantes distinguent ouverture, boucle et type de cible. La portée d’Hécate et le nombre d’ennemis touchés en zone ne sont pas simulés.",
  denia:
    "Erosion Field suppose que la cible reste dans la zone. Le premier impact arrive à l’image 158 de Final Act en Breakdown. Le champ continue après le relais, toutes les 4 s ou 3 s dès S4. En solo, seuls les coups avant la fin du chrono comptent.",
  lynae:
    "Spectral Analysis exige le mode Tune Rupture et le passage de la cible à Interfered après un Tune Break. La sortie comprend 22 impacts. Le maintien de la forme à S6 peut modifier le passage suivant.",
  mornye:
    "À S0, Interfered Marker dépend d’un Tune Break sur cible marquée. À S1, l’application est immédiate et dure 20 s. Le bonus de dégâts dépend de la recharge de Mornye et plafonne à 40 %.",
  qiuyuan:
    "La variante DPS ajoute un second cycle de Forte à partir de S3. Les délais des dégâts d’Outro peuvent dépasser la présence du personnage sur le terrain.",
  jinhsi:
    "La boucle solo suppose 50 charges. En équipe, les dégâts élémentaires et coordonnés alimentent l’Incandescence. Unison conserve le Concerto. Le départ S2 suppose 4 s hors combat.",
  galbrena:
    "Le choix et le moment de l’Écho influencent Afterflame. Les derniers impacts de Hellfire Absolution peuvent arriver pendant l’action suivante.",
  iuno: "Le rôle DPS et le rôle hybride utilisent des enchaînements distincts. Vérifie la transmission de l’amplification au bon allié et sa durée après un changement.",
  shorekeeper:
    "Discernment suppose deux Intros alliées dans le champ. Les bonus CRIT dépendent de la recharge de Shorekeeper. La séquence et l’Écho peuvent donc influer sur les dégâts des deux alliés.",
  hiyuki:
    "Glacio Bite suit les cumuls de l’équipe, avec des dégâts calculés au plafond de la cible. La préparation des trois Iai suppose une jauge de Frostheart pleine après les deux compétences. Ce point de contrôle est propre aux deux rotations proposées.",
  sanhua:
    "Seules les structures encore présentes explosent. Le scénario suppose que Detonate les touche toutes et situe leurs impacts aux images 62 et 75 du geste. Sans détonation volontaire, leur explosion à expiration demande S5.",
  baizhi:
    "Le résultat dépend des charges de Concentration et des entités de Momentary Union. Les soins indiqués ne tiennent pas compte des PV déjà remplis.",
  lingyang:
    "L’enchaînement aérien exige la forme Striding Lion. Le maintien en l’air, la distance de la cible et la sortie de forme peuvent modifier le nombre de coups.",
  zhezhi:
    "Les attaques d’Inklit Spirit exigent des frappes alliées suffisamment espacées. Les déplacements et la présence effective des grues ne sont pas vérifiés.",
  youhu:
    "Le modèle utilise un tirage donné de curiosités. Une autre combinaison modifie les effets de Poetic Essence. L’Outro bénéficie surtout aux attaques coordonnées.",
  lucilla:
    "La rotation suppose une mise au point parfaite. Phantom Frame et Spotlight forment une seule animation. Réussir l’Intro puis Spotlight prépare les trois photos nécessaires.",
  suisui:
    "La rotation suit la posture Drizzle après la Libération. Les fenêtres des autres postures et le changement de cible restent à vérifier.",
  chixia:
    "La rafale regroupe trente balles avant Boom Boom. La quantité réellement tirée, le maintien de l’appui et les PV de la cible conditionnent le résultat.",
  encore:
    "La fenêtre de Cosmos Rave suppose une cible à portée. Le bonus lié aux PV utilise le pourcentage choisi au départ et la sortie de zone peut réduire les dégâts d’Outro.",
  mortefi:
    "Le nombre de Marcato dépend du type des attaques alliées et du délai entre les déclenchements. La durée de Burning Rhapsody change avec les séquences.",
  lupa: "Le nombre de personnages Fusion et l’ordre des entrées modifient les avantages de meute. Les coups du final supposent une cible à portée.",
  yinlin:
    "Le passage de Sinner’s Mark à Punishment Mark et le délai des attaques coordonnées sont suivis sur une seule cible. Les dégâts partagés entre plusieurs ennemis sont exclus.",
  yuanwu:
    "Thunder Wedge suppose que l’ennemi reste dans la zone. La pose et le déplacement du pilier, le temps de présence et la posture changent les frappes disponibles.",
  "xiangli-yao":
    "Le scénario suppose les ressources de Law of Reigns et la réussite des attaques Pivot Impale. Les matrices de S1 sont regroupées dans la contribution de l’action.",
  buling:
    "Le scénario utilise Twin Mountains et les déclenchements du champ. L’alternative Twin Thunders et l’interruption d’une incantation peuvent modifier les soins.",
  rebecca:
    "Les applications de Hack alimentent les bonus de chaque membre. Overlimit gagne 0,5 % toutes les 0,2 s et commence à 35 % pour Lucy. La mitrailleuse enchaîne 5, 7 puis 9 tirs avec les deux améliorations. La cadence de la tourelle reste à vérifier.",
  "rover-electro":
    "La variante Apex combine plusieurs attributs. Electro Flare frappe toutes les 5 s. Le calcul arrondit les cumuls restants à l’entier inférieur. Electro Rage reste à mesurer.",
  yangyang:
    "La libération des plumes suppose les charges préparées. Les dégâts du vortex dépendent du maintien de la cible dans sa zone.",
  aalto:
    "Les six balles de Shift Trick arrivent après le geste. Les tirs supposent le passage à travers la porte. La provocation de l’avatar reste conditionnelle, en particulier face à un boss.",
  jiyan:
    "L’Introduction finance le final. Deux séries de Lance of Qingloong durent 9,13 s. Le deuxième Windqueller commence à 9,95 s sur 10 s de Qingloong. Vérifie le bonus de 20 % si tu marques une pause.",
  jianxin:
    "Après une parade réussie, le champ produit quinze impacts puis explose. Le maintien complet de Chi Spiral englobe 19 coups continus et trois paliers. Une interruption change le bouclier final.",
  "rover-aero":
    "Le scénario vise une cible unique. La conversion des états négatifs et la durée d’Érosion dépendent de l’ordre des autres membres.",
  sigrika:
    "Learn My True Name suppose les ressources Soliskin préparées. Les conditions des attaques d’Écho et de Runic Outburst ne sont pas toutes déduites par le moteur.",
  "rover-spectro":
    "La rotation suppose Resonating Spin disponible. Chacun de ses deux coups applique un cumul. Shimmer empêche la perte périodique des cumuls pendant 9 s à partir du premier coup.",
  lumi: "La séquence alterne Yellow Light et Red Light. Le maintien du tir, les charges disponibles et le moment du changement modifient les transitions.",
  phoebe:
    "Absolution et Confession n’ont pas la même fonction. La présence de Spectro Frazzle conditionne plusieurs bonus. Les applications alliées dépendent de la composition.",
  zani: "Heliacal Ember convertit les cumuls alliés et chaque lot dure 6 s. Le scénario suppose 50 Blazes à Rekindle. La répartition des coups des trois Heavy Slash reste estimée.",
  "luuk-herssen":
    "La chaîne d’exécutions et les bonus de Rupture supposent les déclenchements correspondants. Une cible hors de portée change la frappe finale.",
  lucy: "Payload, Deadlock et Multi-threading appliquent Hack. Le modèle retient une fenêtre de 25 s pour Shifting. Les interruptions et le passage en Interfered restent à vérifier.",
  taoqi:
    "Les contres supposent Rocksteady Shield et la réussite des parades. Les dégâts absorbés, la rupture et le remplacement des boucliers ne sont pas simulés.",
  danjin:
    "Les conditions de PV restent fixées à la valeur choisie. Le coût en vie et les soins ne déplacent pas automatiquement ce seuil durant la rotation.",
  camellya:
    "Le maintien de Blazing Waltz prépare Ephemeral. Le suivi d’énergie en équipe vérifie le Concerto. À S6, la variante Perennial exige une deuxième jauge pleine en moins de 15 s.",
  "rover-havoc":
    "Le passage en Dark Surge suppose assez de ressources. Les dégâts persistants de l’Outro supposent une cible qui reste dans la zone.",
  roccia:
    "Le modèle retient la réussite des trois frappes de Real Fantasy. Une parade manquée ou une cible déplacée réduit le nombre réel de coups.",
  "yangyang-xuanling":
    "L’ordre Azure puis Feather conditionne les effets de posture. Le suivi d’Havoc Bane porte sur la cible étudiée et ne simule pas la propagation entre ennemis.",
};
