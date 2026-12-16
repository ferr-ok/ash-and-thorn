import Phaser from 'phaser';
import { BALANCE } from '../../core/balance';
import { outgoingDamage } from '../../core/combat';
import { t } from '../../core/i18n';
import { combinedMods } from '../../core/inventory';
import { damageMult, levelUpCost, maxStamina, playerLevel, type StatName } from '../../core/stats';
import { upgradeCost } from '../../core/upgrade';
import { playerMaxHp, type WorldState } from '../../core/world';
import { textStyle } from '../ui/style';
import { TextButton, UI, blocker } from '../ui/widgets';
import type { GameScene } from './GameScene';

type Page = 'main' | 'level' | 'upgrade';

const STATS: StatName[] = ['vitality', 'endurance', 'strength'];

function lightDamage(w: WorldState): number {
  const inv = w.player.inv;
  const def = BALANCE.weapons[inv.equipped.weapon].light;
  return Math.round(outgoingDamage(def.damage, inv.weapons[inv.equipped.weapon] ?? 0, damageMult(w.player.stats), combinedMods(inv)));
}

/** Rest menu: level up, temper the weapon, open equipment, leave. Opening it already rested the player. */
export class BonfireScene extends Phaser.Scene {
  private gs!: GameScene;
  private bonfireId = '';
  private page: Page = 'main';
  private content!: Phaser.GameObjects.Container;
  private message = '';

  constructor() {
    super('bonfire');
  }

  init(data: { bonfireId: string }): void {
    this.bonfireId = data.bonfireId;
    this.page = 'main';
    this.message = t('bonfire.rested');
  }

