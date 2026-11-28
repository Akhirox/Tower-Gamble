import { CASINO } from './casino';
import { FORGE, FORGE_TIERS } from './forge';
import { EXTRACTOR, MANA } from './mana';
import { META } from './meta';
import { SOLDIERS } from './soldiers';
import { MINE } from './tiles';
import { ENDLESS, WAVE_GEN } from './waves';

const pct = (v: number) => `${Math.round(v * 100)} %`;
const num = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');

/** Player-facing explanations shown in tooltips (ROADMAP 8: every % and effect explained). */
export const HELP = {
  barracks: `Caserne : ses soldats se postent sur le drapeau de ralliement (la case de chemin la plus proche, déplaçable en cliquant sur le chemin quand la caserne est sélectionnée). Ils remontent le chemin jusqu'à ${num(SOLDIERS.leash)} cases vers les portails pour intercepter les ennemis. Un soldat au contact BLOQUE un ennemi : il s'arrête et se bat. Un soldat ne bloque qu'un ennemi, les autres passent. Les crapauds sautent par-dessus, les boss se libèrent au bout de quelques secondes et le Bélier ne s'arrête jamais. Un soldat tombé ne revient JAMAIS ; les survivants retrouvent leurs PV entre deux vagues. Une caserne dont tous les soldats sont tombés ne sert plus à rien.`,
  forge: `Forge de bonus : chaque tour a 4 emplacements (Dégâts, Cadence, Critique, Portée). :dice: tire un palier au hasard pour un emplacement, avec les chances affichées dessous (${FORGE_TIERS.map((t) => t.name).join(' → ')}). Si le nouveau palier est meilleur, il remplace l'ancien ; sinon rien ne change : on ne perd jamais un bonus, seulement l'or du tirage. Le prix monte à chaque tirage sur le même emplacement.`,
  forgeOdds:
    'Chances du prochain tirage sur cette tour, par palier. La chance :clover: (autel de forge, Fer à cheval) rend les paliers Rare, Épique et Légendaire plus fréquents.',
  forgePity: `Pitié : après ${FORGE.pityAfter} tirages de suite sans Rare ou mieux sur cette tour, le suivant est garanti au moins Rare.`,
  bets: 'Paris de la vague (facultatifs) : avant de lancer la vague, pariez sur votre performance. La mise est retirée tout de suite et bloquée :lock:. Défi réussi : vous recevez mise × cote (la mise est comprise). Défi raté : la mise est perdue. Ne pas parier est toujours possible.',
  slots:
    "Machine à sous (facultative) : chaque tirage coûte de l'or, un peu plus à chaque vague. Les 3 rouleaux sont indépendants, avec la probabilité de chaque symbole affichée ; les gains sont dans le tableau. En moyenne, la machine rend environ 15 % de moins que ce qu'elle coûte : c'est pour le frisson et les gros coups, pas un placement.",
  casino: `Casino (facultatif, entre deux vagues) : misez votre or à la machine à sous, à la roulette ou au blackjack. Les gains et les probabilités sont affichés à chaque table ; en moyenne la banque garde un petit avantage. La mise est retirée tout de suite et le gain (mise comprise) est payé aussitôt. Dès la vague ${CASINO.freeChipFromWave}, chaque préparation offre un jeton de ${CASINO.freeChipValue} :coin: à miser à la roulette ou au blackjack (perdu s'il n'est pas joué avant la vague). Une main de blackjack en cours au lancement de la vague est jouée « Rester ». Fermer le casino est toujours possible.`,
  gold: "Or : pour construire, améliorer et tenter sa chance. :lock: = or misé sur un pari, bloqué jusqu'à la fin de la vague.",
  forgeItems:
    'Jetons de forge :hammer: : un tirage de forge gratuit (sans faire monter le prix). Pierres de fortune :gem: : le prochain tirage de forge est au moins Rare.',
  warChest: `Coffre de guerre : une roulette tire d'abord une rareté (chances affichées), puis un bonus permanent de cette rareté qui gagne un niveau. Un bonus déjà au maximum rend ${Math.floor(META.chestCost * META.duplicateRefund)} :skull:. Après ${META.pityAfter} coffres sans Épique ni Légendaire, le suivant est au moins Épique.`,
  mana: `Mana : pendant les vagues, les tours magiques (Sorcier ${num(MANA.upkeep.wizard)}/s, Glace ${num(MANA.upkeep.ice)}/s, Feu ${num(MANA.upkeep.fire)}/s, Poison ${num(MANA.upkeep.poison)}/s) consomment du mana ; l'Arbalète, le Canon et la Caserne n'en consomment pas. Le château produit ${num(MANA.castleProduction)} mana/s et garde une réserve de ${MANA.reserve} mana, remplie avant chaque vague. Chaque Extracteur ajoute ${num(EXTRACTOR.manaPerSecond)} mana/s sur une source de mana, ${num(EXTRACTOR.manaPerSecond * EXTRACTOR.offSourceMult)} mana/s sur une autre case libre. S'il manque du mana, TOUTES les tours magiques tournent à la même efficacité (production ÷ consommation) : 70 % de mana = 70 % de cadence. Jamais moins de ${pct(MANA.minEfficiency)}. Améliorer une tour magique ne coûte pas de mana en plus.`,
  unstableVein: `Filon instable (facultatif) : la mine rapporte ×${num(MINE.unstable.goldMult)} d'or, mais après chaque vague elle a ${pct(MINE.unstable.collapseChance)} de chances de s'effondrer : elle retombe au niveau ${MINE.unstable.collapseLevel} et le filon redevient stable. Le filon stable (sans risque) reste toujours possible et on peut changer d'avis à tout moment.`,
  endless: `Mode sans fin : après une victoire (vague ${WAVE_GEN.totalWaves}), « Continuer » poursuit la même partie avec les vagues ${WAVE_GEN.totalWaves + 1}, ${WAVE_GEN.totalWaves + 2}… de plus en plus dures (+${pct(ENDLESS.budgetRampPerWave)} d'ennemis et +${pct(ENDLESS.hpRampPerWave)} de PV par vague en plus de la hausse normale), avec le boss final du biome toutes les ${ENDLESS.bossEvery} vagues. Tuiles, cartes, paris, forge et Casino continuent. La partie s'arrête à la défaite. Les Crânes de la victoire sont gagnés une fois ; chaque vague sans fin rapporte ${META.endlessSkullsPerWave} :skull: de plus (au plus ${META.endlessSkullCap} par partie). Le record de vague sans fin de chaque biome est gardé.`,
  save: 'Sauvegarde automatique : entre deux vagues, la partie est enregistrée dans le navigateur. Au menu, « Reprendre la partie » la relance là où elle en était (même carte, mêmes tours, mêmes tirages à venir). Quitter en pleine vague reprend au début de cette vague. Lancer une nouvelle partie remplace la sauvegarde.',
} as const;
