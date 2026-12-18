import { afterEach, expect, test, vi } from 'vitest';
import { STRINGS, detectLang, getLang, setLang, t } from '../../src/core/i18n';
import { ALL_ITEM_IDS, ITEMS } from '../../src/core/items';
import { ENEMIES } from '../../src/core/enemies';

afterEach(() => setLang('en'));

test('detectLang', () => {
  expect(detectLang('ru')).toBe('ru');
  expect(detectLang('ru-RU')).toBe('ru');
  expect(detectLang('de')).toBe('en');
  expect(detectLang(undefined)).toBe('en');
  expect(detectLang(null)).toBe('en');
});

test('ru and en have the same keys', () => {
  expect(Object.keys(STRINGS.ru).sort()).toEqual(Object.keys(STRINGS.en).sort());
});

test('no empty strings', () => {
  for (const lang of ['ru', 'en'] as const) for (const [k, v] of Object.entries(STRINGS[lang])) expect(v.trim(), `${lang}:${k}`).not.toBe('');
});

test('every item and enemy has name strings', () => {
  for (const id of ALL_ITEM_IDS) {
    expect(STRINGS.en[ITEMS[id].nameKey], id).toBeDefined();
    expect(STRINGS.en[ITEMS[id].descKey], id).toBeDefined();
  }
  for (const k of Object.keys(ENEMIES)) expect(STRINGS.en[`enemy.${k}`], k).toBeDefined();
});

test('title in both languages', () => {
  setLang('ru');
  expect(t('game.title')).toBe('Пепел и Терн');
  setLang('en');
  expect(t('game.title')).toBe('Ash & Thorn');
  expect(getLang()).toBe('en');
});

test('params substitute', () => {
  setLang('en');
  expect(t('hud.shards', { n: 5 })).toContain('5');
  setLang('ru');
  expect(t('pickup.got', { item: 'X' })).toContain('X');
});

test('missing key returns the key and warns once', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect(t('nope.nothing')).toBe('nope.nothing');
  t('nope.nothing');
  expect(warn).toHaveBeenCalledTimes(1);
  warn.mockRestore();
});

test('farm, chest, fragment and region strings exist in both languages', () => {
  for (const k of ['prompt.open', 'prompt.fragment', 'toast.fragment', 'region.south', 'region.river', 'region.east']) {
    expect(STRINGS.ru[k], k).toBeDefined();
    expect(STRINGS.en[k], k).toBeDefined();
  }
});
