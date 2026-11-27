import { FORGE, FORGE_TIERS } from './forge';
import { META } from './meta';

/** Player-facing explanations shown in tooltips (ROADMAP 8: every % and effect explained). */
export const HELP = {
  forge: `Forge de bonus : chaque tour a 4 emplacements (Dégâts, Cadence, Critique, Portée). :dice: tire un palier au hasard pour un emplacement, avec les chances affichées dessous (${FORGE_TIERS.map((t) => t.name).join(' → ')}). Si le nouveau palier est meilleur, il remplace l'ancien ; sinon rien ne change : on ne perd jamais un bonus, seulement l'or du tirage. Le prix monte à chaque tirage sur le même emplacement.`,
  forgeOdds:
    'Chances du prochain tirage sur cette tour, par palier. La chance :clover: (autel de forge, Fer à cheval) rend les paliers Rare, Épique et Légendaire plus fréquents.',
  forgePity: `Pitié : après ${FORGE.pityAfter} tirages de suite sans Rare ou mieux sur cette tour, le suivant est garanti au moins Rare.`,
  bets: 'Paris de la vague (facultatifs) : avant de lancer la vague, pariez sur votre performance. La mise est retirée tout de suite et bloquée :lock:. Défi réussi : vous recevez mise × cote (la mise est comprise). Défi raté : la mise est perdue. Ne pas parier est toujours possible.',
  slots:
    "Roue du Chaman (facultative) : chaque tirage coûte de l'or, un peu plus à chaque vague. Les 3 rouleaux sont indépendants, avec la probabilité de chaque symbole affichée ; les gains sont dans le tableau. En moyenne, la roue rend environ 15 % de moins que ce qu'elle coûte : c'est pour le frisson et les gros coups, pas un placement.",
  gold: "Or : pour construire, améliorer et tenter sa chance. :lock: = or misé sur un pari, bloqué jusqu'à la fin de la vague.",
  forgeItems:
    'Jetons de forge :hammer: : un tirage de forge gratuit (sans faire monter le prix). Pierres de fortune :gem: : le prochain tirage de forge est au moins Rare.',
  warChest: `Coffre de guerre : une roulette tire d'abord une rareté (chances affichées), puis un bonus permanent de cette rareté qui gagne un niveau. Un bonus déjà au maximum rend ${Math.floor(META.chestCost * META.duplicateRefund)} :skull:. Après ${META.pityAfter} coffres sans Épique ni Légendaire, le suivant est au moins Épique.`,
} as const;
