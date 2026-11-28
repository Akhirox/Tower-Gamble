# ROADMAP — « Tower Gambler »

> Tower Defense roguelite en **3D low-poly** dans un univers fantasy (orcs, trolls, gobelins), inspiré de **Rogue Tower** (map procédurale à base de tuiles qui s'étend, relief, boucle roguelite) et de **Bloons TD 6** (profondeur des tours, chemins d'upgrade), avec une **couche de gambling** au cœur du gameplay.
> Aucun argent réel, aucune microtransaction : le gambling est 100 % in-game.

**Objectif de cette version : un prototype jouable** qui valide le fun de la boucle "défendre → parier → forger → risquer".

---

## 0. Comment utiliser ce document avec Claude Code

1. Place ce fichier à la racine du projet.
2. Travaille **une phase à la fois** : *« Lis ROADMAP.md et implémente uniquement la Phase N. Respecte les conventions de la section 2. Quand c'est fini, vérifie les critères "Terminé quand". »*
3. À la fin de chaque phase : lance le jeu, joue 5 minutes, puis fais un commit Git (`git commit -m "Phase N: ..."`).
4. Si une valeur d'équilibrage te semble mauvaise, modifie-la dans `src/data/` et pas dans le code.
5. Coche les cases `[ ]` au fur et à mesure (ou demande à Claude Code de le faire).

---

## 1. Vision et piliers

| Pilier | Ce que ça veut dire concrètement |
|---|---|
| **Le risque est un choix** | Le hasard porte sur les *récompenses* et les *options*, pas sur la défense de base. Une tour ne rate jamais ses tirs au hasard. On perd parce qu'on a trop parié, pas à cause d'un mauvais tirage subi. |
| **La chance se manipule** | Le joueur peut influencer les probabilités (reliques, pitié, protections). Les pourcentages sont **toujours affichés**. |
| **Chaque pari se ressent** | Feedback visuel et sonore fort sur chaque tirage : suspense, quasi-victoire, explosion de pièces. |
| **Run court, envie de rejouer** | Une partie dure environ 20 à 25 minutes, et chaque run est différent (chemin procédural, cartes, loot). |

### Boucle de jeu d'une vague
```
Préparation (construire / améliorer / FORGER)
   → Choisir un PARI de performance (optionnel)
   → Machine à sous (optionnelle)
   → Vague (les ennemis arrivent, le Trésorier gobelin apparaît peut-être)
   → Résolution des paris + récompenses
   → Toutes les 2 vagues : EXPANSION — le joueur choisit 1 tuile parmi 3 et la pose au bout d'un chemin
   → Toutes les 4 vagues : choix d'une carte parmi 3 (tours, reliques, bonus)
```

---

## 2. Stack technique et conventions

