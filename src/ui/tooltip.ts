/**
 * One shared tooltip for the whole UI. Any element with `data-tip` (or a plain `title`,
 * converted on the fly so the slow native tooltip never shows) gets a styled bubble
 * that appears right away near the mouse.
 */
export function installTooltips(root: HTMLElement): void {
  const tip = document.createElement('div');
  tip.className = 'tooltip';
  tip.hidden = true;
  document.body.appendChild(tip);
  let current: HTMLElement | null = null;

  const place = (x: number, y: number) => {
    const pad = 14;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const left = Math.min(window.innerWidth - w - 8, x + pad);
    const top = y + pad + h > window.innerHeight - 8 ? y - h - pad : y + pad;
    tip.style.transform = `translate(${Math.max(8, left)}px, ${Math.max(8, top)}px)`;
  };

  // Called on every pointer move: panels are re-rendered often, the element under the
  // mouse can be replaced without any new "pointerover".
  const handle = (e: PointerEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tip], [title]');
    if (el?.hasAttribute('title')) {
      el.dataset.tip = el.getAttribute('title') ?? '';
      el.removeAttribute('title');
    }
    const next = el && root.contains(el) && el.dataset.tip ? el : null;
    if (next !== current || (next && tip.textContent !== next.dataset.tip)) {
      current = next;
      tip.textContent = next?.dataset.tip ?? '';
      tip.hidden = !next;
    }
    if (current) place(e.clientX, e.clientY);
  };
  root.addEventListener('pointerover', handle);
  root.addEventListener('pointermove', handle);
  root.addEventListener('pointerleave', () => {
    current = null;
    tip.hidden = true;
  });
}
