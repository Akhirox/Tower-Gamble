import { upgradeCost } from '../core/towers';
import {
  isMagicTower,
  manaUpkeep,
  MINE_MAX_LEVEL,
  mineIncome,
  mineUpgradeCost,
} from '../core/mana';
import { EXTRACTOR, MANA } from '../data/mana';
import { BETS, type BetId } from '../data/bets';
import { BIOME_ORDER, BIOMES, type BiomeId } from '../data/biomes';
import { CARDS, type CardId } from '../data/cards';
import { ENEMIES, type EnemyId } from '../data/enemies';
import { FORGE, FORGE_STAT_DEFS, FORGE_TIERS, type ForgeStat } from '../data/forge';
import { HELP } from '../data/help';
import { LOOT_ORDER, LOOT_TABLE } from '../data/loot';
import { DECOR, type DecorId } from '../data/map';
import { META, META_RARITIES, PERK_ORDER, PERKS } from '../data/meta';
import { RELICS, type RelicId } from '../data/relics';
import { SLOT_SYMBOL_DEFS, SLOT_SYMBOLS, SLOTS } from '../data/slots';
import { BLACKJACK, CASINO, ROULETTE } from '../data/casino';
import { THREAT_LEVELS } from '../data/threat';
import { FEATURES, MINE, type FeatureId } from '../data/tiles';
import { ALL_TOWERS, TOWER_UNLOCK, TOWERS } from '../data/towers';
import { enemyPortrait, towerPortrait } from '../render/portraits';
import { enemyAbilities } from './enemyTraits';

type TabId =
  | 'towers'
  | 'enemies'
  | 'biomes'
  | 'cells'
  | 'mana'
  | 'forge'
  | 'bets'
  | 'casino'
  | 'relics'
  | 'cards'
  | 'treasure'
  | 'chests';

const TABS: readonly { id: TabId; label: string }[] = [
  { id: 'towers', label: ':castle: Tours' },
  { id: 'enemies', label: ':skull: Ennemis' },
  { id: 'biomes', label: ':map: Biomes et Menaces' },
  { id: 'cells', label: ':mountain: Cases spéciales' },
  { id: 'mana', label: ':mana: Mana' },
  { id: 'forge', label: ':hammer: Forge' },
  { id: 'bets', label: ':target: Paris' },
  { id: 'casino', label: ':dice: Casino' },
  { id: 'relics', label: ':urn: Reliques' },
  { id: 'cards', label: ':pawn: Cartes' },
  { id: 'treasure', label: ':chest: Trésor' },
  { id: 'chests', label: ':sack: Coffres' },
];

/** Enemies in the order the player meets them, biome by biome. */
const ENEMY_ORDER: readonly EnemyId[] = [
  'goblin',
  'wolf',
  'orc',
  'shaman',
  'troll',
  'warlord',
  'treasurer',
  'toad',
  'witch',
  'swampTroll',
  'trollKing',
  'shieldOrc',
  'drummer',
  'ram',
  'overlord',
];

/** Special cells explained in the Grimoire (decor with an effect). */
const SPECIAL_DECOR: readonly DecorId[] = [
  'tree',
  'bog',
  'islet',
  'mist',
  'lava',
  'rampart',
  'orcForge',
];

const pct = (v: number) => `${Math.round(v * 100)} %`;
const num = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');

function stat(label: string, value: string | number): string {
  return `<div class="codex-stat"><span>${label}</span><b>${value}</b></div>`;
}

function card(opts: {
  title: string;
  icon?: string;
  portrait?: string;
  tags?: readonly string[];
  accent?: string | undefined;
  body: string;
}): string {
  const visual = opts.portrait
    ? `<img class="codex-card__portrait" src="${opts.portrait}" alt="" />`
    : opts.icon
      ? `<span class="codex-card__icon">${opts.icon}</span>`
      : '';
  const tags = (opts.tags ?? []).map((t) => `<span class="codex-tag">${t}</span>`).join('');
  return `
    <article class="codex-card" ${opts.accent ? `style="--accent-c:${opts.accent}"` : ''}>
      <header class="codex-card__head">
        ${visual}
        <div>
          <h3 class="codex-card__title">${opts.title}</h3>
          <div class="codex-card__tags">${tags}</div>
        </div>
      </header>
      <div class="codex-card__body">${opts.body}</div>
    </article>`;
}

