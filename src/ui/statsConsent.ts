import type { Telemetry } from '../telemetry/telemetry';

/**
 * Menu notice for playtesters: anonymous run statistics are sent, with a checkbox to
 * turn it off (remembered in the browser).
 */
export function createStatsConsent(telemetry: Telemetry): HTMLElement {
  const box = document.createElement('label');
  box.className = 'stats-consent';
  box.innerHTML = `
    <input type="checkbox" />
    <span>Version de test : envoyer les résultats de mes parties (anonymes) pour améliorer le jeu</span>`;
  const input = box.querySelector('input') as HTMLInputElement;
  input.checked = !telemetry.optedOut;
  input.addEventListener('change', () => telemetry.setOptOut(!input.checked));
  box.dataset.tip =
    'Seulement des faits de jeu (biome, vague atteinte, durée, or, paris, forge…) et un identifiant aléatoire. Aucune donnée personnelle.';
  return box;
}
