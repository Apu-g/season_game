/** DOM HUD, sheets (date, agenda, menu), reminder CRUD and hanging-tag chips. */
import {
  SEASONS,
  TAG_DEFS,
  formatDisplayDate,
  parseISODate,
  reminderCountLabel,
  seasonForDate,
  tagTitleForDate,
  toISODate,
  type QualitySetting,
  type SeasonConfig,
} from '../seasons/config';
import { ReminderStore, type Reminder } from './reminders';

export type SheetId = 'date' | 'agenda' | 'menu';

export interface TagChipPosition {
  x: number;
  y: number;
  scale: number;
  visible: boolean;
}

export interface UIHandlers {
  onDateSelect(iso: string): void;
  onPause(): void;
  onSkip(): void;
  onLookAround(): void;
  onAgenda(): void;
  onQuality(setting: QualitySetting): void;
}

const TAG_ICONS: Record<string, string> = {
  edit: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><path d="m4.5 19.5 4.2-.9L19 8.3l-3.3-3.3L5.4 15.3l-.9 4.2ZM14.2 6.6l3.2 3.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  calendar:
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="3" stroke="currentColor" stroke-width="1.7"/><path d="M8 3.5v4M16 3.5v4M4 10h16M8.5 14h2M13.5 14h2M8.5 17h2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  heart:
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><path d="M12 20s-7.5-4.4-7.5-9.6A4.4 4.4 0 0 1 12 7.6a4.4 4.4 0 0 1 7.5 2.8C19.5 15.6 12 20 12 20Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  target:
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="4.2" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><path d="M12 2.5v3M21.5 12h-3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
};

