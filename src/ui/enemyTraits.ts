import type { EnemyDef } from '../data/enemies';

/** Permanent abilities of an enemy type, as short player-facing lines (with icon tokens). */
export function enemyAbilities(def: EnemyDef): string[] {
  const traits: string[] = [];
  traits.push(def.armor > 0 ? `:shield: Armure ${def.armor}` : ':shield: Sans armure');
  if (def.regenPerSecond) {
    traits.push(`:regen: Régénère ${Math.round(def.regenPerSecond * 100)} % PV/s`);
  }
  if (def.heal) traits.push(`:cross: Soigne ses voisins (${def.heal.perSecond} PV/s)`);
  if (def.enrage) {
    traits.push(`:rage: Enrage à ${Math.round(def.enrage.belowHpFraction * 100)} % PV`);
  }
  if (def.stunImmune) traits.push('Insensible à l’étourdissement');
  if (def.treasurer) traits.push(':sack: Lâche un coffre');
  if (def.jump) traits.push(`:frog: Saute ${def.jump.cells} cases toutes les ${def.jump.every} s`);
  if (def.regenBlockedByBurn) traits.push(':fire: La brûlure bloque sa régénération');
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
  return traits;
}
