import { isBiomeUnlocked, maxThreatUnlocked, type MetaState } from '../core/meta';
import { clampThreat, threatModifiers } from '../core/threat';
import { BIOME_ORDER, BIOMES, type BiomeId } from '../data/biomes';
import { PLAYTEST } from '../data/playtest';
import { MAX_THREAT, THREAT_LEVELS } from '../data/threat';
import { markEntering } from './fx';

export interface BiomeChoice {
  readonly biome: BiomeId;
  readonly threat: number;
}

/** Unlocked biome (or any playable one while the playtest switch is on). */
function canPickBiome(state: MetaState, id: BiomeId): boolean {
  return PLAYTEST.unlockAllBiomes ? BIOMES[id].playable : isBiomeUnlocked(state, id);
}

/** Highest Threat level that can be chosen (all of them while the playtest switch is on). */
function maxPickableThreat(state: MetaState, id: BiomeId): number {
  return PLAYTEST.unlockAllBiomes ? MAX_THREAT : maxThreatUnlocked(state, id);
}

/** "×1,25" */
function mult(m: number): string {
  return `×${String(Math.round(m * 100) / 100).replace('.', ',')}`;
}

/** Choose the biome and the Threat level before a run (ROADMAP 3.13). */
export class BiomeSelect {
  readonly element: HTMLDivElement;
  private state: MetaState | null = null;
  private choice: BiomeChoice = { biome: 'plains', threat: 0 };

  constructor(
    parent: HTMLElement,
    private readonly cb: { onStart(choice: BiomeChoice): void; onBack(): void },
  ) {
    this.element = document.createElement('div');
    this.element.className = 'camp biome-select';
    this.element.hidden = true;
    this.element.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!el || !this.state) return;
      const action = el.dataset.action;
      if (action === 'back') this.cb.onBack();
      else if (action === 'start') this.cb.onStart(this.choice);
      else if (action === 'biome' && el.dataset.biome) {
        const biome = el.dataset.biome as BiomeId;
        if (!canPickBiome(this.state, biome)) return;
        this.choice = {
          biome,
          threat: Math.min(this.choice.threat, maxPickableThreat(this.state, biome)),
        };
        this.render();
      } else if (action === 'threat' && el.dataset.threat) {
        const threat = clampThreat(Number(el.dataset.threat));
        if (threat > maxPickableThreat(this.state, this.choice.biome)) return;
        this.choice = { ...this.choice, threat };
        this.render();
      }
    });
    parent.appendChild(this.element);
  }

  /** The last choice is kept (it is also used by "Nouvelle partie" on the end screen). */
  get current(): BiomeChoice {
    return this.choice;
  }

  show(state: MetaState): void {
    this.state = state;
    // The saved progress may have changed since the last visit.
    if (!canPickBiome(state, this.choice.biome)) this.choice = { biome: 'plains', threat: 0 };
    this.choice = {
      ...this.choice,
      threat: Math.min(this.choice.threat, maxPickableThreat(state, this.choice.biome)),
    };
    this.element.hidden = false;
    markEntering(this.element, 900);
    this.render();
  }

  hide(): void {
    this.element.hidden = true;
  }

  private render(): void {
    const s = this.state;
    if (!s) return;
    const cards = BIOME_ORDER.map((id, i) => {
      const b = BIOMES[id];
      const open = canPickBiome(s, id);
      const rec = s.biomes[id];
      const previous = BIOME_ORDER[i - 1];
      const lock = !b.playable
        ? 'Bientôt disponible'
        : previous
          ? `:lock: Gagnez ${BIOMES[previous].name} pour débloquer`
          : '';
      const best = rec
        ? `Record : vague ${rec.bestWave}${rec.bestThreatWon >= 0 ? ` · Menace ${rec.bestThreatWon} gagnée` : ''}${rec.bestEndlessWave > 0 ? ` · :infinity: Sans fin : vague ${rec.bestEndlessWave}` : ''}`
        : 'Jamais joué';
      return `
        <button type="button" class="biome-card ${open ? '' : 'is-locked'} ${this.choice.biome === id ? 'is-selected' : ''}"
          data-action="biome" data-biome="${id}" style="--i:${i}" ${open ? '' : 'disabled'}>
          <span class="biome-card__icon">${b.icon}</span>
          <span class="biome-card__name">${b.name}</span>
          <span class="biome-card__desc">${b.description}</span>
          <span class="biome-card__best">${open ? best : lock}</span>
          ${b.skullMult !== 1 ? `<span class="biome-card__mult">:skull: ${mult(b.skullMult)}</span>` : ''}
        </button>`;
    }).join('');

    const biome = BIOMES[this.choice.biome];
    const maxOpen = maxPickableThreat(s, this.choice.biome);
    const threats = THREAT_LEVELS.map((t, i) => {
      const open = i <= maxOpen;
      const title = open
        ? `Menace ${i} : ${t.label}`
        : `Gagnez ${biome.name} en Menace ${i - 1} pour débloquer`;
      return `<button type="button" class="threat-btn ${this.choice.threat === i ? 'is-selected' : ''} ${open ? '' : 'is-locked'}"
        data-action="threat" data-threat="${i}" title="${title}">${open ? i : ':lock:'}</button>`;
    }).join('');
    const mods = threatModifiers(this.choice.threat);
    const maluses =
      this.choice.threat === 0
        ? '<li>Aucun malus : la difficulté normale.</li>'
        : THREAT_LEVELS.slice(1, this.choice.threat + 1)
            .map((t) => `<li>${t.label}</li>`)
            .join('');
    const skull = biome.skullMult * mods.skullMult;

    this.element.innerHTML = `
      <div class="camp__panel">
        <h2 class="camp__title">:map: Choisissez votre champ de bataille</h2>
        ${PLAYTEST.unlockAllBiomes ? '<p class="biome-select__test">:potion: Mode test : tous les biomes et niveaux de Menace sont ouverts.</p>' : ''}
        <div class="biome-cards">${cards}</div>
        <div class="biome-detail">
          <h3>${biome.icon} ${biome.name}</h3>
          <ul class="biome-detail__features">${biome.features.map((f) => `<li>${f}</li>`).join('')}</ul>
          <div class="threat">
            <span class="threat__label">Menace</span>
            <span class="threat__levels">${threats}</span>
            <span class="threat__max">max ${MAX_THREAT}</span>
          </div>
          <ul class="threat__maluses">${maluses}</ul>
          <p class="biome-detail__skulls">Crânes d’or gagnés : <b>${mult(skull)}</b></p>
        </div>
        <div class="end__actions">
          <button type="button" class="btn btn--primary" data-action="start">Lancer la partie :play:</button>
          <button type="button" class="btn btn--ghost" data-action="back">Retour</button>
        </div>
      </div>`;
  }
}
