/**
 * Tells whether the mouse button is held down inside `element`.
 * Panels skip re-rendering meanwhile: replacing the button between press and release
 * (e.g. gold changing when an enemy dies) would swallow the click.
 */
export function pressGuard(element: HTMLElement): () => boolean {
  let pressed = false;
  element.addEventListener('pointerdown', () => (pressed = true));
  const release = () => {
    // Let the click event fire on the old button before allowing a re-render.
    setTimeout(() => (pressed = false), 0);
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('blur', release);
  return () => pressed;
}