function biomesOf(id: EnemyId): string[] {
  if (ENEMIES[id].treasurer) return ['Tous les biomes (rare)'];
  return BIOME_ORDER.filter(
    (b: BiomeId) =>
      BIOMES[b].playable &&
      (BIOMES[b].enemies.includes(id) || Object.values(BIOMES[b].bosses).includes(id)),
  ).map((b) => `${BIOMES[b].icon} ${BIOMES[b].name}`);
}

function towersTab(): string {
  return ALL_TOWERS.map((id) => {
    const t = TOWERS[id];
    const extras: string[] = [];
    if (t.splashRadius) extras.push(stat('Zone', `${num(t.splashRadius)} case`));
    if (t.chainTargets) extras.push(stat('Rebonds', `${t.chainTargets} cibles`));
    if (t.stunChance) extras.push(stat('Étourdit', pct(t.stunChance)));
    if (t.slow) extras.push(stat('Ralentit', `${pct(t.slow)} · ${num(t.slowDuration ?? 0)} s`));
    if (t.burnDps) extras.push(stat('Brûlure', `${t.burnDps}/s · ${num(t.burnDuration ?? 0)} s`));
    if (t.healReduction) extras.push(stat('Soins reçus', `−${pct(t.healReduction)}`));
    if (t.soldiers) {
      extras.push(stat('Soldats', `${t.soldiers.count}`));
      extras.push(stat('PV / armure', `${t.soldiers.hp} · ${t.soldiers.armor}`));
      extras.push(stat('Retour', 'jamais'));
    }
    extras.push(
      stat(
        'Mana',
        isMagicTower(id) ? `:mana: ${num(manaUpkeep(id))} / s en vague` : 'Aucun (pas magique)',
      ),
    );
    const paths = t.paths
      .map(
        (p, pi) => `
        <div class="codex-path codex-path--${pi === 0 ? 'a' : 'b'}">
          <h4>Voie ${pi === 0 ? 'A' : 'B'} : ${p.name}</h4>
          <ol>${p.levels
            .map(
              (l, li) =>
                `<li><b>${l.name}</b> <span class="codex-cost">:coin: ${upgradeCost(id, li + 1)}</span><br />${l.description}</li>`,
            )
            .join('')}</ol>
        </div>`,
      )
      .join('');
    return card({
      title: t.name,
      portrait: towerPortrait(id),
      tags: [
        t.role,
        ...(isMagicTower(id) ? [':mana: Tour magique'] : []),
        t.attack === 'aura'
          ? 'Poison (ignore l’armure)'
          : t.damageType === 'magic'
            ? 'Magique (ignore l’armure)'
            : 'Physique',
      ],
      body: `
        <p class="codex-desc">${t.description}</p>
        ${t.attack === 'melee' ? `<p class="codex-note">:swords: ${HELP.barracks}</p>` : ''}
        <div class="codex-stats">
          ${stat('Coût', `:coin: ${t.cost}`)}
          ${t.attack === 'aura' ? stat('Dégâts / s', num(t.damage * t.fireRate)) : stat('Dégâts', t.damage)}
          ${t.attack === 'aura' ? '' : stat(t.attack === 'melee' ? 'Coups / s' : 'Tirs / s', num(t.fireRate))}
          ${stat(t.attack === 'melee' ? 'Ralliement' : 'Portée', `${num(t.range)} cases`)}
          ${extras.join('')}
        </div>
        <div class="codex-paths">${paths}</div>
        <p class="codex-note">Une seule voie peut dépasser le niveau 1 : l’autre se verrouille. Au départ, vous choisissez ${TOWER_UNLOCK.startingChoices} tours ; les autres s’achètent pendant la partie (:unlock: ${TOWER_UNLOCK.basePrice} or, +${TOWER_UNLOCK.priceStep} à chaque déblocage).</p>`,
    });
  }).join('');
}

