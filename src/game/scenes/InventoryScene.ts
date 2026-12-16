import Phaser from 'phaser';
import { BALANCE } from '../../core/balance';
import { incomingDamage, outgoingDamage } from '../../core/combat';
import { t } from '../../core/i18n';
import { combinedMods, type EquipSlot, type InventoryState } from '../../core/inventory';
import type { ArmorId, ConsumableId, ItemId, TalismanId, WeaponId } from '../../core/items';
import { damageMult } from '../../core/stats';
import { RES } from '../art/palette';
import { textStyle } from '../ui/style';
import { TextButton, UI, blocker } from '../ui/widgets';
import type { GameScene } from './GameScene';

type Tab = 'weapons' | 'armor' | 'talismans' | 'items';
const TABS: Tab[] = ['weapons', 'armor', 'talismans', 'items'];

const ICON: Partial<Record<ItemId, string>> = {
  throwingKnife: 'proj_knife',
  fireFlask: 'proj_fire',
  herb: 'item_glint',
  ember: 'fx_ember',
};

function iconKey(id: ItemId, tab: Tab): string {
  if (tab === 'weapons') return `w_${id}`;
  if (tab === 'armor') return `p_body_${id}`;
  if (tab === 'talismans') return 'icon_talisman';
  return ICON[id] ?? 'item_glint';
}

function ensureTalismanIcon(scene: Phaser.Scene): void {
  if (scene.textures.exists('icon_talisman')) return;
  const g = scene.make.graphics({}, false);
  g.lineStyle(3, 0xc9b99b, 1).strokeCircle(24, 30, 14);
  g.lineBetween(24, 4, 24, 16);
  g.fillStyle(0xe8742a, 1).fillCircle(24, 30, 6);
  g.lineStyle(2, 0x6b8a4a, 1).lineBetween(14, 40, 34, 20).lineBetween(20, 44, 38, 26);
  g.generateTexture('icon_talisman', 48, 48);
  g.destroy();
}

const ROLL_TIER: Record<string, string> = { light: 'roll.light', medium: 'roll.medium', heavy: 'roll.heavy' };

/** Equipment screen. The world keeps running (souls rule); equipment only changes while idle or walking. */
export class InventoryScene extends Phaser.Scene {
  private gs!: GameScene;
  private tab: Tab = 'weapons';
  private talismanSlot: 0 | 1 = 0;
  private focus: ItemId | null = null;
  private content!: Phaser.GameObjects.Container;
  private returnTo: string | null = null;

  constructor() {
    super('inventory');
  }

  init(data: { returnTo?: string }): void {
    this.returnTo = data?.returnTo ?? null;
    this.focus = null;
  }

