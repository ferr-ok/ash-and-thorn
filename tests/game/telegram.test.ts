import { expect, test } from 'vitest';
import { MemoryStore, type KeyValueStore } from '../../src/core/save/stores';
import { TelegramBridge, withTimeout } from '../../src/game/telegram';

const fakeCloud = { setItem() {}, getItems() {}, removeItems() {} };

function tg(version: string, extra: object = {}) {
  const [maj, min] = version.split('.').map(Number);
  return {
    Telegram: {
      WebApp: {
        version,
        platform: 'android',
        isVersionAtLeast: (v: string) => {
          const [a, b] = v.split('.').map(Number);
          return maj > a || (maj === a && min >= (b ?? 0));
        },
        CloudStorage: fakeCloud,
        initDataUnsafe: { user: { language_code: 'ru' } },
        ...extra,
      },
    },
  };
}

test('plain browser: bridge unavailable, every call is safe', () => {
  const b = new TelegramBridge({});
  expect(b.available).toBe(false);
  expect(b.cloudStore()).toBeNull();
  expect(b.languageCode()).toBeNull();
  expect(b.safeArea()).toEqual({ top: 0, bottom: 0, left: 0, right: 0 });
  b.init();
  b.setClosingConfirmation(true);
});

test('telegram script outside Telegram (platform unknown) counts as unavailable', () => {
  expect(new TelegramBridge({ Telegram: { WebApp: { platform: 'unknown' } } }).available).toBe(false);
});

test('cloud storage needs client 6.9+', () => {
  expect(new TelegramBridge(tg('6.7')).cloudStore()).toBeNull();
  expect(new TelegramBridge(tg('7.0')).cloudStore()).not.toBeNull();
});

test('language code and safe area come from WebApp', () => {
  const b = new TelegramBridge(tg('8.0', { safeAreaInset: { top: 20, bottom: 30 }, contentSafeAreaInset: { top: 46 } }));
  expect(b.languageCode()).toBe('ru');
  expect(b.safeArea()).toEqual({ top: 66, bottom: 30, left: 0, right: 0 });
});

test('a method that throws on an old client does not break init', () => {
  const b = new TelegramBridge(tg('7.0', { ready() { throw new Error('unsupported'); } }));
  expect(() => b.init()).not.toThrow();
});

test('withTimeout gives up on a hanging store but passes fast reads through', async () => {
  const hanging: KeyValueStore = { get: () => new Promise(() => {}), set: async () => {}, remove: async () => {} };
  await expect(withTimeout(hanging, 20).get(['a'])).rejects.toThrow('store timeout');
  const mem = new MemoryStore();
  await mem.set({ a: '1' });
  expect(await withTimeout(mem, 20).get(['a'])).toEqual({ a: '1' });
});

test('withTimeout also gives up on a hanging write', async () => {
  const hanging: KeyValueStore = { get: async () => ({}), set: () => new Promise(() => {}), remove: () => new Promise(() => {}) };
  await expect(withTimeout(hanging, 20).set({ a: '1' })).rejects.toThrow('store timeout');
  await expect(withTimeout(hanging, 20).remove(['a'])).rejects.toThrow('store timeout');
});