function enemiesTab(): string {
  return ENEMY_ORDER.map((id) => {
    const e = ENEMIES[id];
    const tags = [
      ...(e.boss ? [':crown: Boss'] : []),
      ...(e.treasurer ? [':sack: Rare'] : []),
      ...biomesOf(id),
    ];
    return card({
      title: e.name,
      portrait: enemyPortrait(id),
      tags,
      accent: e.boss ? '#ffb020' : undefined,
      body: `
        <div class="codex-stats">
          ${stat('PV (vague 1)', e.hp)}
          ${stat('Vitesse', `${num(e.speed)} case/s`)}
          ${stat('Armure', e.armor)}
          ${stat('Dégâts au château', e.castleDamage)}
          ${stat('Or', e.gold)}
          ${stat('Arrive dès', `vague ${e.fromWave}`)}
        </div>
        <ul class="codex-list">${enemyAbilities(e)
          .map((a) => `<li>${a}</li>`)
          .join('')}</ul>`,
    });
  }).join('');
}

function biomesTab(): string {
  const biomes = BIOME_ORDER.map((id) => {
    const b = BIOMES[id];
    return card({
      title: `${b.icon} ${b.name}`,
      tags: [`Crânes d’or ×${num(b.skullMult)}`],
      body: `<p class="codex-desc">${b.description}</p>
        <ul class="codex-list">${b.features.map((f) => `<li>${f}</li>`).join('')}</ul>`,
    });
  }).join('');
  const threats = `
    <article class="codex-card codex-card--wide">
      <h3 class="codex-card__title">:skull: Niveaux de Menace</h3>
      <p class="codex-desc">Optionnels, dans chaque biome. Chaque niveau ajoute son malus à ceux d’avant et rapporte plus de Crânes d’or. Gagner un biome débloque le niveau suivant, et gagner en Menace 0 débloque le biome suivant.</p>
      <table class="codex-table">
        <tr><th>Menace</th><th>Ce qui s’ajoute</th><th>Crânes</th></tr>
        ${THREAT_LEVELS.map((t, i) => `<tr><td>${i}</td><td>${t.label}</td><td>×${num(t.skullMult)}</td></tr>`).join('')}
      </table>
    </article>`;
  const endless = `
    <article class="codex-card codex-card--wide">
      <h3 class="codex-card__title">:infinity: Mode sans fin et sauvegarde</h3>
      <p class="codex-desc">${HELP.endless}</p>
      <p class="codex-desc">${HELP.save}</p>
    </article>`;
  return biomes + threats + endless;
}

function cellsTab(): string {
  const decor = SPECIAL_DECOR.map((id) => {
    const d = DECOR[id];
    const tags: string[] = [];
    if (d.blocking) tags.push('Bloque la construction');
    if (d.clearCost) tags.push(`Abattre : :coin: ${d.clearCost}`);
    if (d.rangeMult) tags.push(`Portée ×${num(d.rangeMult)}`);
    return card({
      title: d.name,
      tags,
      body: `<p class="codex-desc">${d.description ?? 'Bloque la case. On peut l’abattre pour construire à la place.'}</p>`,
    });
  }).join('');
  const features = (Object.keys(FEATURES) as FeatureId[])
    .map((id) => {
      const f = FEATURES[id];
      return card({
        title: f.name,
        icon: f.icon,
        tags: ['Tuile rare', ...(f.blocksTowers ? ['Bloque la construction'] : [])],
        body: `<p class="codex-desc">${f.description}</p>${id === 'goldVein' ? mineDetails() : ''}${id === 'manaSource' ? `<p class="codex-note">Extracteur : :coin: ${EXTRACTOR.cost}, +${num(EXTRACTOR.manaPerSecond)} mana par seconde de vague. Voir l’onglet Mana.</p>` : ''}`,
      });
    })
    .join('');
  return decor + features;
}