  create(): void {
    this.gs = this.scene.get('game') as GameScene;
    ensureTalismanIcon(this);
    this.gs.collector.reset();
    blocker(this, 0.55);
    this.content = this.add.container(0, 0);
    this.focus = this.gs.world.player.inv.equipped.weapon;
    this.render();
    this.scale.on('resize', this.render, this);
    this.gs.events.on('worldChanged', this.render, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.render, this);
      this.gs.events.off('worldChanged', this.render, this);
    });
    this.input.keyboard!.on('keydown-ESC', () => this.close());
  }

  close(): void {
    this.scene.stop();
    if (this.returnTo && this.scene.isPaused(this.returnTo)) this.scene.resume(this.returnTo);
  }

  private owned(inv: InventoryState, tab: Tab): ItemId[] {
    switch (tab) {
      case 'weapons': return Object.keys(inv.weapons) as WeaponId[];
      case 'armor': return [...inv.armor];
      case 'talismans': return [...inv.talismans];
      case 'items': {
        const c = (Object.keys(inv.consumables) as ConsumableId[]).filter((id) => (inv.consumables[id] ?? 0) > 0);
        const m = (inv.materials.ember ?? 0) > 0 ? (['ember'] as ItemId[]) : [];
        return [...c, ...m];
      }
    }
  }

  private equippedIn(inv: InventoryState, id: ItemId): boolean {
    const e = inv.equipped;
    return e.weapon === id || e.armor === id || e.talismans.includes(id as TalismanId) || e.quick === id;
  }

  private onItem(id: ItemId): void {
    this.focus = id;
    const inv = this.gs.world.player.inv;
    const on = this.equippedIn(inv, id);
    let slot: EquipSlot | null = null;
    let value: ItemId | null = id;
    if (this.tab === 'weapons' && !on) slot = 'weapon';
    else if (this.tab === 'armor' && !on) slot = 'armor';
    else if (this.tab === 'talismans') {
      if (on) {
        slot = inv.equipped.talismans[0] === id ? 'talisman0' : 'talisman1';
        value = null;
      } else {
        const empty = inv.equipped.talismans.findIndex((x) => x === null);
        slot = empty === -1 ? (`talisman${this.talismanSlot}` as EquipSlot) : (`talisman${empty}` as EquipSlot);
      }
    } else if (this.tab === 'items' && id !== 'ember') {
      slot = 'quick';
      if (on) value = null;
    }
    if (slot) this.gs.tryEquip(slot, value);
    this.render();
  }

  private render(): void {
    if (!this.content) return;
    this.content.removeAll(true);
    const W = this.scale.width;
    const H = this.scale.height;
    const s = Math.min(1.2, Math.max(0.78, Math.min(W, H) / 390));
    const pw = Math.min(560, W - 20);
    const left = (W - pw) / 2;
    const cx = W / 2;
    const out: Phaser.GameObjects.GameObject[] = [];
    const inv = this.gs.world.player.inv;
    // start below the HUD bars and the menu/bag buttons, which stay visible (the world keeps running)
    let y = (this.gs.layout?.safe.top ?? 0) + 104 * s;

    // header
    out.push(this.add.text(left, y, t('inv.title'), textStyle(24 * s, '#e8b07a')).setOrigin(0, 0));
    out.push(new TextButton(this, left + pw - 22 * s, y + 14 * s, 40 * s, 34 * s, '✕', () => this.close(), { size: 18 * s }));
    y += 46 * s;

    // equipped slots
    const slots: { slot: EquipSlot; id: ItemId | null; tab: Tab; label: string }[] = [
      { slot: 'weapon', id: inv.equipped.weapon, tab: 'weapons', label: t('inv.weapons') },
      { slot: 'armor', id: inv.equipped.armor, tab: 'armor', label: t('inv.armor') },
      { slot: 'talisman0', id: inv.equipped.talismans[0], tab: 'talismans', label: t('inv.slot1') },
      { slot: 'talisman1', id: inv.equipped.talismans[1], tab: 'talismans', label: t('inv.slot2') },
      { slot: 'quick', id: inv.equipped.quick, tab: 'items', label: t('inv.quick') },
    ];
    const box = Math.min(62 * s, (pw - 4 * 8) / 5);
    slots.forEach((sl, i) => {
      const x = left + i * (box + (pw - 5 * box) / 4);
      const selected = this.tab === sl.tab && (sl.tab !== 'talismans' || `talisman${this.talismanSlot}` === sl.slot);
      const g = this.add.graphics();
      g.fillStyle(UI.panel, 0.92).fillRect(x, y, box, box);
      g.lineStyle(selected ? 2 : 1, selected ? UI.ember : UI.frame, selected ? 1 : 0.55).strokeRect(x, y, box, box);
      out.push(g);
      if (sl.id) out.push(this.icon(sl.id, sl.tab, x + box / 2, y + box / 2, box * 0.8));
      if (sl.slot === 'quick' && sl.id) {
        out.push(this.add.text(x + box - 3, y + box - 2, String(inv.consumables[sl.id as ConsumableId] ?? 0), textStyle(12 * s)).setOrigin(1, 1));
      }
      const zone = this.add.zone(x + box / 2, y + box / 2, box, box).setInteractive({ useHandCursor: true });
      zone.on('pointerup', () => {
        this.tab = sl.tab;
        if (sl.slot === 'talisman0') this.talismanSlot = 0;
        if (sl.slot === 'talisman1') this.talismanSlot = 1;
        this.focus = sl.id;
        this.render();
      });
      out.push(zone);
    });
    y += box + 12;

    // tabs
    const tw = pw / 4;
    TABS.forEach((tab, i) => {
      out.push(new TextButton(this, left + tw * i + tw / 2, y + 18 * s, tw - 4, 34 * s, t(`inv.${tab}`), () => {
        this.tab = tab;
        this.focus = this.owned(inv, tab)[0] ?? null;
        this.render();
      }, { size: 14 * s, selected: this.tab === tab }));
    });
    y += 44 * s;

    // list
    const ids = this.owned(inv, this.tab);
    const rowH = 46 * s;
    const detailH = 120 * s;
    const maxRows = Math.max(2, Math.floor((H - y - detailH - 16) / rowH));
    if (ids.length === 0) {
      out.push(this.add.text(cx, y + 10, t('inv.empty'), textStyle(16 * s, '#8a8070')).setOrigin(0.5, 0));
      y += rowH;
    }
    ids.slice(0, maxRows).forEach((id) => {
      const on = this.equippedIn(inv, id);
      let sub = '';
      if (this.tab === 'weapons') sub = `+${inv.weapons[id as WeaponId] ?? 0}`;
      if (this.tab === 'items') sub = t('inv.count', { n: id === 'ember' ? inv.materials.ember ?? 0 : inv.consumables[id as ConsumableId] ?? 0 });
      if (on) sub = sub ? `${sub} · ${t('inv.equipped')}` : t('inv.equipped');
      const b = new TextButton(this, cx, y + rowH / 2, pw, rowH - 4, t(`item.${id}.name`), () => this.onItem(id), {
        size: 16 * s, align: 'left', sub: sub || undefined, selected: this.focus === id, indent: rowH * 0.8,
      });
      out.push(b);
      out.push(this.icon(id, this.tab, left + 22 * s, y + rowH / 2, rowH * 0.72));
      y += rowH;
    });

    // details
    y += 6;
    if (this.focus) {
      const d = this.details(this.focus);
      out.push(this.add.text(left, y, t(`item.${this.focus}.name`), textStyle(17 * s, '#e8b07a')));
      y += 24 * s;
      const desc = this.add.text(left, y, `${t(`item.${this.focus}.desc`)}${d ? `\n${d}` : ''}`, textStyle(14 * s, '#c9b99b', { wordWrap: { width: pw }, lineSpacing: 4 }));
      out.push(desc);
    }
    this.content.add(out);
  }

  private icon(id: ItemId, tab: Tab, x: number, y: number, size: number): Phaser.GameObjects.Image {
    const img = this.add.image(x, y, iconKey(id, tab));
    if (tab === 'weapons') img.setRotation(Math.PI / 4);
    const span = tab === 'weapons' ? Math.max(img.width, img.height) * 0.75 : Math.max(img.width, img.height);
    img.setScale(Math.min(size / span, 1.4 / RES * 2));
    return img;
  }

  /** Stat lines comparing the focused item with what is equipped now. */
  private details(id: ItemId): string {
    const w = this.gs.world;
    const inv = w.player.inv;
    const mods = combinedMods(inv);
    if (this.tab === 'weapons') {
      const dmg = (wid: WeaponId) =>
        Math.round(outgoingDamage(BALANCE.weapons[wid].light.damage, inv.weapons[wid] ?? 0, damageMult(w.player.stats), mods));
      const cur = dmg(inv.equipped.weapon);
      const next = dmg(id as WeaponId);
      const def = BALANCE.weapons[id as WeaponId];
      return `${t('stat.damage')}: ${cur} → ${next} · ${t('stat.stamina')}: ${def.light.stamina}`;
    }
    if (this.tab === 'armor') {
      const cur = BALANCE.armor[inv.equipped.armor];
      const next = BALANCE.armor[id as ArmorId];
      // shown as damage taken from a 100-damage hit
      const taken = (a: typeof cur) => incomingDamage(100, a.defense + mods.defenseAdd);
      return `${t('stat.defense')}: ${100 - taken(cur)}% → ${100 - taken(next)}% · ${t('stat.roll')}: ${t(ROLL_TIER[cur.weight])} → ${t(ROLL_TIER[next.weight])}`;
    }
    return '';
  }
}
