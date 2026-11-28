# Mettre le jeu en ligne et récolter les statistiques

Deux étapes, à faire une seule fois. Compter environ 15 minutes en tout.

## 1. Le tableur qui reçoit les statistiques (Google Sheets)

À la fin de chaque partie (gagnée, perdue ou abandonnée), le jeu envoie **une ligne anonyme** : biome, Menace, vague atteinte, durée, or, tours, forge, paris, Roue du Chaman, reliques… Aucune donnée personnelle : seulement un identifiant aléatoire par navigateur. Chaque testeur peut couper l'envoi depuis le menu.

1. Va sur <https://sheets.google.com> et crée un tableur vide, par exemple « Tower Gambler — Playtest ».
2. Menu **Extensions > Apps Script**. Un éditeur de code s'ouvre.
3. Efface tout le contenu du fichier `Code.gs` et colle à la place le contenu de [`docs/stats/Code.gs`](stats/Code.gs). Clique sur l'icône **Enregistrer** (la disquette).
4. En haut à droite : **Déployer > Nouveau déploiement**.
   - Roue dentée à côté de « Sélectionner le type » : choisis **Application Web**.
   - « Exécuter en tant que » : **Moi**.
   - « Qui a accès » : **Tout le monde**.
   - Clique sur **Déployer**, puis autorise l'accès à ton compte quand Google le demande. Google affiche « Google n'a pas validé cette application » : clique sur **Paramètres avancés**, puis **Accéder au projet (non sécurisé)**. C'est normal, c'est ton propre script.
5. Copie l'**URL de l'application Web** (elle se termine par `/exec`) et **donne-la à Claude**, qui la mettra dans le jeu (`src/telemetry/config.ts`).

Pour vérifier : ouvre cette URL dans ton navigateur. Le message « réception des statistiques active » doit s'afficher. Les lignes arrivent dans l'onglet **Parties** du tableur.

## 2. Mettre le jeu en ligne (GitHub Pages)

GitHub Pages héberge gratuitement le jeu. À chaque enregistrement du code envoyé sur GitHub, le jeu en ligne se met à jour tout seul (environ 2 minutes). Le fichier `.github/workflows/deploy.yml` s'en occupe.

⚠️ En version gratuite, GitHub Pages demande un **dépôt public** : n'importe qui pourra voir le code source du jeu (mais pas le modifier). L'adresse du jeu ne sera connue que des gens à qui tu la donnes.

1. Ouvre **GitHub Desktop**, puis **File > Add local repository…** et choisis le dossier `Documents\GitHub\Tower Gamble`.
2. Clique sur **Publish repository**. **Décoche** « Keep this code private », puis clique sur **Publish repository**.
3. Sur <https://github.com>, ouvre ton dépôt **Tower-Gamble**, puis **Settings > Pages**. Dans « Build and deployment » > « Source », choisis **GitHub Actions**.
4. Onglet **Actions** du dépôt : attends que « Deploy to GitHub Pages » soit vert, environ 2 minutes. Si rien ne démarre, clique sur **Deploy to GitHub Pages > Run workflow**.
5. Le jeu est en ligne à l'adresse **`https://<ton-pseudo>.github.io/Tower-Gamble/`**. Envoie ce lien à tes testeurs.

Ensuite, à chaque nouvelle version : dans GitHub Desktop, clique sur **Push origin**. Le site se met à jour tout seul.

## Lire les statistiques

Dans le tableur, chaque ligne est une partie. Colonnes utiles :

- `result` : `victory`, `defeat`, `abandon`, ou `endless` (fin d'une partie continuée en mode sans fin après sa victoire : cette partie a aussi envoyé sa ligne `victory`).
- `wave` : vague atteinte. `biome` et `threat` : où et à quelle difficulté.
- `minutes` : durée réelle de la partie. `fast_share` : part du temps passée en vitesse ×2 ou ×4.
- `bets`, `bets_won`, `bets_net` : paris placés, gagnés, et bilan en or.
- `slot_spins`, `slot_net` : tirages de la Roue du Chaman et bilan en or.
- `forge_rolls`, `forge_kept`, `forge_legendaries` : utilisation de la forge.
- `player` : identifiant anonyme du testeur, pour compter ses parties.
- `version` : la version du jeu, pour comparer avant et après un réglage.

Astuce : **Insertion > Tableau croisé dynamique** permet de voir par exemple la vague moyenne atteinte par biome.