/** Mine levels and the unstable vein, for the gold vein card. */
function mineDetails(): string {
  const u = MINE.unstable;
  const rows = Array.from({ length: MINE_MAX_LEVEL }, (_, i) => {
    const level = i + 1;
    const price = level === 1 ? MINE.cost : mineUpgradeCost(level - 1);
    const unstable = level >= u.fromLevel ? `+${mineIncome(level, true)}` : '—';
    return `<tr><td>${level}</td><td>:coin: ${price}</td><td>+${mineIncome(level)}</td><td>${unstable}</td></tr>`;
  }).join('');
  return `
    <table class="codex-table">
      <tr><th>Niveau</th><th>Prix</th><th>Or / vague</th><th>Instable</th></tr>
      ${rows}
    </table>
    <p class="codex-note">:dice: ${HELP.unstableVein}</p>`;
}

function manaTab(): string {
  const towers = ALL_TOWERS.map(
    (id) =>
      `<tr><td>${TOWERS[id].name}</td><td>${isMagicTower(id) ? `${num(manaUpkeep(id))} / s` : '—'}</td></tr>`,
  ).join('');
  const example = (supply: number) =>
    `<li>${pct(supply)} du mana nécessaire → cadence à ${pct(Math.max(MANA.minEfficiency, supply))}</li>`;
  return `
    <article class="codex-card codex-card--wide">
      <h3 class="codex-card__title">:mana: Le mana</h3>
      <p class="codex-desc">${HELP.mana}</p>
      <div class="codex-cols">
        <table class="codex-table">
          <tr><th>Tour</th><th>Consommation</th></tr>
          ${towers}
        </table>
        <table class="codex-table">
          <tr><th>Source</th><th>Production</th></tr>
          <tr><td>:castle: Château</td><td>${num(MANA.castleProduction)} / s</td></tr>
          <tr><td>:mana: Extracteur (:coin: ${EXTRACTOR.cost})</td><td>+${num(EXTRACTOR.manaPerSecond)} / s chacun</td></tr>
          <tr><td>Réserve du château</td><td>${MANA.reserve} mana, remplie avant chaque vague</td></tr>
        </table>
      </div>
      <ul class="codex-list">
        ${example(1)}${example(0.7)}${example(0.5)}${example(0.1)}
        <li>Les sources de mana apparaissent sur les tuiles Peu communes et Rares, dans tous les biomes. Sans source, le château suffit pour 3 ou 4 tours magiques.</li>
        <li>Une tour magique améliorée ne consomme pas plus : mieux vaut peu de tours magiques bien améliorées qu’une forêt de petites.</li>
      </ul>
    </article>`;
}

function forgeTab(): string {
  const tiers = FORGE_TIERS.map(
    (t) =>
      `<tr style="--tier:${t.color}"><td><span class="codex-tier">${t.name}</span></td><td>${t.weight} %</td>${(
        Object.keys(FORGE_STAT_DEFS) as ForgeStat[]
      )
        .map(
          (s) =>
            `<td>${s === 'crit' ? '' : '+'}${pct(FORGE_STAT_DEFS[s].values[FORGE_TIERS.indexOf(t)] ?? 0)}</td>`,
        )
        .join('')}</tr>`,
  ).join('');
  const head = (Object.keys(FORGE_STAT_DEFS) as ForgeStat[])
    .map((s) => `<th>${FORGE_STAT_DEFS[s].icon} ${FORGE_STAT_DEFS[s].name}</th>`)
    .join('');
  return `
    <article class="codex-card codex-card--wide">
      <h3 class="codex-card__title">:hammer: Forge de bonus</h3>
      <p class="codex-desc">${HELP.forge}</p>
      <table class="codex-table">
        <tr><th>Palier</th><th>Chance</th>${head}</tr>
        ${tiers}
      </table>
      <ul class="codex-list">
        <li>${HELP.forgePity}</li>
        <li>:clover: Chance : chaque point multiplie par ${num(FORGE.luckMultiplier)} les chances des paliers Rare, Épique et Légendaire (autel de forge, forge orque, Fer à cheval).</li>
        <li>${HELP.forgeItems}</li>
        <li>:burst: Un coup critique inflige ×2 dégâts. Un bonus Légendaire rend la tour « Forgée ★ ».</li>
      </ul>
    </article>`;
}

