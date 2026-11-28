# Tower Gamble — « Tower Gambler »

Tower defense roguelite 3D low-poly avec une couche de gambling 100 % in-game.
**La spécification complète et les phases sont dans [ROADMAP.md](ROADMAP.md) : la lire avant toute tâche.**

## Méthode

- On travaille **une phase à la fois** (ROADMAP §4). N'implémenter que la phase demandée.
- En fin de phase : vérifier les critères « Terminé quand », cocher les cases `[ ]` dans ROADMAP.md, puis commit `Phase N: ...`.
- L'utilisateur parle français : répondre en français. Le code et les commentaires sont en anglais, les textes affichés au joueur en français.

## Commandes

- `npm run dev` : serveur de dev Vite
- `npm test` : tests Vitest (logique pure, dans `tests/`)
- `npm run sim` : simulateur headless (Phase 9, `scripts/sim.ts`, IA dans `src/sim/ai.ts`). Joue N parties avec des IA (`greedy`, `cautious`, `gambler`) et écrit un CSV dans `sim-results/` (ignoré par git) + un résumé. Ex. : `npm run sim -- --runs 40 --biome all --threat 0-5 --strategy greedy,gambler --seed-start 1`. Tours de départ : `--trio crossbow,ice,fire` (plusieurs séparés par `/`) ou `--trio all` (trios de `SIM_AI.trios`) ; le résumé donne aussi les dégâts par or investi de chaque tour.
- `npm run typecheck` · `npm run lint` · `npm run format`
- `npm run build` : typecheck + build de production

## Débogage

- En dev (`npm run dev`), la partie en cours est exposée dans la console du navigateur via `window.tdc` (`tdc.run`, `tdc.loop`…). Pratique pour avancer la simulation à la main : `tdc.run.tick(1/60)`. Choix des tours de départ sans le menu : `tdc.run.chooseStartingTowers(['crossbow', 'ice', 'fire'])`.
- Touche F1 : panneau debug. Avec le panneau ouvert : `G` = +500 or, `K` = tuer tous les ennemis, `U` = débloquer les tours, `T` = ajouter une tuile, `P` = flèches « case suivante », `J` = +3 jetons et pierres, `O` = forcer le palier de forge, `B` = forcer les paris, `Y` = Trésorier, `L` = forcer le loot, `R` = +1 relique, `M` = forcer la Roue du Chaman, `N` = mana normal / à sec / illimité, `V` = sauter à la prochaine vague de boss (20, puis 30, 40… en mode sans fin). `window.tdcCamera` donne accès à la caméra. `window.tdcMeta` = progression du Camp (ex. `tdcMeta.skulls = 500`). La partie en cours est sauvegardée entre les vagues dans `localStorage['tour-de-chance.run.v1']` (effacer la clé pour retirer « Reprendre la partie »).

## Règles d'architecture (non négociables)

1. **`src/core/` = logique pure** : aucun import de `three`, du DOM, ni de `render/`, `ui/`, `audio/` (règle ESLint `no-restricted-imports`). Tout doit y être testable et simulable sans navigateur.
2. **Data-driven** : toutes les valeurs d'équilibrage dans `src/data/*.ts` (objets typés). Pas de nombre magique dans la logique. Les réglages visuels vont dans `src/data/render.ts`.
3. **RNG seedé** : uniquement via `createRunRng(seed)` (`core/rng.ts`) et ses flux séparés `map`, `waves`, `combat`, `gamble`, `loot`, `mana` (sources de mana des nouvelles tuiles). Jamais `Math.random()` dans `core/` (sauf `randomSeed()`). Un tirage sur un flux ne doit jamais décaler un autre flux.
4. **Bus d'événements** (`core/events.ts`) : la logique émet, l'UI / l'audio / le rendu écoutent. Ajouter les nouveaux événements à l'interface `GameEvents`.
5. **Boucle à pas fixe** (`core/gameLoop.ts`, 60 Hz) : la logique avance en `dt` constant, avec pause et vitesse ×2. Le rendu appelle `loop.advance(ms)`.
6. **Coordonnées** : la logique travaille en grille (`x`, `z` entiers, hauteur `h`). Seul `render/coords.ts` (`GridSpace`) convertit en coordonnées monde.

## Règles 3D

- Terrain : un `InstancedMesh` par type de bloc, jamais un mesh par cube. Projectiles et effets : pool d'objets.
- Graphismes : primitives Three.js (`MeshLambertMaterial`), pas de modèles ni d'images importés. Les textures sont de petites textures pixel art générées par le code (`CanvasTexture`, filtre `NearestFilter`).
- Interface : pas d'emoji ; les icônes pixel art viennent de `src/ui/icons.ts`.
- Caméra (`render/camera.ts`) : touches en **codes physiques** (`KeyW`, `KeyQ`…), ce qui gère QWERTY et AZERTY d'un coup.
- Interface : HTML/CSS en overlay dans `#ui` (`src/ui/`).

## Garde-fous de design

Jamais d'argent réel. Probabilités toujours affichées. Tours et ennemis de base déterministes. Toujours une option sûre. Voir ROADMAP §6.
