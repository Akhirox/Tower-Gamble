import type { EnemyDef } from '../data/enemies';

/** Permanent abilities of an enemy type, as short player-facing lines (with icon tokens). */
export function enemyAbilities(def: EnemyDef): string[] {
  const traits: string[] = [];
  traits.push(def.armor > 0 ? `:shield: Armure ${def.armor}` : ':shield: Sans armure');
  if (def.regenPerSecond) {
    traits.push(
      `:regen: Régénère ${Math.round(def.regenPerSecond * 100)} % PV/s (bloqué par la brûlure)`,
    );
  }
  if (def.heal) traits.push(`:cross: Soigne ses voisins (${def.heal.perSecond} PV/s)`);
  if (def.enrage) {
    traits.push(`:rage: Enrage à ${Math.round(def.enrage.belowHpFraction * 100)} % PV`);
  }
  if (def.stunImmune) traits.push('Insensible à l’étourdissement');
  if (def.treasurer) traits.push(':sack: Lâche un coffre');
  if (def.jump) traits.push(`:frog: Saute ${def.jump.cells} cases toutes les ${def.jump.every} s`);
  traits.push(...enemyResists(def));
  if (def.magicShield) {
    traits.push(
      `:orb: Protège ses voisins : −${Math.round(def.magicShield.magicResist * 100)} % de dégâts magiques`,
    );
  }
  if (def.splitInto) traits.push(`:burst: Se divise en ${def.splitInto.count} à sa mort`);
  if (def.speedAura) {
    traits.push(`:drum: Accélère ses voisins (+${Math.round((def.speedAura.mult - 1) * 100)} %)`);
  }
  if (def.reinforcements) traits.push(':horn: Appelle des renforts à mi-vie');
  if (def.maxBlock === 0) traits.push(':swords: Ne peut pas être bloqué par les soldats');
  else if (def.maxBlock !== undefined) {
    traits.push(`:swords: Se libère des soldats après ${String(def.maxBlock).replace('.', ',')} s`);
  }
  return traits;
}

/** Fire / poison resistances, e.g. ":fire: Résiste au feu (−50 %)". Empty when none. */
export function enemyResists(def: EnemyDef): string[] {
  const out: string[] = [];
  const line = (icon: string, label: string, mult: number | undefined) => {
    if (mult !== undefined && mult < 1) {
      out.push(`${icon} Résiste ${label} (−${Math.round((1 - mult) * 100)} %)`);
    }
  };
  line(':fire:', 'au feu', def.resist?.fire);
  line(':poison:', 'au poison', def.resist?.poison);
  return out;
}

/** Short resistance tags for the next-wave preview, e.g. " (:fire: −50 %)". */
export function resistTag(def: EnemyDef): string {
  const parts: string[] = [];
  if (def.resist?.fire !== undefined && def.resist.fire < 1) {
    parts.push(`:fire: −${Math.round((1 - def.resist.fire) * 100)} %`);
  }
  if (def.resist?.poison !== undefined && def.resist.poison < 1) {
    parts.push(`:poison: −${Math.round((1 - def.resist.poison) * 100)} %`);
  }
  return parts.length ? ` (${parts.join(' ')})` : '';
}