function betsTab(): string {
  const intro = `<article class="codex-card codex-card--wide"><p class="codex-desc">${HELP.bets}</p></article>`;
  return (
    intro +
    (Object.keys(BETS) as BetId[])
      .map((id) => {
        const b = BETS[id];
        return card({
          title: b.name,
          icon: b.icon,
          tags: [`Cote ×${num(b.odds)}`],
          body: `<p class="codex-desc">${b.condition.replace('{X}', 'X')}</p>`,
        });
      })
      .join('')
  );
}

function casinoTab(): string {
  const symbols = SLOT_SYMBOLS.map(
    (s) =>
      `<tr><td>${SLOT_SYMBOL_DEFS[s].icon} ${SLOT_SYMBOL_DEFS[s].name}</td><td>${SLOT_SYMBOL_DEFS[s].weight} %</td></tr>`,
  ).join('');
  const even = (18 / 37) * 100;
  const p = (v: number) => `${num(Math.round(v * 10) / 10)} %`;
  return `
    <article class="codex-card codex-card--wide">
      <h3 class="codex-card__title">:dice: Casino</h3>
      <p class="codex-desc">${HELP.casino}</p>
      <p class="codex-note">Jetons de ${CASINO.chips.join(', ')} :coin:. Ouvert avant les vagues ${CASINO.openEvery}, ${CASINO.openEvery * 2}, ${CASINO.openEvery * 3}… Jetons de casino (mise gratuite de ${CASINO.chipValue} :coin:) gagnés par les défis : vague sans fuite +${CASINO.chipRewards.perfectWave}, pari gagné +${CASINO.chipRewards.betWon}, défi (Horde, Peau dure, Sprint) gagné +${CASINO.chipRewards.challengeWon}.</p>
    </article>
    <article class="codex-card codex-card--wide">
      <h3 class="codex-card__title">:wheel: Roulette (européenne)</h3>
      <p class="codex-desc">37 cases : 0 (vert) et 1 à 36 (18 rouges, 18 noires). Une bille par lancer, toutes les mises du lancer sont réglées ensemble. Le 0 fait perdre toutes les mises simples et les douzaines. Limite de la table : ${CASINO.rouletteTableLimit} :coin: par lancer.</p>
      <table class="codex-table">
        <tr><th>Mise</th><th>Chance</th><th>Gain (mise comprise)</th></tr>
        <tr><td>Rouge, Noir, Pair, Impair, Manque (1-18), Passe (19-36)</td><td>18 / 37 (${p(even)})</td><td>×${ROULETTE.payout.red}</td></tr>
        <tr><td>Douzaine (1-12, 13-24, 25-36)</td><td>12 / 37 (${p((12 / 37) * 100)})</td><td>×${ROULETTE.payout.dozen}</td></tr>
        <tr><td>Plein (un numéro, 0 compris)</td><td>1 / 37 (${p((1 / 37) * 100)})</td><td>×${ROULETTE.payout.straight}</td></tr>
      </table>
      <p class="codex-note">Toutes les mises rendent en moyenne 36 / 37 de la mise (${p((36 / 37) * 100)}) : la banque garde ${p((1 / 37) * 100)}.</p>
    </article>
    <article class="codex-card codex-card--wide">
      <h3 class="codex-card__title">:cards: Blackjack</h3>
      <p class="codex-desc">Approchez 21 sans le dépasser. As = 1 ou 11, figures = 10. Tirer : une carte de plus ; Rester : le croupier joue ; Doubler (sur les 2 premières cartes) : la mise double et vous recevez une seule carte. Le croupier tire jusqu’à 16 et reste sur tous les 17. Pas de partage ni d’assurance. Sabot infini : chaque rang a 1 chance sur 13. Mise de ${CASINO.chips[0]} à ${CASINO.blackjackMaxStake} :coin:.</p>
      <table class="codex-table">
        <tr><th>Résultat</th><th>Gain (mise comprise)</th></tr>
        <tr><td>Blackjack (21 en 2 cartes)</td><td>×${num(BLACKJACK.blackjackPayout)}</td></tr>
        <tr><td>Victoire (ou le croupier dépasse 21)</td><td>×${BLACKJACK.winPayout}</td></tr>
        <tr><td>Égalité</td><td>Mise rendue</td></tr>
        <tr><td>Dépasser 21, ou moins que le croupier</td><td>Mise perdue</td></tr>
      </table>
    </article>
    <article class="codex-card codex-card--wide">
      <h3 class="codex-card__title">:slots: Machine à sous</h3>
      <p class="codex-desc">${HELP.slots}</p>
      <div class="codex-cols">
        <table class="codex-table">
          <tr><th>Symbole</th><th>Par rouleau</th></tr>
          ${symbols}
        </table>
        <table class="codex-table">
          <tr><th>Combinaison</th><th>Gain</th></tr>
          <tr><td>:coin::coin::coin:</td><td>Or ×${SLOTS.tripleCoinMult} la mise</td></tr>
          <tr><td>:hammer::hammer::hammer:</td><td>${SLOTS.tripleHammerTokens} Jetons de forge</td></tr>
          <tr><td>:bolt::bolt::bolt:</td><td>+${pct(SLOTS.boltFireRateMult - 1)} de cadence à la prochaine vague</td></tr>
          <tr><td>:gem::gem::gem:</td><td>Une relique, mise rendue</td></tr>
          <tr><td>:skull::skull::skull:</td><td>Malédiction : +${pct(SLOTS.curseEnemyMult - 1)} d’ennemis, or ×${SLOTS.curseGoldMult}</td></tr>
          <tr><td>2 identiques</td><td>Mise ×${num(SLOTS.pairGoldMult)} (:hammer: : ${SLOTS.pairHammerTokens} Jeton)</td></tr>
        </table>
      </div>
      <p class="codex-note">${SLOTS.maxSpinsPerPrep} tirages maximum par préparation.</p>
    </article>`;
}

