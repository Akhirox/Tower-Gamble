import { ICON_PALETTE, ICONS, type IconId } from '../data/icons';

let installed = false;

/** Draws one icon on a 16 x 16 canvas and returns it as a data URL. */
function iconDataUrl(rows: readonly string[]): string {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = ICON_PALETTE[row[x] ?? '.'];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  });
  return canvas.toDataURL('image/png');
}

/** Adds one CSS class per icon (.ico--coin…), once. */
export function installIcons(): void {
  if (installed) return;
  installed = true;
  const css = (Object.keys(ICONS) as IconId[])
    .map((id) => `.ico--${id}{background-image:url(${iconDataUrl(ICONS[id])})}`)
    .join('\n');
  const style = document.createElement('style');
  style.dataset.icons = '';
  style.textContent = css;
  document.head.appendChild(style);
}

export function isIconId(id: string): id is IconId {
  return Object.prototype.hasOwnProperty.call(ICONS, id);
}

/** HTML of a pixel icon (inline, sized like the text around it). */
export function icon(id: IconId, extraClass = ''): string {
  installIcons();
  return `<i class="ico ico--${id}${extraClass ? ` ${extraClass}` : ''}" aria-hidden="true"></i>`;
}

const TOKEN = /:([a-zA-Z]+):/g;

/**
 * Replaces `:coin:`-style tokens by pixel icons in an HTML string. Tokens inside tags
 * (attribute values such as tooltips) are left as they are: the tooltip renders them.
 */
export function rich(html: string): string {
  if (!html.includes(':')) return html;
  return html
    .split(/(<[^>]*>)/)
    .map((part) =>
      part.startsWith('<')
        ? part
        : part.replace(TOKEN, (whole, id: string) => (isIconId(id) ? icon(id) : whole)),
    )
    .join('');
}

/** Replaces the icon tokens of one text node by icon elements. */
function iconifyTextNode(node: Text): void {
  const text = node.data;
  if (!text.includes(':')) return;
  TOKEN.lastIndex = 0;
  if (![...text.matchAll(TOKEN)].some((m) => isIconId(m[1] ?? ''))) return;
  const parent = node.parentNode;
  if (!parent || parent.nodeName === 'TEXTAREA' || parent.nodeName === 'STYLE') return;
  const frag = document.createDocumentFragment();
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const id = m[1] ?? '';
    if (!isIconId(id)) continue;
    const at = m.index ?? 0;
    if (at > last) frag.append(text.slice(last, at));
    const i = document.createElement('i');
    i.className = `ico ico--${id}`;
    i.setAttribute('aria-hidden', 'true');
    frag.append(i);
    last = at + m[0].length;
  }
  if (last < text.length) frag.append(text.slice(last));
  parent.replaceChild(frag, node);
}

function iconifyTree(root: Node): void {
  if (root.nodeType === Node.TEXT_NODE) {
    iconifyTextNode(root as Text);
    return;
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  for (const n of nodes) iconifyTextNode(n);
}

/**
 * Watches `root` and turns every `:coin:`-style token written in its text into a pixel
 * icon, whatever wrote it (innerHTML, textContent…). Attribute values are not touched.
 */
export function watchIcons(root: HTMLElement): void {
  installIcons();
  iconifyTree(root);
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') iconifyTextNode(r.target as Text);
      for (const n of r.addedNodes) iconifyTree(n);
    }
  }).observe(root, { childList: true, subtree: true, characterData: true });
}

/** Removes icon tokens (for places that can only show plain text). */
export function plain(text: string): string {
  return text.replace(TOKEN, (whole, id: string) => (isIconId(id) ? '' : whole)).trim();
}
