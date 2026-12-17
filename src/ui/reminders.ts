/** Reminders stored per calendar date in localStorage. */

export interface Reminder {
  id: string;
  text: string;
  createdAt: number;
  updatedAt: number;
}

const STORAGE_KEY = 'season-journey.reminders.v1';
const MAX_TEXT = 140;

type ReminderMap = Record<string, Reminder[]>;

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export class ReminderStore {
  private data: ReminderMap = {};
  private readonly listeners = new Set<() => void>();
  private readonly storage: Storage | null;

  constructor(storage: Storage | null = safeLocalStorage()) {
    this.storage = storage;
    this.load();
  }

  get(dateKey: string): Reminder[] {
    return this.data[dateKey] ? [...this.data[dateKey]] : [];
  }

  count(dateKey: string): number {
    return this.data[dateKey]?.length ?? 0;
  }

  add(dateKey: string, rawText: string): Reminder | null {
    const text = cleanText(rawText);
    if (!text) return null;
    const now = Date.now();
    const reminder: Reminder = { id: makeId(), text, createdAt: now, updatedAt: now };
    this.data[dateKey] = [...(this.data[dateKey] ?? []), reminder];
    this.persist();
    return reminder;
  }

  update(dateKey: string, id: string, rawText: string): boolean {
    const text = cleanText(rawText);
    if (!text) return false;
    const list = this.data[dateKey];
    if (!list) return false;
    const item = list.find((entry) => entry.id === id);
    if (!item) return false;
    item.text = text;
    item.updatedAt = Date.now();
    this.persist();
    return true;
  }

  remove(dateKey: string, id: string): boolean {
    const list = this.data[dateKey];
    if (!list) return false;
    const next = list.filter((entry) => entry.id !== id);
    if (next.length === list.length) return false;
    if (next.length === 0) delete this.data[dateKey];
    else this.data[dateKey] = next;
    this.persist();
    return true;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private load(): void {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      const next: ReminderMap = {};
      for (const [dateKey, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !Array.isArray(value)) continue;
        const items = value
          .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
          .map((entry) => ({
            id: typeof entry.id === 'string' ? entry.id : makeId(),
            text: cleanText(typeof entry.text === 'string' ? entry.text : ''),
            createdAt: typeof entry.createdAt === 'number' ? entry.createdAt : Date.now(),
            updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : Date.now(),
          }))
          .filter((entry) => entry.text.length > 0);
        if (items.length > 0) next[dateKey] = items;
      }
      this.data = next;
    } catch {
      this.data = {};
    }
  }

  private persist(): void {
    if (this.storage) {
      try {
        this.storage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      } catch {
        // Storage can be full or blocked. The in-memory list still works for this session.
      }
    }
    for (const listener of this.listeners) listener();
  }
}

function cleanText(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
}

function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
