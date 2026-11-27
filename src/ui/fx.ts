/**
 * Small UI animation helpers (Web Animations API). Every helper is a no-op when the
 * player asked the system for reduced motion, and none of them blocks input.
 */

const motionQuery =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

export function reducedMotion(): boolean {
  return motionQuery?.matches ?? false;
}

/** Quick "pop" (scale up then settle), e.g. a counter that just gained something. */
export function pop(el: Element, scale = 1.22, duration = 260): void {
  if (reducedMotion() || typeof el.animate !== 'function') return;
  el.animate(
    [
      { transform: 'scale(1)' },
      { transform: `scale(${scale})`, offset: 0.35 },
      { transform: 'scale(1)' },
    ],
    { duration, easing: 'cubic-bezier(0.3, 1.6, 0.5, 1)' },
  );
}

/** Horizontal shake (damage taken, legendary reveal, error). */
export function shake(el: Element, strength = 6, duration = 320): void {
  if (reducedMotion() || typeof el.animate !== 'function') return;
  const s = strength;
  el.animate(
    [
      { transform: 'translate(0, 0)' },
      { transform: `translate(${-s}px, ${s * 0.3}px) rotate(-1deg)` },
      { transform: `translate(${s}px, ${-s * 0.3}px) rotate(1deg)` },
      { transform: `translate(${-s * 0.6}px, 0) rotate(-0.5deg)` },
      { transform: `translate(${s * 0.4}px, 0)` },
      { transform: 'translate(0, 0)' },
    ],
    { duration, easing: 'ease-out' },
  );
}

/** Small vertical "tick" of a reel symbol changing. */
export function tick(el: Element, duration = 90): void {
  if (reducedMotion() || typeof el.animate !== 'function') return;
  el.animate(
    [
      { transform: 'translateY(-40%)', opacity: 0.2 },
      { transform: 'translateY(0)', opacity: 1 },
    ],
    { duration, easing: 'ease-out' },
  );
}

/** Restarts a CSS animation carried by `className` (removes it, reflows, adds it back). */
export function replayClass(el: HTMLElement, className: string): void {
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}

const enteringTimers = new WeakMap<HTMLElement, number>();

/**
 * Adds `is-entering` to `el` for a moment. CSS keys the entrance animations of the
 * children (cards dealt...) on it, so later re-renders of the same panel don't replay them.
 */
export function markEntering(el: HTMLElement, ms = 800): void {
  window.clearTimeout(enteringTimers.get(el));
  el.classList.add('is-entering');
  enteringTimers.set(
    el,
    window.setTimeout(() => el.classList.remove('is-entering'), ms),
  );
}

/**
 * Counts every number written in the text nodes of `root` up from 0 (end screen stats).
 * The final text is exactly the original one.
 */
export function countUp(root: Element, duration = 700, delay = 0): void {
  if (reducedMotion()) return;
  // Wait one frame: the icon observer (icons.ts) first replaces the `:coin:` tokens,
  // which swaps the text nodes.
  requestAnimationFrame(() => countUpNow(root, duration, delay));
}

function countUpNow(root: Element, duration: number, delay: number): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: { node: Text; text: string }[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n as Text;
    if (/\d/.test(t.data)) nodes.push({ node: t, text: t.data });
  }
  if (nodes.length === 0) return;
  const start = performance.now() + delay;
  const frame = (now: number) => {
    const k = Math.min(1, Math.max(0, (now - start) / duration));
    const e = 1 - (1 - k) * (1 - k) * (1 - k);
    for (const { node, text } of nodes) {
      if (!node.isConnected) continue;
      node.data = k >= 1 ? text : text.replace(/\d+/g, (d) => String(Math.round(Number(d) * e)));
    }
    if (k < 1) requestAnimationFrame(frame);
  };
  for (const { node, text } of nodes) node.data = text.replace(/\d+/g, '0');
  requestAnimationFrame(frame);
}
