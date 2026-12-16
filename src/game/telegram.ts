import type { CloudStorageLike, KeyValueStore } from '../core/save/stores';
import { TelegramCloudStore } from '../core/save/stores';

type Inset = { top: number; bottom: number; left: number; right: number };

/** The parts of Telegram.WebApp this game touches. Everything is optional: old clients lack most of it. */
interface WebApp {
  version?: string;
  platform?: string;
  initDataUnsafe?: { user?: { language_code?: string } };
  ready?(): void;
  expand?(): void;
  disableVerticalSwipes?(): void;
  setHeaderColor?(c: string): void;
  setBackgroundColor?(c: string): void;
  setBottomBarColor?(c: string): void;
  enableClosingConfirmation?(): void;
  disableClosingConfirmation?(): void;
  isVersionAtLeast?(v: string): boolean;
  onEvent?(name: string, cb: () => void): void;
  HapticFeedback?: {
    impactOccurred?(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
    notificationOccurred?(type: 'error' | 'success' | 'warning'): void;
  };
  CloudStorage?: CloudStorageLike;
  safeAreaInset?: Partial<Inset>;
  contentSafeAreaInset?: Partial<Inset>;
}

export type HapticKind = 'light' | 'heavy' | 'error' | 'success';

const BG = '#0d0b0a';

/** Thin, failure-proof wrapper around Telegram.WebApp. In a plain browser `available` is false and every call is a no-op. */
export class TelegramBridge {
  private readonly app: WebApp | null;

  constructor(win: unknown = globalThis) {
    const tg = (win as { Telegram?: { WebApp?: WebApp } }).Telegram?.WebApp;
    // telegram-web-app.js defines WebApp even outside Telegram; a real client always reports a platform
    this.app = tg && tg.platform && tg.platform !== 'unknown' ? tg : null;
  }

  get available(): boolean {
    return this.app !== null;
  }

  private atLeast(v: string): boolean {
    try {
      return !!this.app?.isVersionAtLeast?.(v);
    } catch {
      return false;
    }
  }

  private safe(fn: () => void): void {
    try {
      fn();
    } catch {
      // Telegram throws on unsupported methods in old clients; the game never depends on them
    }
  }

  init(): void {
    const a = this.app;
    if (!a) return;
    this.safe(() => a.ready?.());
    this.safe(() => a.expand?.());
    if (this.atLeast('7.7')) this.safe(() => a.disableVerticalSwipes?.());
    if (this.atLeast('6.1')) {
      this.safe(() => a.setHeaderColor?.(BG));
      this.safe(() => a.setBackgroundColor?.(BG));
    }
    if (this.atLeast('7.10')) this.safe(() => a.setBottomBarColor?.(BG));
  }

  languageCode(): string | null {
    return this.app?.initDataUnsafe?.user?.language_code ?? null;
  }

  /** CloudStorage-backed store, or null when the client is too old or has none. */
  cloudStore(): KeyValueStore | null {
    const a = this.app;
    if (!a?.CloudStorage || !this.atLeast('6.9')) return null;
    return new TelegramCloudStore(a.CloudStorage);
  }

  /** Ask before closing while a boss fight is on (Telegram's own dialog). */
  setClosingConfirmation(on: boolean): void {
    const a = this.app;
    if (!a || !this.atLeast('6.2')) return;
    this.safe(() => (on ? a.enableClosingConfirmation?.() : a.disableClosingConfirmation?.()));
  }

  haptic(kind: HapticKind): void {
    const h = this.app?.HapticFeedback;
    if (!h || !this.atLeast('6.1')) {
      // browsers on Android still get a short buzz
      if (kind !== 'light') this.safe(() => navigator.vibrate?.(kind === 'heavy' ? 30 : 60));
      return;
    }
    this.safe(() => {
      if (kind === 'light' || kind === 'heavy') h.impactOccurred?.(kind);
      else h.notificationOccurred?.(kind);
    });
  }

  /** Device safe area plus Telegram's own header area (fullscreen mode), in CSS pixels. */
  safeArea(): Inset {
    const a = this.app;
    const s = a?.safeAreaInset ?? {};
    const c = a?.contentSafeAreaInset ?? {};
    const sum = (k: keyof Inset) => (s[k] ?? 0) + (c[k] ?? 0);
    return { top: sum('top'), bottom: sum('bottom'), left: sum('left'), right: sum('right') };
  }

  onViewportChanged(cb: () => void): void {
    const a = this.app;
    if (!a?.onEvent) return;
    for (const ev of ['viewportChanged', 'safeAreaChanged', 'contentSafeAreaChanged', 'fullscreenChanged']) this.safe(() => a.onEvent!(ev, cb));
  }

  /** Fires when the app is about to be hidden or closed — the moment to flush saves. */
  onClose(cb: () => void): void {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') cb();
    });
    window.addEventListener('pagehide', cb);
    window.addEventListener('beforeunload', cb);
    if (this.app?.onEvent) this.safe(() => this.app!.onEvent!('deactivated', cb));
  }
}

/** A store whose calls give up after `ms`, so a slow or hanging CloudStorage never blocks loading or saving. */
export function withTimeout(store: KeyValueStore, ms: number): KeyValueStore {
  const race = <T>(p: Promise<T>): Promise<T> =>
    Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('store timeout')), ms))]);
  return {
    get: (keys) => race(store.get(keys)),
    set: (items) => race(store.set(items)),
    remove: (keys) => race(store.remove(keys)),
  };
}