function relicsTab(): string {
  return (Object.keys(RELICS) as RelicId[])
    .filter((id) => RELICS[id].available)
    .map((id) =>
      card({
        title: RELICS[id].name,
        icon: RELICS[id].icon,
        body: `<p class="codex-desc">${RELICS[id].description}</p>`,
      }),
    )
    .join('');
}

function cardsTab(): string {
  const intro = `<article class="codex-card codex-card--wide"><p class="codex-desc">Toutes les quelques vagues, choisissez 1 carte parmi 3. Les bonus d’une tour et les synergies n’apparaissent que si les tours concernées sont débloquées. Les tours verrouillées s’achètent dans la barre de construction.</p></article>`;
  return (
    intro +
    (Object.keys(CARDS) as CardId[])
      .map((id) => {
        const c = CARDS[id];
        return card({
          title: c.name,
          icon: c.icon,
          tags: [...(c.synergy ? ['Synergie'] : []), ...(c.needs ?? []).map((t) => TOWERS[t].name)],
          body: `<p class="codex-desc">${c.description}</p>`,
        });
      })
      .join('')
  );
}

function treasureTab(): string {
  const intro = `<article class="codex-card codex-card--wide"><p class="codex-desc">${HELP.warChest} On peut aussi acheter directement le bonus de son choix (plus cher, sans hasard). Coffre de guerre : ${META.chestCost} :skull:.</p></article>`;
  return (
    intro +
    PERK_ORDER.map((id) => {
      const p = PERKS[id];
      const r = META_RARITIES[p.rarity];
      const levels = Array.from(
        { length: p.maxLevel },
        (_, i) => `<li>Niv. ${i + 1} : ${p.effect(i + 1)}</li>`,
      ).join('');
      return card({
        title: p.name,
        icon: p.icon,
        tags: [r.name, `${p.maxLevel} niveau${p.maxLevel > 1 ? 'x' : ''}`],
        accent: r.color,
        body: `<ul class="codex-list">${levels}</ul>`,
      });
    }).join('')
  );
}