const EDIT_ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true"><path d="m4.5 19.5 4.2-.9L19 8.3l-3.3-3.3L5.4 15.3l-.9 4.2ZM14.2 6.6l3.2 3.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const TRASH_ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true"><path d="M5 7h14M9.5 7V5h5v2M7 7l.8 12h8.4L17 7M10.2 10.5v5.5M13.8 10.5v5.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id} in index.html`);
  return node as T;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

export class AppUI {
  readonly store = new ReminderStore();

  private readonly app = byId<HTMLElement>('app');
  private readonly loading = byId<HTMLElement>('loading');
  private readonly loadingTitle = byId<HTMLElement>('loading-title');
  private readonly loadingSub = byId<HTMLElement>('loading-sub');
  private readonly loadingFill = byId<HTMLElement>('loading-fill');
  private readonly loadingBar = byId<HTMLElement>('loading-bar');
  private readonly loadingStatus = byId<HTMLElement>('loading-status');
  private readonly fatal = byId<HTMLElement>('fatal');
  private readonly fatalMessage = byId<HTMLElement>('fatal-message');

  private readonly hudDate = byId<HTMLElement>('hud-date');
  private readonly hudSub = byId<HTMLElement>('hud-sub');
  private readonly hudCollected = byId<HTMLElement>('hud-collected');
  private readonly hudTotal = byId<HTMLElement>('hud-total');
  private readonly hudBiome = byId<HTMLElement>('hud-biome');
  private readonly hudProgress = byId<HTMLElement>('hud-progress');
  private readonly hudProgressFill = byId<HTMLElement>('hud-progress-fill');
  private readonly arrivedPill = byId<HTMLElement>('arrived-pill');
  private readonly tagsLayer = byId<HTMLElement>('tags-layer');
  private readonly runCard = byId<HTMLElement>('run-card');
  private readonly treeCard = byId<HTMLElement>('tree-card');
  private readonly treeDesc = byId<HTMLElement>('tree-desc');
  private readonly treeCount = byId<HTMLElement>('tree-count');
  private readonly treeStatus = byId<HTMLElement>('tree-status');
  private readonly lookHint = byId<HTMLElement>('look-hint');
  private readonly lookHintText = byId<HTMLElement>('look-hint-text');

  private readonly btnPause = byId<HTMLButtonElement>('btn-pause');
  private readonly pauseLabel = byId<HTMLElement>('btn-pause-label');
  private readonly btnSkip = byId<HTMLButtonElement>('btn-skip');
  private readonly btnLook = byId<HTMLButtonElement>('btn-look');
  private readonly btnAgenda = byId<HTMLButtonElement>('btn-agenda');

  private readonly backdrop = byId<HTMLElement>('sheet-backdrop');
  private readonly sheetDate = byId<HTMLElement>('sheet-date');
  private readonly sheetAgenda = byId<HTMLElement>('sheet-agenda');
  private readonly sheetMenu = byId<HTMLElement>('sheet-menu');
  private readonly dateInput = byId<HTMLInputElement>('date-input');
  private readonly dateNote = byId<HTMLElement>('date-season-note');
  private readonly dateApply = byId<HTMLButtonElement>('date-apply');
  private readonly quickDates = byId<HTMLElement>('quick-dates');
  private readonly agendaDate = byId<HTMLElement>('agenda-date');
  private readonly reminderForm = byId<HTMLFormElement>('reminder-form');
  private readonly reminderInput = byId<HTMLInputElement>('reminder-input');
  private readonly reminderList = byId<HTMLUListElement>('reminder-list');
  private readonly reminderEmpty = byId<HTMLElement>('reminder-empty');
  private readonly qualitySelect = byId<HTMLElement>('quality-select');
  private readonly qualityNote = byId<HTMLElement>('quality-note');
  private readonly menuSeason = byId<HTMLElement>('menu-season');
  private readonly toast = byId<HTMLElement>('toast');

  private handlers: UIHandlers | null = null;
  private date = new Date(2027, 11, 31, 12);
  private iso = '2027-12-31';
  private season: SeasonConfig | null = null;
  private sheetOpen: SheetId | null = null;
  private lastFocus: HTMLElement | null = null;
  private editingId: string | null = null;
  private toastTimer = 0;
  private tagButtons: HTMLButtonElement[] = [];
  private progressValue = -1;
  private mode: 'loading' | 'run' | 'dest' = 'loading';
  private lookActive = false;

  constructor() {
    this.bind();
    this.store.subscribe(() => this.refreshReminders());
  }

  setHandlers(handlers: UIHandlers): void {
    this.handlers = handlers;
  }

  get isoDate(): string {
    return this.iso;
  }

  get isSheetOpen(): boolean {
    return this.sheetOpen !== null;
  }

  // ---------------------------------------------------------------- loading / fatal
  setLoading(fraction: number, title?: string, sub?: string, status?: string): void {
    const clamped = Math.max(0, Math.min(1, fraction));
    this.loadingFill.style.transform = `scaleX(${clamped.toFixed(3)})`;
    this.loadingBar.setAttribute('aria-valuenow', String(Math.round(clamped * 100)));
    if (title) this.loadingTitle.textContent = title;
    if (sub) this.loadingSub.textContent = sub;
    if (status) this.loadingStatus.textContent = status;
  }

  showLoading(title: string, sub: string, status: string): void {
    this.loading.hidden = false;
    this.loading.classList.remove('is-hidden');
    this.setLoading(0, title, sub, status);
  }

  hideLoading(): void {
    this.loading.classList.add('is-hidden');
    window.setTimeout(() => {
      if (this.loading.classList.contains('is-hidden')) this.loading.hidden = true;
    }, 500);
  }

  showFatal(message: string): void {
    this.loading.hidden = true;
    if (message) this.fatalMessage.textContent = message;
    this.fatal.hidden = false;
  }

  // ---------------------------------------------------------------- header / cards
  setDate(date: Date, season: SeasonConfig): void {
    this.date = date;
    this.season = season;
    this.iso = toISODate(date);
    this.app.dataset.season = season.id;
    const display = formatDisplayDate(date);
    this.hudDate.textContent = display;
    this.hudBiome.textContent = season.biome;
    this.dateInput.value = this.iso;
    this.dateNote.textContent = `This date falls in ${season.biome}.`;
    this.agendaDate.textContent = display;
    this.treeDesc.textContent = `Rooted in your plans and reminders for ${display}.`;
    this.menuSeason.textContent = `Now playing: ${season.biome}`;
    for (const chip of this.quickDates.querySelectorAll<HTMLButtonElement>('[data-date]')) {
      chip.classList.toggle('is-active', chip.dataset.date === this.iso);
    }
    this.updateTagTitles();
    this.refreshReminders();
  }

  refreshReminders(): void {
    if (!this.season) return;
    const items = this.store.get(this.iso);
    const count = items.length;
    this.hudSub.textContent = `${reminderCountLabel(count)} · ${this.season.id}`;
    this.treeCount.textContent = reminderCountLabel(count);
    if (count === 0) {
      this.treeStatus.textContent = 'All clear!';
    } else {
      const next = items[0]!.text;
      this.treeStatus.textContent = next.length > 30 ? `${next.slice(0, 29)}…` : next;
    }
    this.renderReminderList(items);
  }

  setCollected(count: number, total: number): void {
    this.hudCollected.textContent = String(count);
    this.hudTotal.textContent = `of ${total}`;
  }

  setProgress(fraction: number): void {
    const clamped = Math.max(0, Math.min(1, fraction));
    if (Math.abs(clamped - this.progressValue) < 0.0008 && clamped !== 0 && clamped !== 1) return;
    this.progressValue = clamped;
    this.hudProgressFill.style.transform = `scaleX(${clamped.toFixed(4)})`;
    this.hudProgress.setAttribute('aria-valuenow', String(Math.round(clamped * 100)));
  }

  setMode(mode: 'loading' | 'run' | 'dest'): void {
    this.mode = mode;
    this.app.dataset.mode = mode;
    const dest = mode === 'dest';
    this.runCard.hidden = dest || mode === 'loading';
    this.treeCard.hidden = !dest;
    this.arrivedPill.hidden = !dest;
    this.lookHint.hidden = !dest;
    this.btnSkip.hidden = dest || mode === 'loading';
    this.btnLook.hidden = !dest;
    this.btnLook.setAttribute('aria-pressed', String(dest && this.lookActive));
    this.lookHintText.textContent = this.lookActive
      ? 'Drag to look around · tap again to reset'
      : 'Look around to explore the surroundings';
    if (!dest) this.setTagsVisible([]);
  }

  setPaused(paused: boolean): void {
    this.btnPause.setAttribute('aria-pressed', String(paused));
    this.pauseLabel.textContent = paused ? 'Resume' : 'Pause';
  }

  setLookAround(active: boolean): void {
    this.lookActive = active;
    this.btnLook.setAttribute('aria-pressed', String(this.mode === 'dest' && active));
    this.lookHintText.textContent = active
      ? 'Drag to look around · tap again to reset'
      : 'Look around to explore the surroundings';
  }

  setQuality(setting: QualitySetting, activeTier?: 'low' | 'high'): void {
    for (const btn of this.qualitySelect.querySelectorAll<HTMLButtonElement>('[data-quality]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.quality === setting));
    }
    if (setting === 'auto') {
      this.qualityNote.textContent =
        activeTier === 'low'
          ? 'Auto lowered the detail to keep motion smooth.'
          : 'Auto watches the frame time and lowers the detail if the frame rate drops.';
    } else if (setting === 'low') {
      this.qualityNote.textContent = 'Low saves battery: 1.0 pixel ratio, softer shadows, fewer particles.';
    } else {
      this.qualityNote.textContent = 'High: full pixel ratio (up to 1.5), crisp shadows, extra particles.';
    }
  }

  showToast(text: string): void {
    this.toast.textContent = text;
    this.toast.hidden = false;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast.hidden = true;
    }, 2000);
  }

  // ---------------------------------------------------------------- hanging tags
  createTags(): void {
    const fragment = document.createDocumentFragment();
    this.tagButtons = [];
    for (let i = 0; i < TAG_DEFS.length; i++) {
      const def = TAG_DEFS[i]!;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'tag-chip';
      chip.dataset.index = String(i);
      chip.title = `${def.hint} Tap to open the Agenda.`;
      chip.setAttribute('aria-label', `${def.title}. Tap to open the Agenda.`);
      chip.innerHTML = `${TAG_ICONS[def.icon] ?? ''}<span></span>`;
      this.tagButtons.push(chip);
      fragment.appendChild(chip);
    }
    this.tagsLayer.replaceChildren(fragment);
    this.updateTagTitles();
  }

  updateTagTitles(): void {
    for (let i = 0; i < this.tagButtons.length; i++) {
      const label = this.tagButtons[i]?.querySelector('span');
      if (label) label.textContent = tagTitleForDate(i, this.date);
    }
  }

  positionTags(positions: TagChipPosition[]): void {
    for (let i = 0; i < this.tagButtons.length; i++) {
      const chip = this.tagButtons[i]!;
      const p = positions[i];
      if (!p || !p.visible) {
        chip.classList.remove('is-visible');
        chip.style.pointerEvents = 'none';
        continue;
      }
      chip.classList.add('is-visible');
      chip.style.pointerEvents = 'auto';
      chip.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${p.scale.toFixed(3)})`;
    }
  }

  private setTagsVisible(positions: TagChipPosition[]): void {
    for (let i = 0; i < this.tagButtons.length; i++) {
      const p = positions[i];
      this.tagButtons[i]?.classList.toggle('is-visible', Boolean(p?.visible));
    }
  }

  // ---------------------------------------------------------------- sheets
  openSheet(id: SheetId): void {
    if (this.sheetOpen === id) return;
    if (this.sheetOpen) this.hideSheet(this.sheetOpen, false);
    this.sheetOpen = id;
    const sheet = id === 'date' ? this.sheetDate : id === 'agenda' ? this.sheetAgenda : this.sheetMenu;
    this.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.backdrop.hidden = false;
    sheet.hidden = false;
    if (id === 'date') {
      this.dateInput.value = this.iso;
      this.dateInput.focus();
    } else if (id === 'agenda') {
      this.editingId = null;
      this.renderReminderList(this.store.get(this.iso));
      this.reminderInput.focus();
    } else {
      this.sheetMenu.querySelector<HTMLElement>('.sheet-close')?.focus();
    }
  }

  closeSheet(): void {
    if (!this.sheetOpen) return;
    this.hideSheet(this.sheetOpen, true);
  }

  private hideSheet(id: SheetId, restoreFocus: boolean): void {
    const sheet = id === 'date' ? this.sheetDate : id === 'agenda' ? this.sheetAgenda : this.sheetMenu;
    sheet.hidden = true;
    this.backdrop.hidden = true;
    this.sheetOpen = null;
    this.editingId = null;
    if (restoreFocus) this.lastFocus?.focus?.();
  }

  // ---------------------------------------------------------------- reminder CRUD
  private renderReminderList(items: Reminder[]): void {
    this.reminderEmpty.hidden = items.length > 0;
    const fragment = document.createDocumentFragment();
    for (const item of items) {
      const li = document.createElement('li');
      li.className = 'reminder-item';
      li.dataset.id = item.id;
      if (this.editingId === item.id) {
        li.innerHTML = `<form class="reminder-edit" data-action="save">
            <label class="sr-only" for="edit-${escapeHtml(item.id)}">Edit reminder</label>
            <input id="edit-${escapeHtml(item.id)}" class="text-input" type="text" maxlength="140" value="${escapeHtml(item.text)}" />
            <button type="submit">Save</button>
            <button type="button" data-action="cancel">Cancel</button>
          </form>`;
      } else {
        li.innerHTML = `<span class="reminder-text">${escapeHtml(item.text)}</span>
          <span class="reminder-actions">
            <button type="button" data-action="edit" aria-label="Edit reminder" title="Edit">${EDIT_ICON}</button>
            <button type="button" data-action="delete" aria-label="Delete reminder" title="Delete">${TRASH_ICON}</button>
          </span>`;
      }
      fragment.appendChild(li);
    }
    this.reminderList.replaceChildren(fragment);
    if (this.editingId) {
      const input = this.reminderList.querySelector<HTMLInputElement>(`.reminder-edit input`);
      input?.focus();
      input?.select();
    }
  }

  private onReminderListClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    const actionBtn = target?.closest<HTMLButtonElement>('[data-action]');
    const item = target?.closest<HTMLElement>('.reminder-item');
    if (!actionBtn || !item) return;
    const id = item.dataset.id;
    if (!id) return;
    const action = actionBtn.dataset.action;
    if (action === 'edit') {
      this.editingId = id;
      this.renderReminderList(this.store.get(this.iso));
    } else if (action === 'delete') {
      this.store.remove(this.iso, id);
      if (this.editingId === id) this.editingId = null;
    } else if (action === 'cancel') {
      this.editingId = null;
      this.renderReminderList(this.store.get(this.iso));
    }
  }

  private onReminderListSubmit(event: SubmitEvent): void {
    const form = event.target as HTMLElement | null;
    if (!form || !form.matches('.reminder-edit')) return;
    event.preventDefault();
    const item = form.closest<HTMLElement>('.reminder-item');
    const id = item?.dataset.id;
    const input = form.querySelector<HTMLInputElement>('input');
    if (!id || !input) return;
    const text = input.value.trim();
    if (!text) {
      this.showToast('Write something first');
      return;
    }
    this.store.update(this.iso, id, text);
    this.editingId = null;
    this.renderReminderList(this.store.get(this.iso));
    this.showToast('Reminder updated');
  }

  // ---------------------------------------------------------------- events
  private bind(): void {
    byId<HTMLButtonElement>('btn-back').addEventListener('click', () => this.openSheet('date'));
    byId<HTMLButtonElement>('btn-menu').addEventListener('click', () => this.openSheet('menu'));
    this.btnPause.addEventListener('click', () => this.handlers?.onPause());
    this.btnSkip.addEventListener('click', () => this.handlers?.onSkip());
    this.btnLook.addEventListener('click', () => this.handlers?.onLookAround());
    this.btnAgenda.addEventListener('click', () => this.openSheet('agenda'));
    this.btnAgenda.addEventListener('click', () => this.handlers?.onAgenda());

    this.backdrop.addEventListener('click', () => this.closeSheet());
    for (const btn of document.querySelectorAll<HTMLElement>('.sheet-close')) {
      btn.addEventListener('click', () => this.closeSheet());
    }

    this.tagsLayer.addEventListener('click', (event) => {
      const chip = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.tag-chip');
      if (chip) this.openSheet('agenda');
    });

    this.dateInput.addEventListener('change', () => {
      const parsed = parseISODate(this.dateInput.value);
      if (!parsed) {
        this.dateNote.textContent = 'Enter a valid date.';
        return;
      }
      this.dateNote.textContent = `This date falls in ${SEASONS[seasonForDate(parsed)].biome}.`;
    });

    const applyDate = (iso: string): void => {
      const parsed = parseISODate(iso);
      if (!parsed) {
        this.showToast('Choose a valid date');
        return;
      }
      this.closeSheet();
      this.handlers?.onDateSelect(toISODate(parsed));
    };
    this.dateApply.addEventListener('click', () => applyDate(this.dateInput.value));
    this.dateInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        applyDate(this.dateInput.value);
      }
    });
    this.quickDates.addEventListener('click', (event) => {
      const chip = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-date]');
      if (chip?.dataset.date) applyDate(chip.dataset.date);
    });

    this.reminderForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = this.reminderInput.value.trim();
      if (!text) {
        this.showToast('Write something first');
        this.reminderInput.focus();
        return;
      }
      this.store.add(this.iso, text);
      this.reminderInput.value = '';
      this.reminderInput.focus();
    });
    this.reminderList.addEventListener('click', (event) => this.onReminderListClick(event));
    this.reminderList.addEventListener('submit', (event) => this.onReminderListSubmit(event as SubmitEvent));

    this.qualitySelect.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-quality]');
      const value = btn?.dataset.quality as QualitySetting | undefined;
      if (value) this.handlers?.onQuality(value);
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.sheetOpen) {
        event.preventDefault();
        this.closeSheet();
      }
    });
  }
}