  create(): void {
    this.gs = this.scene.get('game') as GameScene;
    blocker(this, 0.6);
    this.content = this.add.container(0, 0);
    this.render();
    this.scale.on('resize', this.render, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.render, this));
    // inventory closing returns here: refresh numbers
    this.events.on('resume', this.render, this);
    this.gs.events.on('worldChanged', this.render, this);
    this.events.once('shutdown', () => this.gs.events.off('worldChanged', this.render, this));
    const kb = this.input.keyboard!;
    kb.on('keydown-ESC', () => (this.page === 'main' ? this.leave() : this.go('main')));
  }

  private go(p: Page): void {
    this.page = p;
    this.message = '';
    this.render();
  }

  private leave(): void {
    this.gs.leaveBonfire();
    this.scene.stop();
  }

  private render(): void {
    if (!this.content) return;
    this.content.removeAll(true);
    const W = this.scale.width;
    const H = this.scale.height;
    const s = Math.min(1.25, Math.max(0.8, Math.min(W, H) / 390));
    const pw = Math.min(460, W - 24);
    const cx = W / 2;
    const rowH = 54 * s;
    const items: Phaser.GameObjects.GameObject[] = [];
    const top0 = (this.gs.layout?.safe.top ?? 0) + 110 * s;
    let y = top0;
    const w = this.gs.world;
    const ember = w.player.inv.materials.ember ?? 0;

    const title = (txt: string, size = 26) => {
      items.push(this.add.text(cx, y, txt, textStyle(size * s, '#e8b07a', { letterSpacing: 2 })).setOrigin(0.5, 0));
      y += size * s + 14;
    };
    const line = (txt: string, color = '#c9b99b', size = 15) => {
      if (!txt) return;
      const o = this.add.text(cx, y, txt, textStyle(size * s, color, { align: 'center', wordWrap: { width: pw } })).setOrigin(0.5, 0);
      items.push(o);
      y += o.height + 8;
    };
    const button = (label: string, onClick: () => void, opts: { sub?: string; disabled?: boolean } = {}) => {
      const h = opts.sub ? rowH * 1.15 : rowH;
      items.push(new TextButton(this, cx, y + h / 2, pw, h - 6, label, onClick, { size: 18 * s, ...opts }));
      y += h;
    };

    title(t(`bonfire.${this.bonfireId}`));
    line(t('bonfire.youHave', { shards: w.player.shards, ember }), '#bfe3ef');
    line(this.message, '#e8dcc4');
    y += 6;

    if (this.page === 'main') {
      button(t('bonfire.levelUp'), () => this.go('level'), { sub: t('bonfire.level', { n: playerLevel(w.player.stats) }) });
      const inv = w.player.inv;
      const lvl = inv.weapons[inv.equipped.weapon] ?? 0;
      button(t('bonfire.upgrade'), () => this.go('upgrade'), { sub: `${t(`item.${inv.equipped.weapon}.name`)} +${lvl}` });
      button(t('bonfire.inventory'), () => {
        this.scene.pause();
        this.scene.launch('inventory', { returnTo: 'bonfire' });
      });
      button(t('bonfire.leave'), () => this.leave());
    } else if (this.page === 'level') {
      const level = playerLevel(w.player.stats);
      const cost = levelUpCost(level);
      line(`${t('bonfire.level', { n: level })} · ${t('bonfire.cost', { n: cost })}`, '#e8dcc4', 16);
      for (const stat of STATS) {
        const cur = w.player.stats[stat];
        const next = { ...w.player.stats, [stat]: cur + 1 };
        const nextW: WorldState = { ...w, player: { ...w.player, stats: next } };
        const maxed = cur >= BALANCE.stats.maxStatLevel;
        let sub: string;
        if (maxed) sub = t('bonfire.maxed');
        else if (stat === 'vitality') sub = `${t('stat.hp')} ${playerMaxHp(w)} → ${playerMaxHp(nextW)}`;
        else if (stat === 'endurance') sub = `${t('stat.stamina')} ${maxStamina(w.player.stats)} → ${maxStamina(next)}`;
        else sub = `${t('stat.damage')} ${lightDamage(w)} → ${lightDamage(nextW)}`;
        button(`${t(`stat.${stat}`)}  ${cur}${maxed ? '' : ` → ${cur + 1}`}`, () => {
          if (this.gs.tryLevelUp(stat)) this.message = '';
          else this.message = t('bonfire.notEnough');
          this.render();
        }, { sub, disabled: maxed || w.player.shards < cost });
      }
      if (w.player.shards < cost) line(t('bonfire.notEnough'), '#d9826a');
      button(t('bonfire.back'), () => this.go('main'));
    } else {
      const inv = w.player.inv;
      const id = inv.equipped.weapon;
      const lvl = inv.weapons[id] ?? 0;
      const maxed = lvl >= BALANCE.upgrade.maxLevel;
      line(`${t(`item.${id}.name`)} +${lvl}${maxed ? '' : ` → +${lvl + 1}`}`, '#e8dcc4', 18);
      if (maxed) {
        line(t('bonfire.maxed'), '#d9826a');
      } else {
        const cost = upgradeCost(lvl + 1);
        const nextW: WorldState = { ...w, player: { ...w.player, inv: { ...inv, weapons: { ...inv.weapons, [id]: lvl + 1 } } } };
        line(`${t('stat.damage')} ${lightDamage(w)} → ${lightDamage(nextW)}`);
        line(t('bonfire.upgradeCost', { shards: cost.shards, ember: cost.ember }));
        const short = w.player.shards < cost.shards ? t('bonfire.notEnough') : ember < cost.ember ? t('bonfire.notEnoughEmber') : '';
        button(t('bonfire.upgrade'), () => {
          if (this.gs.tryUpgradeWeapon()) this.message = '';
          this.render();
        }, { disabled: short !== '', sub: short || undefined });
      }
      button(t('bonfire.back'), () => this.go('main'));
    }

    // frame behind everything
    const top = top0 - 16;
    const frame = this.add.graphics();
    frame.fillStyle(UI.ink, 0.55).fillRect(cx - pw / 2 - 14, top, pw + 28, y - top + 10);
    frame.lineStyle(1, UI.frame, 0.35).strokeRect(cx - pw / 2 - 14, top, pw + 28, y - top + 10);
    this.content.add([frame, ...items]);
  }
}