function chestsTab(): string {
  return `
    <article class="codex-card codex-card--wide">
      <h3 class="codex-card__title">:sack: Coffres (Trésorier gobelin et Ruines)</h3>
      <p class="codex-desc">Le Trésorier gobelin apparaît parfois pendant une vague : tuez-le avant qu’il ne s’enfuie pour qu’il lâche un coffre. Les Ruines d’une tuile rare cachent aussi un coffre, à ouvrir une seule fois.</p>
      <table class="codex-table">
        <tr><th>Contenu</th><th>Chance</th></tr>
        ${LOOT_ORDER.map((k) => `<tr><td>${LOOT_TABLE[k].icon} ${LOOT_TABLE[k].name}</td><td>${LOOT_TABLE[k].weight} %</td></tr>`).join('')}
      </table>
    </article>`;
}

const RENDER: Record<TabId, () => string> = {
  towers: towersTab,
  enemies: enemiesTab,
  biomes: biomesTab,
  cells: cellsTab,
  mana: manaTab,
  forge: forgeTab,
  bets: betsTab,
  casino: casinoTab,
  relics: relicsTab,
  cards: cardsTab,
  treasure: treasureTab,
  chests: chestsTab,
};

/** The Grimoire: an in-game encyclopedia of towers, enemies, biomes and every bonus. */
export class Grimoire {
  readonly element: HTMLDivElement;
  private tab: TabId = 'towers';
  private readonly content: HTMLElement;
  private readonly tabsEl: HTMLElement;
  private onClose: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'grimoire';
    this.element.hidden = true;
    this.element.innerHTML = `
      <div class="grimoire__panel">
        <header class="grimoire__head">
          <h2 class="grimoire__title">:book: Grimoire</h2>
          <button type="button" class="grimoire__close" data-action="close" title="Fermer (Échap)">✕</button>
        </header>
        <nav class="grimoire__tabs">${TABS.map((t) => `<button type="button" class="grimoire__tab" data-tab="${t.id}">${t.label}</button>`).join('')}</nav>
        <div class="grimoire__content"></div>
      </div>`;
    this.content = this.element.querySelector('.grimoire__content') as HTMLElement;
    this.tabsEl = this.element.querySelector('.grimoire__tabs') as HTMLElement;
    this.element.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target === this.element || target.closest('[data-action="close"]')) {
        this.hide();
        return;
      }
      const tab = target.closest<HTMLElement>('[data-tab]')?.dataset.tab as TabId | undefined;
      if (tab && tab !== this.tab) {
        this.tab = tab;
        this.render();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !this.element.hidden) {
        e.stopPropagation();
        this.hide();
      }
    });
    parent.appendChild(this.element);
  }

  get visible(): boolean {
    return !this.element.hidden;
  }

  /** `onClose` runs when the player closes it (e.g. to resume the game). */
  show(onClose?: () => void): void {
    this.onClose = onClose ?? null;
    this.element.hidden = false;
    this.render();
  }

  hide(): void {
    if (this.element.hidden) return;
    this.element.hidden = true;
    const cb = this.onClose;
    this.onClose = null;
    cb?.();
  }

  private render(): void {
    for (const b of this.tabsEl.querySelectorAll<HTMLElement>('[data-tab]')) {
      b.classList.toggle('is-active', b.dataset.tab === this.tab);
    }
    this.content.innerHTML = `<div class="codex-grid">${RENDER[this.tab]()}</div>`;
    this.content.scrollTop = 0;
  }
}