- **Langage** : TypeScript (mode `strict`)
- **Rendu 3D** : Three.js (dernière version stable), sans framework de jeu par-dessus
- **UI / HUD** : HTML + CSS en overlay au-dessus du canvas (plus simple que de l'UI dans la scène 3D). Pas de framework obligatoire ; Preact est accepté si l'UI grossit.
- **Build** : Vite
- **Tests** : Vitest (pour la logique pure : RNG, génération de map, économie, forge, paris, vagues)
- **Lint/format** : ESLint + Prettier
- **Graphismes du prototype** : low-poly "voxel" fait uniquement avec des primitives Three.js (`BoxGeometry`, `CylinderGeometry`, `ConeGeometry`) et des couleurs unies (`MeshLambertMaterial` ou `MeshToonMaterial`). Pas de modèles importés. Assets réels plus tard (par ex. packs CC0 de Kenney.nl en glTF).
- **Sons du prototype** : sons générés (jsfxr / sfxr) ou WebAudio simple.

### Règles spécifiques à la 3D
- **Performances** : le terrain est rendu avec des `InstancedMesh` (un par type de bloc : herbe, chemin, roche…), jamais un mesh par cube. Les projectiles et les effets utilisent un **pool d'objets**.
- **Caméra** : vue isométrique en perspective, inclinaison fixe d'environ 50°. Déplacement avec WASD/ZQSD et en faisant glisser la souris, zoom à la molette (entre un minimum et un maximum), rotation par pas de 90° avec Q/E (ou A/E en AZERTY), touche `C` pour recentrer sur le château. Les déplacements sont lissés.
- **Sélection** : clic sur les cases par raycasting sur le terrain, avec un highlight de la case survolée.
- **Lumière** : une `DirectionalLight` avec ombres (shadow map limitée à la zone visible), une `HemisphereLight` pour l'ambiance, et un fond de couleur unie (bleu-gris comme Rogue Tower).
- La logique travaille en **coordonnées de grille** (`x, z` entiers et hauteur `h`). Seule la couche `render/` convertit en coordonnées 3D monde.

### Règles d'architecture (importantes pour le vibecoding)
1. **Logique séparée du rendu** : toute la logique de jeu (map, économie, combat, forge, paris, loot) vit dans `src/core/` en TypeScript pur, **sans import Three.js**. La couche `render/` ne fait qu'afficher l'état et transmettre les inputs. Ça permet de tester et de simuler.
2. **Data-driven** : toutes les stats (tours, ennemis, cotes, probabilités, prix) sont dans `src/data/*.ts`, des objets typés. Aucun nombre magique dans la logique.
3. **RNG seedé** : un générateur seedé (par ex. `mulberry32`) avec **des flux séparés** : `rng.map`, `rng.waves`, `rng.gamble`, `rng.loot`. Un même seed reproduit le même run.
4. **Bus d'événements** : la logique émet des événements (`enemyKilled`, `forgeResult`, `betResolved`, `treasureDropped`…) que l'UI et l'audio écoutent.
5. **Mode debug** (touche `F1`) : affiche le seed, les FPS, et permet de forcer les résultats (forge réussie/ratée, spawn du Trésorier, gain/perte de pari), plus or infini.

### Arborescence proposée
```
src/
  main.ts
  core/            # logique pure, testée
    rng.ts
    events.ts
    economy.ts
    combat/        # ciblage, dégâts, armure, projectiles (logique)
    towers.ts
    enemies.ts
    waves.ts
    map/           # génération procédurale par tuiles
      tileTemplates.ts   # gabarits de chemins à l'intérieur d'une tuile
      tile.ts            # tuile = 7x7 cases, rotation, sorties
      worldMap.ts        # grille de tuiles, pose, validation, arbre des chemins
      terrain.ts         # hauteurs et décor des cases hors chemin
      tileDeck.ts        # tirage des 3 tuiles proposées, raretés
    forge.ts
    bets.ts
    slots.ts
    loot.ts
    relics.ts
    runState.ts
    gameLoop.ts    # tick à pas fixe (par ex. 60 Hz), indépendant du framerate
  data/            # valeurs d'équilibrage
    towers.ts  enemies.ts  waves.ts  tiles.ts  forge.ts  bets.ts  slots.ts  loot.ts  relics.ts  cards.ts
  render/          # Three.js uniquement
    renderer.ts  camera.ts  lights.ts
    terrainView.ts   # InstancedMesh des cubes, animation d'apparition des tuiles
    towerViews.ts  enemyViews.ts  projectileViews.ts  fx.ts
    picking.ts       # raycasting souris → case de grille
  ui/              # HTML/CSS : HUD, panneaux, popups, animations de tirage
  audio/
tests/
```

---

## 3. Spécification de game design (valeurs de départ, à équilibrer)

### 3.1 Map procédurale par tuiles (inspiré de Rogue Tower)

**Principe** : le monde est une grille de **tuiles** (chunks). Chaque tuile fait **7 × 7 cases** et contient un morceau de chemin. Les tuiles se connectent par les bords : un chemin qui sort d'une tuile entre dans la suivante. La map grandit au fil de la partie et n'est jamais la même deux fois (seed).

**Départ**
- La partie commence avec la **tuile Château** au centre (le château, 20 PV, au milieu de la tuile) et **1 seule sortie** de chemin.
- Une première tuile Ligne droite y est déjà connectée, pour que la vague 1 ait un chemin d'environ 10 cases.

**Anatomie d'une tuile**
- 1 **entrée** (le bord par lequel elle se connecte au chemin existant, côté château) et **0 à 3 sorties** sur les autres bords. Entrées et sorties sont toujours **au milieu du bord** (case 3 sur 0–6), ce qui garantit que toutes les tuiles s'emboîtent.
- Les cases de chemin à l'intérieur suivent un **gabarit** (`tileTemplates.ts`) dessiné à la main sous forme d'ASCII, puis tourné (0/90/180/270°) et éventuellement mis en miroir. Prévoir 3 à 5 gabarits par type pour la variété. Exemple :
  ```
  ...#...      # = chemin, . = terrain
  ...#...      entrée en bas, sortie en haut,
  ...###.      avec un petit zigzag
  .....#.
  ...###.
  ...#...
  ...#...
  ```
- Les cases hors chemin reçoivent une **hauteur** de 0 à 3 (bruit simple ou valeur aléatoire lissée, seedé). Les cases de chemin sont à hauteur 0, en sable. Le reste est en herbe, avec de la roche à partir de la hauteur 3.
- Décor aléatoire non bloquant ou bloquant : arbres, rochers, pierres tombales (une case bloquée ne peut pas accueillir de tour).

**Types de tuiles**

| Type | Sorties | Effet |
|---|---|---|
| Ligne droite | 1 | Allonge le chemin |
| Virage | 1 | Allonge le chemin et change de direction |
| Serpent | 1 | Chemin très sinueux (beaucoup de cases de chemin, donc plus de temps de tir) |
| Fourche | 2 | **+1 point d'apparition** d'ennemis. Plus dur, mais plus d'espace |
| Carrefour | 3 | **+2 points d'apparition**. Très risqué, rare |

**Points d'apparition et trajet des ennemis**
- Chaque **sortie ouverte** (non connectée à une autre tuile) est un **point d'apparition** : un portail orc s'y affiche. Quand une tuile est posée sur une sortie, le portail recule à la nouvelle extrémité.
- Les ennemis d'une vague sont **répartis entre tous les portails** ouverts.
- Comme les tuiles forment un **arbre** (jamais de boucle), chaque case de chemin connaît sa case suivante vers le château. Il n'y a **pas besoin de pathfinding** : les ennemis suivent simplement la chaîne de « case suivante ».

**Expansion (choisie par le joueur)**
- **Toutes les 2 vagues**, pendant la préparation, le jeu tire **3 tuiles** dans le deck (`tileDeck.ts`) et les présente comme des cartes, avec un aperçu miniature.
- Le joueur en choisit une, puis **choisit sur quelle sortie ouverte la poser**. S'il y a plusieurs orientations valides, il les fait défiler avec `R`. Un fantôme semi-transparent montre la tuile avant de valider.
- **Règle de validité** : la tuile ne doit chevaucher aucune tuile existante, et chacune de ses sorties doit donner sur un emplacement libre. Les orientations invalides ne sont pas proposées. Si une sortie n'a plus aucune tuile possible, elle devient un **cul-de-sac** : le portail reste à cet endroit pour le reste de la partie.
- **Relancer** les 3 tuiles coûte de l'or : 30, puis 60, puis 120 (le prix double à chaque relance pendant la même préparation).
- **Animation** : les cubes de la nouvelle tuile montent du sol en vague (environ 0,6 s), avec un léger rebond et un nuage de poussière.

**Relief**
- Une tour posée sur une case de hauteur *h* gagne **+10 % de portée par niveau de hauteur** (comme dans Rogue Tower). C'est indiqué dans l'aperçu de portée.
- Les tours se posent sur n'importe quelle case libre, hors chemin et hors décor bloquant.

**Caractéristiques spéciales des tuiles** (posées sur certaines cases à la génération)

| Caractéristique | Effet |
|---|---|
| Filon d'or | On peut y construire une **Mine** (150 or) qui rapporte 25 or par vague, améliorable aux niveaux 2 et 3 (Phase 11) |
| Source de mana | On peut y construire un **Extracteur** (125 or) qui produit du mana pour les tours magiques (Phase 12) |
| Autel de forge | Les tours à 2 cases ou moins ont **+10 %** de réussite à la forge |
| Ruines | Contient un **coffre** à ouvrir une seule fois (table de loot §3.7) |
| Promontoire | Case de hauteur 4 : +40 % de portée |

**Raretés et tuiles de gambling**
- Chaque tuile tirée a une rareté : **Commune** (60 %), **Peu commune** (28 %, une caractéristique spéciale), **Rare** (10 %, deux caractéristiques ou un Carrefour), **Légendaire** (2 %, par ex. une tuile Serpent avec Autel de forge et Filon d'or).
- **🎲 Tuile Mystère** (8 % des tirages) : elle est face cachée. Son type et ses caractéristiques ne sont révélés qu'une fois posée, avec une animation de retournement. Elle a deux fois plus de chances d'être Rare ou Légendaire, mais peut aussi se révéler Carrefour ou Maudite.
- **💀 Tuile Maudite** : le portail de cette branche envoie **+50 % d'ennemis**, mais tout l'or gagné sur cette branche est **doublé** et le Trésorier gobelin y apparaît en priorité. Elle est visible grâce à une lumière violette et à du brouillard.

**Ce qui doit être testé** (`tests/map.test.ts`)
- Toutes les rotations des gabarits gardent leurs entrées et sorties au milieu des bords.
- Après 50 expansions aléatoires avec 100 seeds différents : aucune tuile ne se chevauche, chaque case de chemin a un chemin valide jusqu'au château, et le graphe ne contient aucune boucle.
- Un même seed avec les mêmes choix produit exactement la même map.

### 3.2 Ennemis

| Ennemi | PV | Vitesse (cases/s) | Armure | Dégâts au château | Or | Spécial |
|---|---|---|---|---|---|---|
| Gobelin | 30 | 1.2 | 0 | 1 | 3 | — |
| Loup gobelin | 50 | 2.0 | 0 | 1 | 5 | Rapide |
| Orc guerrier | 90 | 0.8 | 3 | 2 | 6 | Armure |
| Chaman orc | 70 | 0.9 | 0 | 2 | 8 | Soigne de 5 PV/s les ennemis à moins de 2 cases |
| Troll | 400 | 0.5 | 5 | 5 | 20 | Régénère 2 % de ses PV max par seconde |
| **Chef de guerre orc** (boss) | 3000 | 0.4 | 8 | 20 | 150 | Vagues 10 et 20. Enrage à 50 % de PV (+50 % de vitesse) |
| **Trésorier gobelin** (rare) | 180 | 2.5 | 0 | 0 | 0 | Voir §3.7 |

- **Mise à l'échelle** : PV × (1 + 0,12 × (vague − 1)).
- **Armure** : réduit chaque coup **physique** d'une valeur fixe (minimum 1 dégât). Les dégâts **magiques** ignorent l'armure.

### 3.3 Génération des vagues
- Un run du prototype dure **20 vagues**. On gagne en survivant à la vague 20.
- **Budget** de la vague = 20 + 12 × numéro de vague.
- **Coût** de chaque ennemi : Gobelin 1, Loup 2, Orc 3, Chaman 4, Troll 10.
- Introduction progressive : Loups dès la vague 2, Orcs dès la 3, Chamans dès la 5, Trolls dès la 6.
- Les ennemis arrivent en groupes (par ex. 5 gobelins puis 2 orcs) avec un intervalle de 0,4 à 0,8 s, **répartis entre les portails ouverts**. Le budget de la vague est multiplié par 1 + 0,15 × (nombre de portails − 1), pour que les fourches restent un vrai risque.
- Le boss apparaît seul à la fin des vagues 10 et 20.
- Le bouton **« Lancer la vague »** permet de lancer la vague en avance, avec un bonus d'or de +10 %. Une option **vitesse ×2** est disponible.

### 3.4 Tours (style BTD6 simplifié)

**Règle d'upgrade** : chaque tour a **2 voies × 3 niveaux**. Une seule voie peut monter au niveau 3, l'autre est limitée au niveau 1. **Revente** : 70 % de l'or investi.

| Tour | Coût | Dégâts | Cadence (tirs/s) | Portée (cases) | Type | Débloquée |
|---|---|---|---|---|---|---|
| **Arbalète** | 100 | 8 | 1.2 | 3.5 | Physique, cible unique | Au choix (Phase 10) |
| **Canon** | 200 | 25 (zone, rayon de 1 case) | 0.5 | 3 | Physique, zone, 10 % d'étourdir 0,6 s | Au choix |
| **Tour de Sorcier** | 250 | 18 | 0.8 | 3 | Magique, éclair qui rebondit sur 3 cibles (−30 % de dégâts par rebond) | Au choix |
| **Tour de glace** | 125 | 4 (petite zone 0,6) | 1 | 3 | Ralentit de 30 % pendant 2 s | Au choix |
| **Tour de feu** | 175 | 4 + brûlure 10/s pendant 3 s | 0.6 | 3 | Brûlure (ignore l'armure, bloque la régénération) | Au choix |
| **Tour de poison** | 175 | 6/s à tous les ennemis du nuage | — | 2 | Poison (ignore l'armure), soins reçus −50 % | Au choix |
| **Caserne** | 150 | 7 par coup d'épée (2 soldats) | 1 | 2,5 (ralliement) | Physique, blocage au corps à corps | Au choix (Phase 14) |

> Depuis la Phase 10 : 3 tours au choix au départ, les autres s'achètent pendant la partie (200 or, +100 à chaque déblocage).

**Voies d'upgrade** (coûts : niveau 1 = 60 % du prix de la tour, niveau 2 = 120 %, niveau 3 = 250 %) :

- **Arbalète**
  - A « Carreaux lourds » : +dégâts, perce l'armure (−2 / −4 / ignore), au niveau 3 un carreau traverse 3 ennemis.
  - B « Tir en rafale » : +30 % / +60 % de cadence, au niveau 3 tire 3 carreaux en éventail.
- **Canon**
  - A « Mortier » : +portée et +rayon, au niveau 3 peut viser n'importe où sur la carte (ciblage manuel).
  - B « Éclats » (Phase 10, remplace les boulets incendiaires) : −2 / −3 / −5 d'armure pendant 3 s aux ennemis touchés (+8 / +15 dégâts aux niveaux 2 et 3, 30 % d'étourdir au niveau 3).
- **Tour de Sorcier**
  - A « Tempête » : 4 / 5 / 7 rebonds.
  - B « Haute tension » (Phase 10, remplace la foudre paralysante) : +25 % / +40 % / +60 % de cadence, +6 / +16 dégâts aux niveaux 2 et 3.
- **Tour de glace** : A « Givre » ralentit de 40 / 50 / 55 % (3 s dès le niveau 2, zone plus large au niveau 3) · B « Gel » 8 / 14 / 22 % de chances de geler net 1 s.
- **Tour de feu** : A « Brasier » brûlure 14 / 20 / 32 par seconde (4 s dès le niveau 2) · B « Gerbe de feu » +25 % de cadence, puis enflamme les voisins de la cible, puis 2 boules de feu.
- **Caserne** : A « Garnison » 3 / 3 (+50 PV) / 4 soldats (+120 PV, réapparition −30 %) · B « Vétérans » +5 / +12 / +25 dégâts, +2 / +4 / +7 armure (+40 / +100 PV, réapparition −40 % au niveau 3).
- **Tour de poison** : A « Nuage toxique » +0,5 / +1 / +1,5 de portée (+3 / +8 dégâts/s) · B « Venin » +4 / +9 / +18 dégâts/s, soins reçus −75 % puis −100 %.

**Ciblage** (au choix, comme dans BTD6) : Premier, Dernier, Plus fort, Plus proche.

### 3.5 Économie
- Or de départ : **250**.
- Or gagné sur chaque ennemi tué (voir tableau), plus un bonus de fin de vague de **50 + 10 × numéro de vague**.
- Deuxième ressource : les **Jetons de forge** (rares, obtenus via le loot et la machine à sous).

### 3.6 🎲 FORGE DE BONUS (gambling n°1)
> Version révisée après playtest (Phase 4b). L'ancienne forge (« améliorer à moitié prix avec un risque ») n'offrait pas de vraie décision : c'était juste une réduction. La forge est maintenant un système **à part**, à côté des améliorations classiques.

- **Améliorations classiques** (inchangées, §3.4) : 2 voies × 3 niveaux, prix fixe, réussite garantie. Elles donnent aux tours leurs capacités (perçage, brûlure, rebonds…). C'est l'option sûre.
- **Forge** : chaque tour a **4 emplacements de bonus**, que l'on « roll » indépendamment les uns des autres :

| Palier | Chance de base | Dégâts | Cadence | Critique | Portée |
|---|---|---|---|---|---|
| Commun | 50 % | +5 % | +5 % | 3 % | +5 % |
| Peu commun | 28 % | +10 % | +8 % | 6 % | +10 % |
| Rare | 15 % | +16 % | +12 % | 10 % | +15 % |
| Épique | 6 % | +24 % | +18 % | 15 % | +20 % |
| Légendaire | 1 % | +35 % | +25 % | 20 % | +30 % |

- **Critique** : chaque coup a cette chance d'infliger **double dégâts**. C'est un bonus uniquement : une tour ne rate toujours jamais.
- **Le meilleur est gardé automatiquement** : après un roll, le joueur voit le nouveau palier à côté de l'actuel. S'il est meilleur, il remplace l'ancien ; sinon l'ancien reste (retour de playtest : « garder / jeter » n'avait aucun intérêt). On ne perd jamais un bon bonus, seulement de l'or.
- **Coût** : un roll coûte **30 % du prix de la tour**, puis **×1,5 à chaque nouveau roll sur le même emplacement** (arrondi à 5). Viser le Légendaire partout reste possible, mais coûte cher.
- **Chance** : chaque point de chance multiplie par 1,5 les poids des paliers Rare, Épique et Légendaire. Le tableau des probabilités affiché tient compte de la chance. Sources de chance :
  - **Autel de forge** (caractéristique de tuile) : +1 pour une tour à 2 cases ou moins ;
  - **Fer à cheval** (relique) : +1 pour toutes les tours.
- **Pitié** : après 5 rolls sur une tour sans obtenir Rare ou mieux, le roll suivant est au moins Rare. Le compteur est affiché.
- **Jeton de forge** : paie un roll à la place de l'or (le prix suivant n'augmente pas).
- **Pierre de fortune** (remplace la Pierre de protection) : utilisée sur un roll, elle garantit au moins le palier Rare.
- **Légendaire** : une tour qui obtient un palier Légendaire devient « Forgée ★ » (étoile dorée au-dessus d'elle).
- La forge est possible **à tout moment**, y compris pendant une vague.
- **UI** : un panneau « Forge » dans la fiche de la tour montre les 4 emplacements (palier actuel, prix du prochain roll). Un roll lance une courte roulette (environ 1,2 s) qui défile sur les paliers et s'arrête sur le résultat, avec son et éclat de la couleur du palier, puis le verdict (amélioré ou conservé) ; la fenêtre se ferme seule.

### 3.7 💰 TRÉSORIER GOBELIN (ennemi rare)
- À chaque vague dès la vague 2, il a **8 %** de chances d'apparaître (modifiable par les reliques), à un moment aléatoire de la vague.
- Il est rapide (2,5 cases/s), costaud (180 PV, mis à l'échelle), **ne fait pas de dégâts au château** s'il s'échappe : il s'enfuit simplement avec son trésor.
- Il a une aura dorée, laisse une traînée de pièces, déclenche un son de clochette et une annonce « 💰 Un Trésorier gobelin apparaît ! ».
- **S'il est tué**, il lâche un **coffre**. On clique dessus pour l'ouvrir (animation de roulette rapide sur les récompenses possibles) :

| Récompense | Probabilité |
|---|---|
| Or : 100 + 20 × numéro de vague | 45 % |
| 2 Jetons de forge | 25 % |
| Pierre de fortune | 12 % |
| Relique aléatoire | 15 % |
| **JACKPOT** : or × 5 + relique | 3 % |

### 3.8 🎯 PARIS DE PERFORMANCE (gambling n°2)
- Les paris sont disponibles dès la vague 3, pendant la préparation.
- Le jeu propose **3 paris tirés au hasard** dans le pool. Le joueur peut en prendre **1 au maximum** (2 avec une relique).
- **Mise** : 25 %, 50 % ou 100 % de l'or actuel. L'or misé est **bloqué** pendant la vague et ne peut pas servir à construire : c'est là qu'est la tension.
- **Si le pari est gagné**, le joueur récupère mise × cote. **S'il est perdu**, la mise est perdue.

| Pari | Condition | Cote |
|---|---|---|
| Sans fuite | Aucun ennemi n'atteint le château | ×1,35 |
| Blitz | La vague est terminée en moins de X secondes (X est calculé et affiché) | ×1,6 |
| Bâtisseur paresseux | Aucune construction ni amélioration pendant la vague | ×1,12 |
| Artilleur | Plus de 50 % des kills sont faits par des Canons | ×2,2 |
| Massacre | Tuer 6 ennemis en moins de 3 secondes | ×2,7 |
| Coup de grâce | Le Troll ou le boss est achevé par une Tour de Sorcier | ×3,0 |
| Chasseur de primes | Tuer le Trésorier gobelin s'il apparaît (pari annulé et remboursé s'il n'apparaît pas) | ×2,5 |

- Les cotes sont stockées dans `data/bets.ts`. Elles ont été ajustées avec le simulateur en Phase 9 (valeurs ci-dessus ; l'ancienne version était ×1,5 / ×2 / ×1,8 / ×2,2 / ×2,5 (10 kills) / ×2,5 / ×4).
- **UI** : pendant la vague, une jauge en haut de l'écran montre la progression du pari (par exemple le chrono pour Blitz). La résolution se fait avec un tampon « GAGNÉ » ou « PERDU » et une pluie de pièces.

### 3.9 🎰 MACHINE À SOUS FACULTATIVE (gambling n°3)
- C'est la **« Machine à sous »** du **Casino** (anciennement « Roue du Chaman », voir Casino en §4) : 3 rouleaux, accessibles pendant la préparation. **Elle est entièrement facultative.**
- **Coût d'un tirage** : 40 + 10 × numéro de vague, en or. Au maximum **2 tirages par préparation**.
- **Symboles** (avec leur poids sur chaque rouleau) : 🪙 Pièce (35), 🔨 Marteau (25), ⚡ Éclair (15), 💎 Gemme (10), 💀 Crâne (15).

| Combinaison | Gain |
|---|---|
| 3 × 🪙 | Or × 4 la mise |
| 3 × 🔨 | 3 Jetons de forge |
| 3 × ⚡ | Toutes les tours gagnent +25 % de cadence pendant la prochaine vague |
| 3 × 💎 | **Relique** et l'or misé est rendu |
| 3 × 💀 | **Malédiction** : la prochaine vague a +30 % d'ennemis, mais son or est doublé |
| 2 identiques (hors 💀) | Gain mineur : la mise remboursée × 1,2, ou 1 Jeton de forge pour 🔨 |
| Au moins un 💀 sans combo | Rien |

- Les rouleaux s'arrêtent **un par un**, et le 3e ralentit quand les deux premiers sont identiques : c'est l'effet de quasi-victoire.
- Viser une espérance de gain **légèrement négative en or**, mais positive en « fun » grâce aux Jetons, aux buffs et aux reliques. Il faut la vérifier avec la simulation de la Phase 9.

### 3.10 Cartes (choix roguelite, toutes les 4 vagues)
Toutes les 4 vagues, en plus de l'expansion de map, le joueur choisit **1 carte parmi 3** :
- Une **synergie** entre deux tours débloquées (Phase 10, remplace les cartes de déblocage), par ex. « Glace fragile » : les ennemis ralentis ou gelés subissent +20 % de dégâts des Canons.
- Une relique.
- +150 or.
- +3 PV au château.
- +1 Jeton de forge et 1 Pierre de fortune.
- Une amélioration globale : par ex. « Toutes les Arbalètes +10 % de portée ».

### 3.11 Reliques (pour manipuler la chance)
| Relique | Effet |
|---|---|
| Fer à cheval | +1 point de chance sur toutes les forges (meilleurs paliers plus fréquents) |
| Dé pipé | +0,25 à toutes les cotes de paris |
| Trèfle à 4 feuilles | Chance d'apparition du Trésorier × 2 |
| Boussole du cartographe | Les tuiles proposées ont +1 niveau de chance de rareté, et la première relance de tuiles est gratuite |
| Bourse percée | La première mise perdue de chaque vague est remboursée à 50 % |
| Œil du Chaman | Une relance gratuite d'un rouleau par préparation |
| Double mise | Permet de prendre 2 paris par vague |
| Enclume naine | Les rolls de forge ne donnent jamais le palier Commun |

### 3.12 🏕️ MÉTA-PROGRESSION : LE CAMP ET LES CRÂNES D'OR (entre les parties)
> Ajouté après playtest. Le gambling continue entre les parties, mais sans jamais d'argent réel : tout se gagne en jouant.

- **Crânes d'or 💀** : une deuxième monnaie, **gardée d'une partie à l'autre** (sauvegarde locale du navigateur). On en gagne à la fin de chaque partie, même perdue :

| Source | Crânes |
|---|---|
| Chaque vague terminée | 2 |
| Chaque boss tué | 10 |
| Victoire (vague 20) | 40 |
| Chaque Trésorier tué | 3 |
| Chaque pari gagné | 2 |

- **Le Camp** (bouton dans le menu principal) : on y dépense ses Crânes.
- **Coffre de guerre** (30 💀) : une roulette tire une rareté, puis un bonus permanent de cette rareté. Probabilités affichées : Commun 55 %, Rare 30 %, Épique 12 %, Légendaire 3 %. **Pitié** : un coffre au moins Épique après 6 coffres sans Épique ni Légendaire.
- **Bonus permanents** (plafonnés, pour que le gambling en partie garde son intérêt) :

| Rareté | Bonus | Effet par niveau | Niveau max |
|---|---|---|---|
| Commun | Trésor de guerre | +25 or de départ | 5 |
| Commun | Remparts renforcés | +2 PV au château | 5 |
| Rare | Réserve du forgeron | +1 Jeton de forge au départ | 3 |
| Rare | Bourse de pierres | +1 Pierre de fortune au départ | 2 |
| Rare | Cartographe | La première relance de tuiles de chaque préparation coûte 50 % de moins | 1 |
| Épique | Arsenal (ex-Artilleurs) | 4 tours au choix au départ au lieu de 3 | 1 |
| Épique | Cercle des bâtisseurs (ex-Cercle des mages) | Premier déblocage de tour de chaque partie à −50 % | 1 |
| Légendaire | Héritage | En début de partie, choisir 1 relique parmi 3 | 1 |
| Légendaire | Grand stratège | Les cartes proposent 4 choix au lieu de 3 | 1 |

- **Doublons** : un bonus déjà au niveau maximum est remplacé par des Crânes (la moitié du prix du coffre). Jamais de tirage « perdu ».
- **Option sûre** : chaque bonus peut aussi s'acheter directement, sans hasard, pour 2 × le prix du coffre par niveau (Commun), ×3 (Rare), ×4 (Épique), ×6 (Légendaire).

### 3.13 🗺️ BIOMES ET NIVEAUX DE MENACE
> Ajouté après playtest : il faut d'autres niveaux. Le choix retenu : 3 biomes séparés, chacun avec plusieurs niveaux de difficulté, débloqués en réussissant le précédent.

- **Une partie = un biome** (20 vagues, comme aujourd'hui). La carte reste générée par tuiles, mais chaque biome a son ambiance, ses tuiles spéciales, ses ennemis et son boss.
- Les tours, la forge, les paris, la machine à sous, les reliques et le Camp sont **les mêmes dans tous les biomes** : on change de défi, pas de règles.

| Biome | Ambiance | Tuiles spéciales | Nouveaux ennemis | Boss (vague 20) |
|---|---|---|---|---|
| 🌾 **Plaine des gobelins** (le niveau actuel) | Herbe, forêts | Arbres, filons d'or, ruines, autels | — (gobelins, loups, orcs, chamans, trolls) | Chef de guerre |
| 🐸 **Marais des trolls** | Eau sombre, brume, roseaux | **Tourbière** (case non constructible) · **Îlot** (une tour posée dessus gagne +15 % de portée) · **Nappe de brume** (−15 % de portée pour les tours dedans) | **Crapaud bondissant** (rapide, saute quelques cases de temps en temps) · **Troll des marais** (régénère beaucoup ; la brûlure empêche sa régénération) · **Sorcière des marais** (soigne ses voisins et leur donne un bouclier magique) | **Roi troll** : se régénère vite ; à sa mort, il se divise en 2 trolls des marais |
| 🏰 **Forteresse orque** | Roche noire, lave, palissades | **Rempart** (une tour posée dessus gagne +1 hauteur, donc plus de portée) · **Coulée de lave** (brûle les ennemis qui passent à côté) · **Forge orque** (comme un autel de forge, pour 1 tour) | **Orc à bouclier** (très blindé, sensible à la magie) · **Bélier** (lent et très résistant ; s'il atteint le château, il enlève 5 PV) · **Tambour de guerre** (accélère ses voisins de 25 %) | **Seigneur de guerre orc** : 2 phases ; à 50 % de PV, il appelle des renforts et devient plus rapide |

- Le premier boss (vague 10) reste le Chef de guerre dans tous les biomes, en version renforcée selon le biome.

**Niveaux de Menace** (la difficulté, dans chaque biome) :

| Menace | Ce qui s'ajoute (cumulatif) | Crânes d'or gagnés |
|---|---|---|
| 0 · Normal | — | ×1 |
| 1 | Ennemis +5 % de PV | ×1,25 |
| 2 | Ennemis +5 % de vitesse | ×1,5 |
| 3 | Château à 16 PV au lieu de 20 | ×1,75 |
| 4 | Tours et améliorations +5 % plus chères | ×2 |
| 5 | Ennemis encore +5 % de PV, boss +25 % de PV, et la vague 20 est une vague d'élite (+50 % d'ennemis) | ×2,5 |

- Les malus de Menace sont toujours affichés avant de lancer la partie. La Menace ne touche jamais aux probabilités du gambling (garde-fou : les cotes affichées restent vraies).
- Bonus de biome sur les Crânes d'or : Plaine ×1, Marais ×1,25, Forteresse ×1,5 (cumulé avec la Menace).

**Déblocage** (sauvegardé avec le Camp) :
- Gagner un biome en Menace *n* débloque la Menace *n + 1* de ce biome.
- Gagner un biome en Menace 0 débloque le biome suivant (Plaine → Marais → Forteresse), en Menace 0.
- **Écran de sélection** (après « Nouvelle partie ») : les 3 biomes en cartes (verrouillés = grisés avec la condition affichée), un sélecteur de Menace, et pour chaque biome le meilleur résultat (Menace la plus haute gagnée, meilleure vague).
- La saisie d'un seed reste possible ; un seed rejoué dans le même biome et la même Menace redonne la même partie.

---

## 4. Phases de développement

### Phase 0 — Mise en place du projet et scène 3D
- [x] Projet Vite + TypeScript strict + Three.js, ESLint, Prettier, Vitest.
- [x] Arborescence de la section 2, un `CLAUDE.md` qui résume les conventions et renvoie vers ce fichier.
- [x] `core/rng.ts` (seedé, avec flux séparés) et ses tests.
- [x] `core/events.ts` (bus d'événements typé) et `core/gameLoop.ts` (pas fixe, pause, vitesse ×2).
- [x] Scène Three.js : renderer, lumières avec ombres, fond uni, et une grille de test de 21 × 21 cubes en `InstancedMesh` avec des hauteurs aléatoires.
- [x] Caméra isométrique avec déplacement, zoom, rotation par pas de 90° et recentrage (règles 3D de la section 2).
- [x] Raycasting : la case survolée est mise en surbrillance.
- [x] Menu HTML avec un bouton « Nouvelle partie ».

**Terminé quand :** `npm run dev` affiche le menu puis une scène 3D fluide (60 FPS) où l'on navigue avec la caméra et où la case sous la souris est surlignée, et `npm test` passe.

### Phase 1 — Cœur du Tower Defense
- [x] Une **map fixe** faite de 3 tuiles codées en dur (Château, Ligne droite, Virage), en utilisant déjà le format de tuile 7 × 7 de §3.1, pour ne pas avoir à le refaire.
- [x] Les ennemis (Gobelin seulement, un cube vert avec des yeux) suivent la chaîne de cases jusqu'au château, en douceur. Le château perd des PV quand ils arrivent. Barres de vie au-dessus des ennemis.
- [x] Tour Arbalète posable (fantôme, cercle de portée au sol, cases valides en vert et invalides en rouge), qui cible le « Premier » ennemi, avec des projectiles.
- [x] Or (gains par kill, coût des tours), affichage des PV, de l'or et du numéro de vague.
- [x] 5 vagues simples, écrans de victoire et de défaite.
- [x] Vitesse ×1 / ×2, pause.

**Terminé quand :** on peut gagner ou perdre une partie de 5 vagues avec des Arbalètes.

### Phase 2 — Contenu de combat
- [x] Les 5 ennemis standards et le boss, avec armure, soins, régénération et enrage.
- [x] Les 3 tours, avec dégâts physiques ou magiques, zone, rebonds d'éclair, brûlure et étourdissement.
- [x] Upgrades 2 voies × 3 niveaux, avec la règle de verrouillage. Panneau de tour : stats, voies, revente, mode de ciblage.
- [x] Générateur de vagues par budget (§3.3), 20 vagues.

**Terminé quand :** un run de 20 vagues est jouable avec les 3 tours toutes débloquées (option de debug) et les deux boss.

> **Notes de la Phase 2**
> - **Équilibrage modifié** (dans `src/data/`) : avec les valeurs de §3, la vague 1 envoyait 32 gobelins, impossible à tenir avec l'or de départ. Après un premier playtest (« trop dur dès la vague 2 »), l'objectif est d'avoir des **premières vagues triviales, puis une difficulté qui monte progressivement**. Valeurs actuelles :
>   - budget de vague 3 + 3 × vague + 0,25 × vague² (6 à la vague 1, 58 à la 10, 163 à la 20), au lieu de 20 + 12 × vague ;
>   - intervalle entre ennemis de 1,5 à 2 s à la vague 1, puis de 0,6 à 1 s à la vague 20 (au lieu de 0,4 à 0,8 s partout) ;
>   - arrivée des ennemis repoussée : Loups à la vague 3, Orcs à la 4, Chamans à la 6, Trolls à la 8 ;
>   - PV × (1 + 0,08 × (vague − 1)) au lieu de 0,12 ;
>   - Chef de guerre : 800 PV (au lieu de 3000) et 10 dégâts au château (au lieu de 20, qui faisait perdre la partie d'un coup) ;
>   - or de départ 300 (au lieu de 250), bonus de fin de vague 80 + 15 × vague (au lieu de 50 + 10 ×).
>
>   En simulation, un joueur qui n'achète que des Arbalètes sans jamais les améliorer ne perd aucun PV au début, puis perd vers les vagues 8 à 10. Une stratégie raisonnable gagne les 20 vagues. À affiner en Phase 9 avec le simulateur.
> - Pour l'instant, les 3 tours sont disponibles dès le départ (`STARTING_TOWERS`). La Phase 3b repassera à l'Arbalète seule, débloquée ensuite par les cartes.
> - La map fixe passe à 6 tuiles (environ 40 cases de chemin) pour laisser de la place aux 20 vagues.
> - Reste à faire : le bouton « Lancer la vague en avance » (+10 % d'or, §3.3) et le ciblage manuel du Mortier niveau 3 (pour l'instant, il tire automatiquement n'importe où sur la carte).

### Phase 3 — Map procédurale par tuiles
- [x] `map/tile.ts` et `map/tileTemplates.ts` : format de tuile 7 × 7, gabarits ASCII pour les 5 types, rotation et miroir.
- [x] `map/terrain.ts` : hauteurs et décor seedés des cases hors chemin. Bonus de portée selon la hauteur.
- [x] `map/worldMap.ts` : grille de tuiles, sorties ouvertes, validation de pose, arbre des chemins (« case suivante »), culs-de-sac.
- [x] **Plusieurs portails** : les ennemis sont répartis entre les sorties ouvertes, et le budget de vague augmente avec le nombre de portails.
- [x] Tests de §3.1 (« Ce qui doit être testé »).
- [x] Rendu : chaque tuile ajoutée met à jour les `InstancedMesh`, avec l'animation de montée des cubes. Portails orcs visibles aux extrémités.
- [x] Mode debug : touche pour ajouter une tuile aléatoire instantanément, et affichage des liens « case suivante » sous forme de flèches.

**Terminé quand :** en mode debug, on peut enchaîner 30 expansions aléatoires sans aucun bug de chemin, les ennemis arrivent bien de chaque portail, et le même seed reproduit la même map.

> **Notes de la Phase 3**
> - En attendant le choix des tuiles par le joueur (Phase 3b), la carte s'agrandit **toute seule d'une tuile aléatoire toutes les 2 vagues** (`MAP.autoExpandEvery`). Les types sont tirés selon les poids de `TILE_WEIGHTS` : Ligne droite 30, Virage 30, Serpent 20, Fourche 12, Carrefour 3.
> - Il y a 14 gabarits (3 par type, 1 Carrefour) et chacun est aussi utilisé en miroir.
> - Décor : arbres, rochers et pierres tombales (bloquants), fleurs (non bloquantes).
> - Une sortie qui fait face à une case déjà occupée devient un cul-de-sac : son portail reste en place pour le reste de la partie.
> - Les forks tirées au hasard rendent l'équilibrage très variable d'une carte à l'autre. C'est attendu tant que le joueur ne choisit pas ses tuiles (3b).
> - Ajout hors roadmap : une vitesse ×4 (en plus de ×1 et ×2), à la demande après le premier playtest.

### Phase 3b — Expansion choisie et boucle roguelite
- [x] `map/tileDeck.ts` : tirage de 3 tuiles avec raretés (§3.1), relance payante.
- [x] UI d'expansion : 3 cartes de tuile avec aperçu, choix de la sortie, rotation avec `R`, fantôme de prévisualisation, validation.
- [x] Caractéristiques spéciales : Filon d'or et Mine, Autel de forge (effet branché en Phase 4), Ruines et coffre (branché en Phase 6), Promontoire.
- [x] Tuile Mystère (animation de retournement) et Tuile Maudite (lumière violette, +50 % d'ennemis, or doublé sur la branche).
- [x] Système de cartes (§3.10) : on démarre avec l'Arbalète seulement.
- [x] Seed affiché, option « rejouer ce seed ».
- [x] Écran de fin de run : vague atteinte, kills par tour, or total, nombre de tuiles posées et statistiques de gambling (préparation pour la suite).

**Terminé quand :** un run complet de 20 vagues se joue avec environ 10 expansions choisies, et deux joueurs avec le même seed qui font des choix différents obtiennent des maps différentes.

> **Notes de la Phase 3b**
> - Un run de 20 vagues compte **9 expansions** : une après chaque vague paire, sauf après la victoire. La tuile doit être posée avant de lancer la vague suivante.
> - Les cartes arrivent après les vagues 4, 8, 12 et 16 (choix obligatoire, toutes positives). La carte relique et la carte Jeton + Pierre de protection attendront les Phases 4 et 6, où ces objets existeront. Bonus globaux disponibles : Arbalètes +10 % de portée, Canons +15 % de dégâts, Sorciers +1 cible, toutes les tours +8 % de cadence, plus +150 or et +3 PV.
> - Une tuile Maudite peut aussi être proposée face visible (5 %) ; une tuile Mystère a 25 % de chances d'être Maudite.
> - Le Promontoire est une case de hauteur 4, donc +40 % de portée.
> - Mine : 150 or, rapporte +25 or à la fin de chaque vague. L'Autel de forge et les Ruines sont visibles et cliquables, mais leurs effets seront branchés en Phases 4 et 6.
> - Ajouts hors roadmap après playtest : on peut **abattre un arbre pour 30 or** (avec une animation de chute), et la touche **F lance la vague** entre deux manches (elle change la vitesse pendant une vague).

### Phase 4 — 🎲 Forge risquée
- [x] `core/forge.ts` : probabilités, pitié, réussite critique, Jetons et Pierres de protection. Tests unitaires, avec une vérification statistique sur 10 000 tirages.
- [x] Bouton « Forger » dans le panneau de tour, avec le pourcentage affiché (y compris les bonus détaillés : pitié, reliques).
- [x] Animation d'enclume en 3 temps, avec sons et résultats visuels distincts (réussite, échec, critique ★).
- [x] Visuel « Forgée ★ » sur la tour.

**Terminé quand :** on peut forger une tour pendant une vague, que les trois issues sont lisibles en moins de 2 s, et que les tests statistiques passent.

> **Notes de la Phase 4** (forge remplacée par la Phase 4b ci-dessous)
> - Le pourcentage affiché détaille la base, la pitié et l'Autel de forge (bonus de +10 % pour une tour à 2 cases ou moins d'un autel). Les reliques viendront s'y ajouter en Phase 6.
> - Jetons et Pierres de protection existent déjà. On les obtient pour l'instant avec la carte « Trousse du forgeron » (+1 de chaque), et plus tard via le loot (Phase 6) et la machine à sous (Phase 7). Une pierre s'équipe sur une tour depuis son panneau.
> - Pendant l'animation de l'enclume (environ 1,9 s, verdict à 1,05 s), le panneau de la tour se masque, et l'éclat 3D et l'étoile n'apparaissent qu'au verdict, pour garder le suspense.
> - Les sons sont synthétisés en direct (WebAudio), sans fichier.
> - Debug (F1) : `J` = +3 jetons et pierres, `O` = forcer la prochaine forge (réussite, critique ou échec).

### Phase 4b — 🎲 Forge de bonus (refonte après playtest)
- [x] Réécrire `core/forge.ts` selon §3.6 révisé : 4 emplacements (Dégâts, Cadence, Critique, Portée), 5 paliers pondérés, chance (autel, relique), pitié, coût croissant par emplacement, garder ou jeter. Retirer l'ancienne forge (perte de niveau).
- [x] Coups critiques dans le combat (flux RNG `combat`), y compris pour les éclairs et les boulets.
- [x] Jetons de forge (roll gratuit) et Pierres de fortune (au moins Rare).
- [x] Panneau Forge dans la fiche de la tour, tableau des probabilités affiché, roulette des paliers avec son, garder/jeter, étoile « Forgée ★ » sur Légendaire.
- [x] Tests : distribution des paliers sur 10 000 rolls (avec et sans chance), pitié, coûts, garder/jeter, critiques.

**Terminé quand :** on peut roll chaque bonus d'une tour, même pendant une vague, que le résultat est lisible en moins de 2 s, et que les tests statistiques passent.

### Phase 5 — 🎯 Paris de performance
- [x] `core/bets.ts` : pool de paris, tirage de 3, mise bloquée, suivi des conditions pendant la vague, résolution.
- [x] UI de sélection avant la vague (3 cartes de pari, choix de la mise à 25 / 50 / 100 %).
- [x] Jauge de suivi pendant la vague et tampon de résolution.
- [x] Historique des paris dans les statistiques de fin de run.

**Terminé quand :** chaque pari du tableau §3.8 peut être gagné et perdu (vérifié via le mode debug), et que l'or bloqué ne peut pas être dépensé.

> **Notes de la Phase 5**
> - La mise quitte l'or dès que le pari est pris : elle est donc réellement impossible à dépenser. Si le pari est gagné, on récupère mise × cote. On peut annuler un pari tant que la vague n'a pas commencé.
> - Le pari se prend après le choix de la tuile et de la carte. Une défaite perd les paris en cours.
> - Blitz : la limite vaut l'heure de la dernière apparition + 65 % du temps de marche (55 % avant la Phase 9) d'un ennemi moyen sur le chemin le plus court, arrondie à la seconde supérieure (`BET_RULES.blitzWalkFraction`).
> - Coup de grâce n'est proposé que si la vague contient un Troll ou le boss et que la Tour de Sorcier est débloquée ; il est gagné dès qu'un de ces ennemis est achevé par un Sorcier. Artilleur demande que le Canon soit débloqué.
> - « Chasseur de primes » est prêt (remboursé si le Trésorier ne vient pas), mais il ne sera proposé qu'à partir de la Phase 6, quand le Trésorier gobelin existera.
> - Bâtisseur paresseux : poser une tour, améliorer, forger ou construire une Mine pendant la vague fait perdre le pari (vendre ou abattre un arbre non).
> - Debug (F1) : `B` = forcer les paris (gagnés, perdus, normal).
> - Hors phase, suite au playtest : moins de longues lignes droites. Les virages sont plus fréquents, chaque tirage propose au moins un virage, et les lignes droites disparaissent des tirages après 2 tronçons droits d'affilée.

### Phase 6 — 💰 Trésorier gobelin, loot et reliques
- [x] Apparition rare du Trésorier, avec son comportement de fuite, sa mise en scène (aura, annonce, son) et la chance modifiable.
- [x] Coffre cliquable et table de loot (§3.7) avec une animation de roulette.
- [x] Système de reliques (§3.11) : inventaire visible, effets branchés sur la forge, les paris, la machine à sous et le Trésorier.
- [x] Coffres des Ruines (caractéristique de tuile) : ouverts une seule fois, même table de loot.
- [x] Carte « relique » ajoutée au tirage des cartes (§3.10). Pari « Chasseur de primes » activé.

**Terminé quand :** le mode debug permet de forcer le Trésorier, que le coffre donne bien les récompenses de la table, et que chaque relique a un effet vérifiable.

> **Notes de la Phase 6**
> - Le Trésorier sort en priorité d'un portail sur une branche Maudite. Quand il s'enfuit, il ne fait aucun dégât et ne compte pas comme une fuite (ni pour les statistiques ni pour le pari « Sans fuite »).
> - Le coffre tombe sur la case où il meurt ; on l'ouvre en cliquant dessus (ou sur une case voisine).
> - Une récompense « Relique » donne de l'or (×2) quand on possède déjà toutes les reliques disponibles.
> - L'Œil du Chaman existe mais n'est pas encore tiré : il attend la machine à sous (Phase 7).
> - Effets des reliques : Fer à cheval = +1 chance de forge ; Enclume naine = jamais de palier Commun ; Dé pipé = +0,25 aux cotes (y compris les paris déjà affichés) ; Double mise = 2 paris par vague ; Bourse percée = le premier pari perdu de la vague rend la moitié de sa mise ; Boussole = tuiles Rares et Légendaires ×1,6 et première relance gratuite ; Trèfle = Trésorier ×2.
> - Debug (F1) : `Y` = Trésorier (tout de suite pendant une vague, sinon à la prochaine), `L` = forcer la récompense du prochain coffre, `R` = +1 relique.

### Phase 7 — 🎰 Machine à sous facultative
- [x] `core/slots.ts` : rouleaux pondérés et table de gains. Tests et calcul d'espérance.
- [x] UI « Roue du Chaman » : bouton facultatif pendant la préparation, rouleaux qui s'arrêtent l'un après l'autre et ralentissement en cas de quasi-victoire.
- [x] Malédiction 💀 appliquée à la vague suivante (indicateur visible).

**Terminé quand :** la machine fonctionne, qu'on peut l'ignorer entièrement, et que son espérance en or est légèrement négative (vérifié par test).

> **Notes de la Phase 7**
> - Avec les gains de §3.9 (×4 et paires ×1,2), l'espérance en or était de **−44 %** : bien plus que « légèrement négative ». Gains ajustés dans `data/slots.ts` : triple 🪙 = ×7 la mise, paires = ×1,7. Espérance exacte calculée sur les 125 combinaisons : **environ −15 %** en or, le reste de la valeur venant des Jetons, du buff de cadence et des reliques.
> - Une paire compte même si le troisième symbole est un 💀. Deux 💀 ne paient rien.
> - L'Œil du Chaman (relique) est maintenant tirable : avec lui, le tirage attend que le joueur relance un rouleau ou encaisse (une relance par préparation). Un tirage non encaissé est payé au lancement de la vague.
> - Debug (F1) : `M` = forcer les rouleaux (🪙🪙🪙, 💀💀💀, ⚡⚡⚡, 💎💎💎).

### Phase 7b — 🏕️ Camp et Crânes d'or (méta-progression)
- [x] `core/meta.ts` (logique pure) : Crânes gagnés en fin de partie, coffre de guerre (raretés, pitié, doublons), achat direct, bonus appliqués au début d'une partie.
- [x] Sauvegarde locale (navigateur), versionnée, robuste si elle est absente ou corrompue.
- [x] Écran de fin : détail des Crânes gagnés. Menu : bouton « Camp » avec le solde.
- [x] Camp : coffres de guerre avec roulette et probabilités affichées, liste des bonus avec niveau et achat direct.
- [x] Bonus « Héritage » : choix d'une relique de départ parmi 3 au lancement de la partie.
- [x] Tests : gains de Crânes, distribution des raretés, pitié, doublons, plafonds, application des bonus.

**Terminé quand :** une partie rapporte des Crânes, que l'on peut ouvrir un coffre ou acheter un bonus au Camp, et que la partie suivante démarre avec les bonus obtenus.

> Notes : 9 bonus permanents (2 communs à 5 niveaux, 3 rares, 2 épiques, 2 légendaires). Coffre 30 💀, achat direct 2× à 6× ce prix selon la rareté (l'option sûre). Une partie perdue en vague 10 rapporte ~20 💀 (un coffre toutes les 1 à 2 parties), une victoire 100 💀 et plus. Sauvegarde dans le navigateur (`tour-de-chance.meta.v1`). En dev : `tdcMeta.skulls = 500` dans la console pour tester le Camp.

### Phase 8 — Juice et ressenti
- [x] Animations de mort des ennemis (le cube éclate en petits cubes), nombres de dégâts flottants (les critiques en plus gros), tremblement de caméra sur les boulets de canon et les boss.
- [x] Ambiance 3D : légère brume au loin, ombres douces, petites animations de décor (arbres qui oscillent, portails qui pulsent).
- [x] Pluie de pièces (particules) sur les gains, avec un compteur d'or qui défile au lieu de sauter.
- [x] Sons : tirs, impacts, pièces, enclume, rouleaux, jackpot. Réglage du volume.
- [x] Ralenti court (0,3 s) sur les moments forts : jackpot, réussite critique de forge, mort du boss.
- [x] Info-bulles partout : chaque pourcentage et chaque effet expliqué.

**Terminé quand :** un testeur qui n'a jamais joué comprend les 3 mécaniques de gambling sans explication orale.

> Notes : ombres douces déjà présentes depuis la Phase 0 ; brume réglée sur le zoom. Les arbres oscillent via le shader (aucun coût par image côté CPU). Sons synthétisés (WebAudio, aucun fichier), limités en fréquence pour rester agréables en ×4 ; volume et coupure dans le menu et en jeu, mémorisés. Ralenti de 0,3 s (temps réel seulement, la simulation reste identique) sur la mort du boss, un Légendaire de forge et le triple 🪙. Info-bulles : tous les `title` deviennent des bulles instantanées, et un « ? » explique la forge, les paris, la Roue du Chaman et le coffre de guerre. Le critère « un testeur comprend sans explication » reste à valider en playtest (Phase 9).

### Phase 8b — 🗺️ Biomes et niveaux de Menace (système + Marais des trolls)
- [x] Données de biome (`src/data/biomes.ts`) : palette de couleurs, décor, tuiles spéciales, ennemis autorisés et leurs poids, boss. La Plaine actuelle devient le premier biome sans rien changer à son équilibrage.
- [x] Niveaux de Menace 0 à 5 (`src/data/threat.ts`) appliqués à la partie (PV et vitesse des ennemis, prix, PV du château, boss), et multiplicateurs de Crânes d'or.
- [x] Progression sauvegardée (biomes et Menaces débloqués, meilleurs résultats), avec migration de la sauvegarde existante sans rien perdre.
- [x] Écran de sélection du biome et de la Menace, malus affichés, conditions de déblocage affichées.
- [x] Biome **Marais des trolls** : ambiance 3D, tuiles Tourbière / Îlot / Brume, Crapaud bondissant, Troll des marais, Sorcière des marais, boss Roi troll.
- [x] Tests : déblocages, cumul des malus, multiplicateurs de Crânes, nouveaux ennemis (saut, régénération bloquée par la brûlure, division du Roi troll), déterminisme par biome et Menace.

**Terminé quand :** on peut gagner la Plaine, voir le Marais se débloquer, y jouer une partie complète, et monter en Menace dans un biome.

> Notes : les tuiles spéciales du Marais sont des décors de case tirés par biome (Tourbière bloquante, Îlot ×1,15 de portée, Brume ×0,85, Roseaux décoratifs), ce qui garde le tirage des tuiles identique. Après simulation (IA gloutonne, 20 parties) : Plaine M0 9 victoires, Marais M0 4 victoires ; valeurs du Marais adoucies par rapport au §3.13 (bouclier de la Sorcière −25 % au lieu de −35 %, Troll des marais 280 PV, régénération 2,5 %/s, dès la vague 9, Chef de guerre ×1,05). Les niveaux de Menace sont exigeants pour l'IA (M1 : 2 victoires) : à revoir en Phase 9. Sauvegarde passée en version 2 (les anciennes sont reprises sans perte).

### Phase 8c — 🏰 Forteresse orque
- [x] Ambiance 3D, tuiles Rempart / Coulée de lave / Forge orque.
- [x] Orc à bouclier, Bélier, Tambour de guerre, boss Seigneur de guerre orc (2 phases, renforts).
- [x] Tests des nouveaux ennemis et tuiles.

**Terminé quand :** les 3 biomes et leurs 6 niveaux de Menace sont jouables et débloquables.

> Notes : comme pour le Marais, les tuiles spéciales sont des décors de case du biome. Rempart : +10 % de portée (équivaut à +1 niveau de hauteur). Lave : brûlure de 3 dégâts/s aux ennemis sur une case voisine (6 rendait le biome trivial). Forge orque : +1 chance de forge pour la tour posée dessus. Valeurs après simulation : Orc à bouclier 150 PV / armure 7 dès la vague 6, Tambour ×1,35 de vitesse (rayon 2) dès la vague 7, Bélier 800 PV dès la vague 9, Seigneur de guerre 1 300 PV qui appelle 3 Orcs à bouclier et 1 Tambour en s'enrageant ; biome : vagues +20 % d'ennemis, boss ×1,2. IA gloutonne (20 parties, Menace 0) : Plaine 9 victoires, Marais 4, Forteresse 7. La Forteresse est très « tout ou rien » (avoir des Sorciers tôt change tout) : à reprendre en Phase 9.

### Phase 8d — 🎨 Refonte visuelle (avant le playtest)
> Demandé après les Phases 8 à 8c : le jeu doit avoir l'air d'un jeu, pas d'un prototype.
- [x] Ennemis : de vrais personnages low-poly articulés (tête, corps, bras, jambes) avec une animation de marche (jambes et bras qui balancent), au lieu de cubes qui sautent. Quadrupèdes (loup), crapaud qui bondit, bélier aux roues qui tournent.
- [x] Tours plus détaillées : plus de polygones (soubassement, créneaux, toits, bois, ferrures), sans perdre le style low poly ; les améliorations restent visibles.
- [x] Terrain et décor texturés : petites textures procédurales en pixel art générées dans le jeu (herbe, terre, chemin pavé, roche, lave…), aucun fichier image importé ; décor un peu plus riche (touffes d'herbe, cailloux).
- [x] Interface : remplacer les emojis par un jeu d'icônes pixel art rétro / fantasy dessinées pour le jeu (or, crânes, cœur, forge, dés, reliques, cartes, paris, roue…).

**Terminé quand :** plus aucun emoji dans l'interface, les ennemis marchent avec bras et jambes, et une capture d'écran du jeu ne ressemble plus à un prototype.

> Notes : ennemis rigés (bassin, torse, tête, bras et jambes sur pivots) avec cycle de marche calé sur la distance réellement parcourue, loup à 4 pattes, crapaud qui s'accroupit avant de bondir, bélier aux roues qui tournent (`render/enemyModels.ts`, réglages dans `data/enemyLook.ts`). Tours reconstruites avec un recul au tir et des pièces visibles par niveau d'amélioration (`data/towerLook.ts`). 13 textures pixel art 16×16 générées au lancement (`render/textures.ts`), teintées par la couleur du biome ; la bande herbeuse des côtés ne s'étire pas avec la hauteur. Icônes : 55 icônes pixel art dessinées en texte dans `data/icons.ts` ; les textes utilisent des jetons `:coin:` remplacés automatiquement à l'affichage (`ui/icons.ts`, `watchIcons`). Il reste ★ ✕ ✔ ✖ comme simples caractères.

### Phase 9 — Équilibrage et simulation
- [x] **Simulateur headless** (`npm run sim`) qui utilise `src/core/` sans Three.js : il joue N runs avec une IA simple (par ex. une stratégie gloutonne) et exporte un CSV (vague atteinte, or, résultats des paris, des forges et de la machine à sous).
- [x] Ajuster les cotes des paris pour que l'espérance soit d'environ +5 à +15 % pour un joueur compétent (le skill doit payer).
- [x] Ajuster la difficulté pour qu'un joueur novice atteigne en moyenne les vagues 10 à 14 dans la Plaine en Menace 0, et que chaque biome et chaque Menace soient un cran au-dessus du précédent.
- [ ] Session de playtest : noter les moments « wow » et les moments « injuste ».

**Terminé quand :** le prototype est envoyé à 3 personnes et que leurs retours sont notés dans `PLAYTEST.md`.

> Notes (simulation, 100 parties par case, seeds 1 à 100 ; « victoires · vague médiane », avant → après) :
> - **Simulateur** : `npm run sim` (`scripts/sim.ts`, lancé avec `tsx`, plusieurs processus en parallèle, ~3 min pour 5 400 parties). IA dans `src/sim/ai.ts` (réglages dans `data/sim.ts`), partagée avec les tests. 3 stratégies : `greedy` (construit et améliore, n'ouvre pas les coffres, ne joue jamais), `cautious` (+ ouvre coffres et ruines, utilise ses jetons et pierres), `gambler` (+ forge avec l'or en trop, paris qu'elle pense gagner, Roue tous les 3 vagues). CSV dans `sim-results/` (une ligne par partie, plus un CSV de **tous** les paris possibles à chaque vague, joués « à blanc » pour mesurer leurs vraies chances).
> - **Paris** : « Bâtisseur paresseux » à ×1,8 était de l'or gratuit (gagné 94 % du temps : on ne le perd qu'en perdant la partie) et faisait passer l'IA joueuse de 64 % à 82 % de victoires. Massacre (10 kills en 3 s) n'était jamais gagné (0,2 %), Blitz presque jamais (7 %). Nouvelles valeurs : Sans fuite ×1,35 · Blitz ×1,6 avec une limite plus large (65 % du temps de marche au lieu de 55 %) · Bâtisseur paresseux ×1,12 · Massacre **6** kills en 3 s ×2,7 · Coup de grâce ×3 · Chasseur de primes ×2,5 · Artilleur inchangé ×2,2 (l'IA ne fait pas de build Canon, pas mesurable). Espérance mesurée par pari (1 = rentrer dans ses frais) : pari pris à l'aveugle 0,2 à 0,4 pour Blitz / Massacre / Coup de grâce, ~1,04 pour Sans fuite / Paresseux / Primes ; pari choisi par un joueur qui regarde la vague précédente : Sans fuite 1,06-1,10, Blitz 1,03-1,12, Paresseux 1,04, Massacre 0,9-1,2, Coup de grâce 0,95-1,13, Primes 1,11. L'IA joueuse gagne au total +19 % sur ses mises (elle choisit le meilleur des 3 paris). La Roue du Chaman rend −16 % de l'or misé (cible −15 %, inchangée).
> - **Difficulté** : la Plaine M0 n'a pas bougé. Forteresse adoucie au début et durcie à la fin (moins « tout ou rien ») : Orc à bouclier 180 PV / armure 5 (au lieu de 150 / 7, les Arbalètes servent à nouveau), Bélier 1 100 PV dès la vague 11 (au lieu de 800 dès la 9). Menaces refaites en petits crans, car l'IA s'écroule au moindre malus (+15 % de PV divisait ses victoires par 3) : M1 ennemis +5 % PV, M2 +5 % vitesse, M3 château 16 PV, M4 prix +5 %, M5 encore +5 % PV, boss +25 % PV et vague 20 d'élite (+50 %). Un boss ×2 faisait un mur à la vague 10 ; le « Château à 15 PV » aussi (le Chef de guerre enlève 10 PV).
>
> | IA gloutonne | M0 | M1 | M2 | M3 | M4 | M5 |
> |---|---|---|---|---|---|---|
> | Plaine | 48 % · 17,5 → 48 % · 17,5 | 17 % · 12 → 34 % · 15 | 3 % · 10 → 25 % · 14 | 0 % · 9 → 21 % · 13 | 0 % · 9 → 17 % · 11 | 0 % · 9 → 7 % · 10 |
> | Marais | 22 % · 14 → 22 % · 14 | 6 % · 12 → 15 % · 14 | 1 % · 11 → 10 % · 13 | 0 % · 11 → 9 % · 12 | 0 % · 10 → 2 % · 12 | 0 % · 10 → 0 % · 11,5 |
> | Forteresse | 33 % · 13 → 17 % · 13 | 6 % · 9 → 8 % · 12 | 0 % · 9 → 4 % · 11 | 0 % · 8 → 3 % · 11 | 0 % · 8 → 0 % · 9 | 0 % · 8 → 0 % · 8 |
>
> | IA joueuse | M0 | M1 | M2 | M3 | M4 | M5 |
> |---|---|---|---|---|---|---|
> | Plaine | 68 % · 20 → 57 % · 20 | 42 % · 15,5 → 44 % · 16 | 14 % · 11 → 34 % · 14 | 9 % · 9 → 34 % · 13,5 | 5 % · 8,5 → 18 % · 10 | 5 % · 8,5 → 11 % · 9 |
> | Marais | 46 % · 20 → 31 % · 15 | 15 % · 13 → 24 % · 14 | 8 % · 12 → 18 % · 13,5 | 5 % · 11 → 12 % · 13 | 3 % · 10 → 15 % · 12 | 2 % · 10 → 5 % · 11 |
> | Forteresse | 47 % · 15 → 23 % · 12,5 | 28 % · 10 → 15 % · 12 | 7 % · 8 → 11 % · 11 | 6 % · 8 → 9 % · 10 | 1 % · 7 → 3 % · 9 | 1 % · 7 → 0 % · 9 |
>
> L'IA « prudente » (coffres sans jamais miser) fait Plaine 64 / Marais 37 / Forteresse 28 % en M0 : jouer les paris n'est plus obligatoire pour gagner. L'IA gloutonne atteint en moyenne la vague 16,6 en Plaine M0 (au-dessus de la cible 10-14), gardé tel quel car le ressenti du playtest est bon. Les M4-M5 du Marais et de la Forteresse restent très durs pour l'IA : à confirmer avec de vrais joueurs.

### Phase 10 — 🏹 Rôles des tours, 3 nouvelles tours, déblocage par achat
> Décidé avec l'utilisateur après la Phase 9. Principe : **une tour = un rôle clair**. Une tour est la meilleure réponse à une menace, jamais la seule.

**Rôles :** Arbalète = cible unique rapide · Canon = dégâts de zone + étourdissement · Sorcier = magie qui ignore l'armure (éclairs en chaîne) · Glace = ralentissement · Feu = dégâts sur la durée sur une cible (bloque la régénération) · Poison = dégâts sur la durée en zone autour de la tour (réduit les soins reçus) · Caserne = blocage (Phase 14).

- [x] **Départ** : le joueur choisit librement **3 tours** parmi toutes avant la première vague (avertissement, sans interdiction, si aucune n'inflige de gros dégâts directs).
- [x] **Déblocage par achat** en cours de partie (bouton sur la carte de tour verrouillée), prix croissant à chaque déblocage. Les cartes « débloque une tour » disparaissent.
- [x] Bonus du Trésor revus : Artilleurs → « 4 tours au choix au départ », Cercle des mages → « premier déblocage à −50 % ».
- [x] **Canon** : dégâts de zone + étourdissement, avec immunité courte après un étourdissement ; sa voie de brûlure est remplacée (éclats qui réduisent l'armure). **Sorcier** : plus d'étourdissement. Les dégâts sur la durée sont réservés au Feu et au Poison (la lave brûle toujours).
- [x] **Tour de glace** : ralentit ; une voie peut geler net (chance affichée).
- [x] **Tour de feu** : brûlure forte sur une cible, bloque la régénération.
- [x] **Tour de poison** : nuage permanent autour de la tour, dégâts sur la durée à tous les ennemis dedans, soins reçus réduits.
- [x] **Résistances** feu / poison sur certains ennemis, affichées (fiche ennemi, Grimoire, aperçu de vague).
- [x] Cartes : les cartes de déblocage deviennent des cartes de **synergie** entre tours.
- [x] Modèles 3D, icônes, fiches du Grimoire des nouvelles tours ; simulateur (choix de départ, achats de déblocage) ; équilibrage.

**Terminé quand :** on choisit 3 tours au départ, on peut acheter les autres en cours de partie, les 6 tours ont chacune un rôle distinct, et chaque biome reste gagnable par l'IA avec plusieurs trios de départ différents.

> Notes (valeurs dans `data/towers.ts`, `data/cards.ts`, `data/enemies.ts`, `data/meta.ts`) :
> - **Départ et achats** : `RunOptions.towers = 'choice'` (le vrai jeu) bloque la vague 1 jusqu'à `chooseStartingTowers` ; les tests et le simulateur peuvent passer une liste fixe (par défaut Arbalète, Sorcier, Canon). Déblocage pendant la partie : 200 or, +100 à chaque déblocage (× prix de la Menace), possible à tout moment. Arsenal (ex-Artilleurs) : 4 tours au départ ; Cercle des bâtisseurs (ex-Cercle des mages) : premier déblocage −50 %. Les ids `artillery` / `mageCircle` sont gardés : les sauvegardes restent valides.
> - **Canon** : 10 % d'étourdir 0,6 s chaque ennemi touché ; après un étourdissement ou un gel, immunité de 1,5 s (les boss ne sont jamais étourdis ni gelés). Voie B « Éclats » : −2 / −3 / −5 d'armure pendant 3 s. **Sorcier** : voie B « Haute tension » (cadence + dégâts) au lieu de l'étourdissement.
> - **Glace** (125 or) : éclats en petite zone (0,6), ralentit de 30 % pendant 2 s, vise d'abord les ennemis pas encore ralentis ; les boss ne ressentent que la moitié d'un ralentissement. **Feu** (175 or) : brûlure 10/s pendant 3 s, vise d'abord les ennemis qui ne brûlent pas ; **toute** brûlure (feu ou lave) bloque désormais la régénération (le drapeau `regenBlockedByBurn` a disparu). **Poison** (175 or) : nuage de 6 dégâts/s (portée 2), les nuages s'additionnent, le poison reste 1 s après la sortie du nuage, soins reçus −50 % (régénération comprise).
> - **Résistances** (×0,5 aux dégâts sur la durée) : feu = Orc à bouclier, Bélier, Seigneur de guerre (×0,6) ; poison = Crapaud, Roi troll. Affichées sur la fiche ennemi, dans le Grimoire et dans l'aperçu de la vague.
> - **Synergies** (remplacent les cartes de déblocage) : Glace fragile (Canon +20 % sur ralentis/gelés), Cibles enflammées (Arbalète +25 % sur ennemis en feu), Venin conducteur (Sorcier +30 % sur empoisonnés), Choc thermique (Feu +40 % sur ralentis), Gaz inflammable (Feu +40 % sur empoisonnés). Le même bonus pris deux fois s'additionne.
> - **Changements d'équilibrage hors tours** : les soins des Chamans et des Sorcières ne s'additionnent plus (comme les autres auras : un ennemi reçoit le meilleur soin autour de lui), sinon 6 chamans groupés rendaient obligatoire une tour de zone ; Troll des marais : régénération 1,8 %/s (au lieu de 2,5) et pas de résistance au poison, car la brûlure du Canon, qui le contrait, a disparu.
> - **Simulateur** : `--trio` (tours de départ, `all` = 8 trios de `SIM_AI.trios`) ; l'IA construit d'abord ses tours à gros dégâts directs (la moins chère en premier), achète 1 tour dès la vague 5 (Sorcier, Arbalète, Canon, Feu, Glace, Poison, en évitant l'élément que le biome résiste) et la construit tout de suite ; elle améliore les tours de soutien en dernier. Le résumé donne les dégâts par or investi de chaque type de tour.
>
> | IA gloutonne, Menace 0, 40 parties | Plaine | Marais | Forteresse |
> |---|---|---|---|
> | Avant (Arbalète seule + cartes de déblocage) | 50 % | 33 % | 20 % |
> | Arbalète, Sorcier, Canon (+ achat) | 60 % | 48 % | 30 % |
> | Arbalète, Canon, Glace | 33 % | 20 % | 38 % |
> | Arbalète, Feu, Poison | 48 % | 33 % | 3 % |
> | Canon, Poison, Arbalète | 30 % | 28 % | 15 % |
> | Arbalète, Sorcier, Glace | 25 % | 40 % | 18 % |
> | Arbalète, Feu, Glace | 33 % | 8 % | 0 % |
> | Sorcier, Glace, Feu / Sorcier, Canon, Poison | 0-5 % | 0-5 % | 0 % |
>
> L'IA joueuse fait 33 à 70 % en Plaine selon le trio (Arbalète-Feu-Poison 70 %). Dégâts par or investi (toutes parties) : Arbalète 14, Canon 21, Sorcier 18, Feu 16, Poison 17, Glace 5 (la Glace vaut par son ralentissement : remplacer le Canon par la Glace dans le trio de base fait passer la Forteresse de 30 à 38 %). Les trios sans Arbalète démarrent lentement pour l'IA (une seule tour au début avec 250 or) ; Sorcier-Canon-Feu fait tout de même 50 % en Plaine. Le Feu est faible en Forteresse (résistances), c'est voulu. La Roue rend −9 % de l'or misé sur cet échantillon (−16 % avant), à surveiller.

### Phase 11 — ⛏️ Mine d'or améliorable
- [x] Mine à 3 niveaux (plus d'or par vague à chaque niveau).
- [x] Option risquée « Filon instable » : rapporte plus mais peut s'effondrer (probabilité affichée, choix sûr toujours possible).

**Terminé quand :** une mine peut monter au niveau 3 et le filon instable affiche ses chances.

> Notes (valeurs dans `data/tiles.ts` → `MINE`, logique dans `core/mana.ts` et `Run.upgradeMine` / `setMineUnstable`) :
> - **Niveaux** : construction 150 or → +25 or par vague ; niveau 2 pour 125 or → +50 ; niveau 3 pour 200 or → +80. Le panneau de la case montre le niveau, le gain et le prix du niveau suivant. En 3D, la cabane grandit, les tas d'or se multiplient et des wagonnets apparaissent aux niveaux 2 et 3.
> - **Filon instable** : un interrupteur sur la mine, disponible dès le niveau 2 (au niveau 1 il n'y aurait rien à perdre). Rapporte ×1,6 (+80 au lieu de +50, +128 au lieu de +80), mais après chaque vague (l'or de la vague est payé d'abord) 15 % de chances de s'effondrer : la mine **retombe au niveau 1** (elle n'est jamais détruite) et le filon redevient stable. Le filon stable est le choix par défaut et on peut revenir en arrière à tout moment, gratuitement. Tirage sur le flux `gamble` (aucun autre flux n'est décalé, testé). Effondrement : bannière, son de grondement et secousse de caméra ; la cabane d'un filon instable tremble et porte une fissure rouge.
> - **Espérance** : au niveau 3, +48 or par vague contre une perte moyenne de 0,15 × 325 = 49 or (les deux améliorations à racheter) : un pari à peu près neutre, pour le frisson.
> - **IA** : elle construit une mine et ses améliorations quand l'or qu'elles rapporteront encore d'ici la vague 20 vaut au moins 2 fois leur prix et qu'elle n'économise pas pour une tour (≈ 0,3 mine par partie : les filons sont rares) ; l'IA joueuse active le filon instable.

### Phase 12 — 🔮 Le mana
- [x] **Sources de mana** sur certaines tuiles ; un **extracteur** y produit du mana à chaque seconde de vague.
- [x] Les **tours magiques** (Sorcier, Glace, Feu, Poison) consomment du mana ; l'Arbalète et le Canon non.
- [x] Si la production ne couvre pas la consommation, **toutes les tours magiques tournent à la même efficacité** (ex. 70 % de mana → 70 % de cadence).
- [x] Jauge production / consommation dans la barre du haut, efficacité affichée sur chaque tour magique, fiche Grimoire.

**Terminé quand :** construire trop de tours magiques sans extracteur fait visiblement baisser leur efficacité.

> Notes (valeurs dans `data/mana.ts`, règles dans `core/mana.ts`) :
> - **Consommation** pendant les vagues seulement : Sorcier 1 mana/s, Glace 0,5, Feu 0,75, Poison 0,75 ; Arbalète et Canon 0. Forfait par tour : améliorer une tour magique ne coûte pas de mana en plus (le mana pousse à améliorer plutôt qu'à multiplier les tours magiques).
> - **Production** : le château produit 4 mana/s et garde une **réserve de 40 mana**, remplie avant chaque vague ; chaque **Extracteur** (125 or, sur une Source de mana) ajoute 3 mana/s. Départ équitable : sans aucune source, le château fait tourner 4 Sorciers (ou 2 Sorciers, 1 Feu, 2 Glaces) à pleine puissance, et la réserve couvre le début des vagues.
> - **Efficacité** = production ÷ consommation une fois la réserve vide, plafonnée à 100 %, **jamais moins de 25 %** ; elle s'applique à la cadence de toutes les tours magiques (donc aussi aux dégâts par seconde des nuages de poison). Le ralentissement et la brûlure par coup ne changent pas, ils arrivent juste moins souvent.
> - **Sources de mana** : une tuile avec des caractéristiques (Peu commune, Rare) transforme sa première caractéristique en Source de mana avec 35 % de chances, dans tous les biomes (≈ 10 % des tuiles proposées). Ce tirage se fait sur un **nouveau flux `mana`** : le flux `map` reste identique, donc les cartes de chaque seed sont les mêmes qu'avant le mana (seules certaines caractéristiques deviennent des sources). Un premier essai avec la source mélangée aux autres caractéristiques changeait toutes les cartes.
> - **Affichage** : jauge `+production / −consommation · efficacité` dans la barre du haut (rouge en cas de manque, info-bulle qui explique la règle), ligne mana sur le panneau de chaque tour magique (« prévision » entre les vagues), consommation en coin des cartes de tour, message et son « Mana insuffisant » une fois par vague, orbe de l'extracteur qui vacille en cas de manque. Grimoire : nouvel onglet Mana, consommation dans la fiche de chaque tour, Mine et Source dans les cases spéciales. Icône `:mana:`. Debug (F1) : `N` = mana normal / à sec / illimité.
> - **IA** : elle ne construit pas une tour magique qui ferait passer l'efficacité sous 80 % (elle construit une Arbalète ou un Canon, ou améliore), construit un extracteur dès qu'une source est libre et que la prochaine tour magique manquerait de mana, et préfère d'une place une tuile avec une source dans ce cas. Une IA qui ignore le mana (construit tout, sans extracteur) perd nettement plus : Arbalète-Feu-Poison 42 → 34 %, Arbalète-Feu-Glace 26 → 16 % en Plaine.
>
> | IA gloutonne, Menace 0, 100 parties (Plaine · Marais · Forteresse) | Sans mana (Phase 10) | Avec mana et mines |
> |---|---|---|
> | Arbalète, Sorcier, Canon | 65 · 47 · 32 % | 61 · 43 · 31 % |
> | Arbalète, Canon, Glace | 35 · 23 · 37 % | 32 · 22 · 35 % |
> | Arbalète, Feu, Poison | 44 · 22 · 3 % | 42 · 17 · 1 % |
> | Sorcier, Glace, Feu | 2 · 0 · 0 % | 1 · 2 · 0 % |
> | Canon, Poison, Arbalète | 32 · 24 · 21 % | 30 · 26 · 18 % |
> | Arbalète, Sorcier, Glace | 25 · 34 · 24 % | 25 · 32 · 23 % |
> | Sorcier, Canon, Poison | 10 · 7 · 0 % | 9 · 5 · 0 % |
> | Arbalète, Feu, Glace | 32 · 11 · 1 % | 26 · 9 · 1 % |
>
> IA joueuse (même échantillon), sans → avec : Arbalète-Sorcier-Canon 48 · 35 · 23 → 48 · 34 · 20 %, Arbalète-Feu-Poison 65 · 46 · 14 → 59 · 41 · 7 %, Sorcier-Glace-Feu 14 · 7 · 2 → 12 · 10 · 2 %, Arbalète-Feu-Glace 52 · 31 · 9 → 49 · 27 · 8 %. Efficacité moyenne des tours magiques de l'IA : 97 à 100 % (elle respecte le mana). Le mana coûte 0 à 6 points selon le trio : une contrainte, pas un mur ; les trios tout magiques restaient déjà très faibles pour l'IA (départ lent avec le Sorcier à 250 or) et ne perdent rien. Paris : +17 % sur les mises ; Roue : −12 %.

### Phase 13 — ♾️ Mode sans fin et sauvegarde
- [x] Après une victoire, bouton **« Continuer »** : vagues 21 et plus, de plus en plus dures ; record de vague par biome.
- [x] Les vagues bonus rapportent des Crânes avec un **plafond** (pas de ferme à Crânes).
- [x] **Sauvegarde automatique** entre deux vagues et bouton **« Reprendre la partie »** au menu.

**Terminé quand :** on peut dépasser la vague 20 après une victoire, et une partie fermée en cours peut être reprise.

> Notes (valeurs dans `data/waves.ts` → `ENDLESS` et `data/meta.ts` → `META`, logique dans `Run.continueEndless`, `core/save.ts`, `ui/runStorage.ts`) :
> - **Mode sans fin** : l'écran de victoire propose « Continuer (mode sans fin) » en haut. La même partie repart en préparation (avec la tuile et la carte de la vague 20) ; les vagues 21, 22… sortent du même générateur (budget et PV qui montent déjà) avec en plus **+3 % d'ennemis et +3 % de PV par vague sans fin**, et le **boss final du biome toutes les 10 vagues** (30, 40…). Tuiles, cartes, paris, forge, Roue, Trésorier continuent. La partie ne s'arrête qu'à la défaite. Barre du haut : « 23 · Sans fin ».
> - **Crânes** : la récompense de victoire est donnée une seule fois, à l'écran de victoire (comme avant). Ensuite chaque vague sans fin rapporte **+2 Crânes, versés tout de suite** (bannière), avec un **plafond de 30 par partie** (15 vagues). Versés vague par vague, ils ne se perdent pas si on quitte, et le compteur est dans la sauvegarde : pas de double comptage en rechargeant. L'écran de fin d'une partie sans fin ne montre que ces Crânes-là.
> - **Record** : `bestEndlessWave` par biome dans la sauvegarde du Camp (vague où le château est tombé), affiché sur l'écran des biomes. Champ ajouté sans changer de version : une ancienne sauvegarde lit 0 (testé).
> - **Sauvegarde** : entre deux vagues (dès la vague 1 jouée), à chaque changement (or, tours, tuile, carte, forge, mine…), dans une clé séparée et versionnée du navigateur (`tour-de-chance.run.v1`). Elle contient toute la partie : carte (tuiles, cases, arbres abattus, caractéristiques), tours (niveaux, forge, pitié, mode de visée, kills), mines, extracteurs, reliques, cartes, jetons et pierres, coffres, ruines ouvertes, paris placés et historique, Roue de la préparation, choix en attente (tuile, carte, relique, tours de départ), stats, mode sans fin, **et l'état des 6 flux RNG** : une partie reprise continue exactement comme si elle n'avait pas été arrêtée (testé : mêmes choix → même partie, dans les 3 biomes). Une forge en cours de révélation est appliquée à la reprise. Quitter en pleine vague reprend au début de cette vague (sauvegarde de la préparation). Une nouvelle partie remplace la sauvegarde ; victoire et défaite l'effacent (une victoire continuée est resauvegardée).
> - **Menu** : « Reprendre la partie (Vague 7, Marais des trolls, Menace 1) » au-dessus de « Nouvelle partie ».
> - **Statistiques** : une ligne par partie. Une partie sauvegardée n'envoie rien quand on la quitte ; sa ligne part à sa vraie fin (avec le temps de jeu cumulé, gardé dans la sauvegarde), ou en `abandon` si une nouvelle partie remplace la sauvegarde. Une partie continuée envoie sa ligne `victory`, puis une ligne `endless` à sa fin.
> - **Debug** (F1) : `V` = sauter à la prochaine vague de boss (la 20, puis 30, 40… en sans fin).

### Phase 14 — 🛡️ La Caserne
- [x] Tour Caserne : fait apparaître des soldats qui avancent sur le chemin vers les portails, bloquent et combattent les ennemis au corps à corps.
- [x] Soldats animés, réapparition après leur mort, améliorations (plus de soldats, plus solides).
- [x] Équilibrage des fuites avec le simulateur.

**Terminé quand :** des soldats bloquent et tuent des ennemis sur le chemin, sans rendre le jeu trivial.

> Notes (valeurs dans `data/towers.ts` → `barracks`, `data/soldiers.ts` → `SOLDIERS`, `data/enemies.ts` → `melee` / `maxBlock`, logique dans `core/soldiers.ts`) :
> - **Caserne** (150 or, physique, pas de mana) : 2 soldats de 85 PV, armure 2, 7 dégâts par coup d'épée (1 coup/s), réapparition 9 s. Elle se pose seulement si une case de chemin est à portée (2,5 cases, +10 % par niveau de hauteur) : la plus proche devient le **drapeau de ralliement**. Caserne sélectionnée + clic sur une case de chemin à portée = déplacer le drapeau (gratuit, à tout moment). La forge marche comme ailleurs (Dégâts, Cadence = coups/s, Critique, Portée = portée du ralliement).
> - **Soldats** : chacun a un poste autour du drapeau (4 au plus). Ils interceptent les ennemis dont la route passe par le drapeau, jusqu'à **2 cases en amont** (vers les portails) et 0,6 case en aval, en marchant droit vers eux (vitesse 1,6). Au contact, un soldat **bloque** un ennemi : il s'arrête et frappe en retour (dégâts de mêlée par ennemi, de 2 pour le Trésorier à 55 pour le Seigneur de guerre, ×(1 + 4 % par vague), moins l'armure du soldat, minimum 1). **Un soldat = un ennemi bloqué** ; les autres passent, et un soldat libre aide un camarade (frappe sans bloquer). Crapauds : le saut les fait sortir du blocage. **Boss** : se libèrent au bout de 3 s (Trésorier 1,5 s), puis 4 s sans pouvoir être rebloqués ; le **Bélier n'est jamais bloqué**. Un soldat mort revient à la caserne après son délai ; à la fin de chaque vague tous reviennent soignés, et au début d'une vague ils sont remis à leur poste (c'est ce qui rend la sauvegarde exacte : les soldats ne sont pas sauvegardés, seuls la caserne, ses niveaux et son drapeau le sont). Aucun hasard, sauf le critique de forge (flux `combat`). Les kills des soldats comptent pour la Caserne (stats, télémétrie `killsByTower.barracks`).
> - **Rendu** : fort en rondins avec tente rayée et bannière bleue (pièces d'amélioration : 2e tente, tour de guet, bannière rouge / bouclier, mannequin d'armure, bannière bleue et blason doré), soldats sur le même squelette que les ennemis (casque à plumet, tabard bleu à croix dorée, épée, bouclier rond ; marche + coup d'épée), drapeau de ralliement avec anneau au sol, barre de PV quand blessé, chute à la mort et apparition en « pop » (`render/soldierViews.ts`, `data/soldierLook.ts`). Sons : choc d'épées, soldat à terre, retour, boss qui se libère. Panneau : soldats debout / PV / compte à rebours de retour ; fiche ennemi : « Bloqué par un soldat » ; Grimoire : fiche Caserne et ligne « bloqué / se libère » des ennemis. Le choix de départ affiche les 7 tours sur une ligne.
> - **Départ lent sans Arbalète** : **prime de départ** = de quoi construire 2 exemplaires de la tour de dégâts directs la moins chère du trio (sans tour de dégâts : la moins chère du trio), en plus des 300 or. Sorcier → +200 (500 or), Canon → +100, Arbalète → +0 (affichée sur le choix de départ). Simulateur : en cas de manque d'or au départ, l'IA attend sa tour de dégâts au lieu de poser deux tours de soutien ; sans tour à 100 or elle achète l'Arbalète en premier ; elle construit la Caserne juste après sa tour principale (drapeau sur un virage, couvert par ses tours, à 3 cases au moins du château) et l'améliore comme une tour de dégâts (voie Vétérans). Essais rejetés : Canon à 175 or ou 30 dégâts (le trio de référence montait à 71 % ou s'effondrait en Forteresse), voie Éclats pour l'IA, achat précoce à la vague 2.
>
> | IA gloutonne, Menace 0, 100 parties (Plaine · Marais · Forteresse) | Avant (Phase 13) | Après (Phase 14) |
> |---|---|---|
> | Arbalète, Sorcier, Canon | 61 · 43 · 31 % | 61 · 43 · 31 % |
> | Arbalète, Canon, Glace | 32 · 22 · 35 % | 32 · 22 · 35 % |
> | Arbalète, Feu, Poison | 42 · 17 · 1 % | 42 · 17 · 1 % |
> | Sorcier, Glace, Feu | 1 · 2 · 0 % | 25 · 7 · 0 % |
> | Canon, Poison, Arbalète | 30 · 26 · 18 % | 30 · 26 · 18 % |
> | Arbalète, Sorcier, Glace | 25 · 32 · 23 % | 25 · 32 · 23 % |
> | Sorcier, Canon, Poison | 9 · 5 · 0 % | 6 · 4 · 0 % |
> | Arbalète, Feu, Glace | 26 · 9 · 1 % | 26 · 9 · 1 % |
> | Arbalète, Caserne, Sorcier | — | 25 · 7 · 2 % |
> | Sorcier, Caserne, Feu | — | 55 · 6 · 0 % |
> | Canon, Caserne, Glace | — (0 · 0 · 0 % avant prime et IA) | 10 · 8 · 2 % |
> | Caserne, Feu, Poison | — | 66 · 33 · 1 % |
>
> Menace 3, 40 parties (Plaine · Marais · Forteresse) : Arbalète-Sorcier-Canon 35 · 15 · 5 %, Arbalète-Feu-Poison 15 · 8 · 0 %, Sorcier-Glace-Feu 3 · 3 · 0 %, Sorcier-Canon-Poison 0 · 0 · 0 %, Sorcier-Caserne-Feu 48 · 3 · 0 %, Caserne-Feu-Poison 60 · 18 · 0 %, Canon-Caserne-Glace 13 · 0 · 0 %. L'ordre Plaine > Marais > Forteresse est gardé partout. Dégâts par or investi : Arbalète 17, Canon 20, Sorcier 17, Feu 17, Poison 21, Glace 5, Caserne 7 (sa valeur est le blocage : elle fait 19 % des dégâts là où elle est construite).
> - **À surveiller** : la Caserne est **forte en Plaine** (Caserne-Feu-Poison 66 % en M0 et 60 % en M3, la Menace la touche peu car un ennemi bloqué ne profite pas de +5 % de vitesse) et **faible en Forteresse** (Béliers imblocables, orcs à bouclier armure 5) : c'est voulu (un rôle = une réponse, pas la seule), mais à confirmer en playtest ; si elle domine, baisser d'abord les PV des soldats (`soldiers.hp`) ou monter `enemyMeleePerWave`. Les trios menés par le Canon sans Arbalète restent difficiles (6-10 % en Plaine) : le Canon est une tour de groupes, il a besoin d'un tireur à cible unique ou d'une Caserne pour regrouper les ennemis.

### Casino (après playtest : « la Roue du Chaman est inutile et peu mise en avant »)
> - La Roue du Chaman est remplacée par un **Casino** : gros bouton animé « Casino » à chaque préparation, qui ouvre une salle avec 3 jeux, chances et gains affichés à chaque table, fermeture toujours possible, fermé pendant les vagues. **Machine à sous** (règles et gains inchangés, Œil du Chaman compris), **Roulette** européenne (Rouge/Noir/Pair/Impair/Manque/Passe ×2, Douzaine ×3, Plein ×36, mise comprise ; limite 200 or par lancer ; historique des tirages), **Blackjack** (sabot infini, croupier reste sur tous les 17, blackjack ×2,5, victoire ×2, égalité = mise rendue, Tirer / Rester / Doubler, mise max 100). Jetons de 10 / 25 / 50 / 100 or (`data/casino.ts`), logique dans `core/casino.ts` sur le flux RNG `gamble`.
> - **Jeton offert** : dès la vague 3, chaque préparation offre un jeton de 10 or à miser (roulette ou blackjack), perdu s'il n'est pas joué ; le bouton pulse tant qu'il attend. Une main de blackjack en cours est sauvegardée avec la partie, et jouée « Rester » si la vague est lancée.
> - Simulateur (IA prudente « greedy », 100 parties par biome, M0) : sans jeton 66 / 53 / 29 % de victoires, jeton de 10 or 68 / 57 / 32 %, de 15 or 72 / 61 / 34 % (gardé à 10). Espérance mesurée : roulette 0,94-0,97, blackjack de l'IA (tirer sous 17, doubler sur 10-11) 0,99-1,02 par or misé.

---

## 5. Backlog après le prototype (idées à garder)
- **Sanctuaires de fortune** : bâtiments rares à construire (ou à trouver sur des tuiles) qui donnent des points de chance de forge aux tours proches, comme l'Autel de forge. Variantes possibles : un sanctuaire par stat (+chance seulement sur les rolls de Dégâts, etc.).
- Méta-progression : voir §3.12 et Phase 7b. Idées de suite : nouvelles tours et reliques à débloquer au Camp, cosmétiques.
- Nouvelles tours : Tour Dé (dégâts d6/d20), Tour Pile ou Face (buff ou debuff des voisines), Tour Jackpot (cagnotte qui explose), Hutte du Gobelin marchand (ferme d'or à forte variance).
- **Contrats du Diable** : accepter un malus en échange de récompenses ×3.
- **Séries de paris** : un multiplicateur qui monte à chaque pari gagné d'affilée.
- Héros (comme dans BTD6) : un Seigneur nain, une Sorcière...
- Biomes : voir §3.13 et Phases 8b / 8c. Idées de suite : un 4e biome, un mode « Expédition » qui enchaîne les 3 biomes dans une seule longue partie.
- Génération de l'intérieur des tuiles par Wave Function Collapse, au lieu des gabarits faits à la main.
- Tuiles qui ne sont pas du chemin (forêts, lacs) posables pour gagner de l'espace de construction sans ajouter de portail.
- Défis quotidiens avec un seed commun et un classement.
- Vrais graphismes (pixel art) et musique.
- Export desktop (Tauri/Electron) et publication sur itch.io ou Steam.

---

## 6. Garde-fous de design (à relire en cas de doute)
- ❌ Jamais d'argent réel, de lootbox payante ou de monnaie achetable.
- ✅ Toutes les probabilités sont affichées et justes, et le RNG est testé.
- ✅ Les ennemis et les tours de base sont **déterministes** : le gambling est une couche d'options et de récompenses, pas une source d'injustice.
- ✅ Il existe toujours une option sûre : l'upgrade normal, refuser le pari, ignorer la machine à sous.
- ✅ La pitié et les protections évitent de ruiner un run sur une seule série de malchance.
