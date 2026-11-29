/**
 * Small modal asking the player to confirm an action (e.g. leaving the run). Clicking the
 * backdrop or « Annuler » cancels; Échap is handled by the caller through {@link isOpen}.
 */
export class ConfirmDialog {
  private readonly element: HTMLDivElement;
  private onConfirm: (() => void) | null = null;
  private onCancel: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    this.element = document.createElement('div');
    this.element.className = 'confirm';
    this.element.hidden = true;
    this.element.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
      if (action === 'confirm') this.close(true);
      else if (action === 'cancel' || target === this.element) this.close(false);
    });
    parent.appendChild(this.element);
  }

  get isOpen(): boolean {
    return !this.element.hidden;
  }

  open(
    opts: { title: string; text: string; confirm: string; cancel: string },
    onConfirm: () => void,
    onCancel: () => void = () => {},
  ): void {
    this.onConfirm = onConfirm;
    this.onCancel = onCancel;
    this.element.innerHTML = `
      <div class="confirm__panel" role="dialog" aria-modal="true">
        <h2 class="confirm__title">${opts.title}</h2>
        <p class="confirm__text">${opts.text}</p>
        <div class="confirm__actions">
          <button type="button" class="btn btn--primary" data-action="confirm">${opts.confirm}</button>
          <button type="button" class="btn btn--ghost" data-action="cancel">${opts.cancel}</button>
        </div>
      </div>`;
    this.element.hidden = false;
  }

  close(confirmed: boolean): void {
    if (this.element.hidden) return;
    this.element.hidden = true;
    const cb = confirmed ? this.onConfirm : this.onCancel;
    this.onConfirm = null;
    this.onCancel = null;
    cb?.();
  }
}
