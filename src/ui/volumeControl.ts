import type { Sfx } from '../audio/sfx';

/** :soundOn: button (mute / unmute) and a volume slider. Several can exist; they share the Sfx. */
export function createVolumeControl(sfx: Sfx): HTMLElement {
  const box = document.createElement('div');
  box.className = 'volume';
  box.innerHTML = `
    <button type="button" class="volume__btn" data-tip="Couper / remettre le son"></button>
    <input class="volume__slider" type="range" min="0" max="100" step="5" data-tip="Volume" />`;
  const btn = box.querySelector('button') as HTMLButtonElement;
  const slider = box.querySelector('input') as HTMLInputElement;
  let beforeMute = sfx.volume > 0 ? sfx.volume : 0.35;
  const sync = () => {
    slider.value = String(Math.round(sfx.volume * 100));
    slider.style.setProperty('--v', `${slider.value}%`);
    btn.textContent =
      sfx.volume === 0 ? ':soundOff:' : sfx.volume < 0.4 ? ':soundLow:' : ':soundOn:';
  };
  slider.addEventListener('input', () => {
    sfx.setVolume(Number(slider.value) / 100);
    sync();
  });
  btn.addEventListener('click', () => {
    if (sfx.volume > 0) {
      beforeMute = sfx.volume;
      sfx.setVolume(0);
    } else {
      sfx.setVolume(beforeMute);
    }
    sync();
  });
  // Another control may have changed the volume meanwhile.
  box.addEventListener('pointerenter', sync);
  sync();
  return box;
}
