import Phaser from 'phaser';
import { BALANCE } from '../../core/balance';
import { moveCircle } from '../../core/collision';
import { InputCollector } from '../../core/input';
import { combinedMods } from '../../core/inventory';
import { FOREST, TILE, tileAt, tileCenter, tileOf, type MapData } from '../../core/map';
import { PlayerFsm, type PlayerEvent } from '../../core/playerFsm';
import { restoreRuntime } from '../../core/save/autosave';
import { Stamina } from '../../core/stamina';
import { maxStamina } from '../../core/stats';
import type { Vec2 } from '../../core/types';
import { newWorld, playerMaxHp, type WorldState } from '../../core/world';
import { RES } from '../art/palette';
import { PlayerView } from '../entities/PlayerView';
import { KeyboardInput } from '../input/keyboard';
import { computeLayout, type Layout } from '../layout';
import { ForestView, isBlockedTile } from '../world/ForestView';

export const PLAYER_RADIUS = 12;

export class GameScene extends Phaser.Scene {
  readonly map: MapData = FOREST;
  world!: WorldState;
  fsm!: PlayerFsm;
  stamina!: Stamina;
  readonly collector = new InputCollector();
  pos: Vec2 = { x: 0, y: 0 };
  view!: PlayerView;
  forest!: ForestView;
  keyboard!: KeyboardInput;
  layout!: Layout;
  gateClosed = false;
  usingTouch = false;
  private blocked!: (tx: number, ty: number) => boolean;
  private bonfireFx = new Map<string, Phaser.GameObjects.GameObject[]>();

  constructor() {
    super('game');
  }

  create(): void {
    this.world = (this.registry.get('world') as WorldState | undefined) ?? newWorld(this.map);
    this.usingTouch = this.sys.game.device.input.touch;
    this.forest = new ForestView(this, this.map);
    this.blocked = isBlockedTile(this.map, false);
    this.buildBonfires();
    this.buildPlayer();

    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.map.width * TILE, this.map.height * TILE);
    cam.startFollow(this.view.root, false, 0.12, 0.12, 0, 30);
    cam.setBackgroundColor('#0f1310');
    this.applyLayout();
    this.scale.on('resize', this.applyLayout, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.applyLayout, this));

    this.keyboard = new KeyboardInput(this, this.collector, {
      onInventory: () => this.events.emit('openInventory'),
      onMenu: () => this.events.emit('openMenu'),
      onKeyboardUsed: () => {
        this.usingTouch = false;
        this.events.emit('inputModeChanged');
      },
    });
    this.game.events.on('blur', () => this.collector.reset());

    this.scene.launch('hud');
  }

  applyLayout(): void {
    this.layout = computeLayout(this.scale.width, this.scale.height, this.usingTouch);
    this.cameras.main.setZoom(this.layout.zoom);
    this.events.emit('layout', this.layout);
  }

  private buildPlayer(): void {
    const w = this.world;
    const rt = restoreRuntime(w);
    const inv = w.player.inv;
    const mods = combinedMods(inv);
    const maxHp = playerMaxHp(w);
    this.stamina = new Stamina(maxStamina(w.player.stats));
    this.fsm = new PlayerFsm({
      maxHp,
      stamina: this.stamina,
      weapon: BALANCE.weapons[inv.equipped.weapon],
      armor: BALANCE.armor[inv.equipped.armor],
      mods,
      flasks: rt.flasks,
      flaskHeal: Math.round(maxHp * BALANCE.flask.healFraction * mods.flaskHealMult),
    });
    this.fsm.restore(rt.hp, rt.flasks);
    this.pos = rt.pos;
    this.view = new PlayerView(this, this.fsm, inv);
    this.view.setPosition(this.pos.x, this.pos.y);
  }

  private buildBonfires(): void {
    for (const b of this.map.bonfires) {
      const c = tileCenter(b.tile);
      this.add.image(c.x, c.y, 'bonfire').setScale(1 / RES).setOrigin(0.5, 0.8).setDepth(c.y);
      this.setBonfireLit(b.id, this.world.litBonfires.includes(b.id));
    }
  }

  setBonfireLit(id: string, lit: boolean): void {
    const b = this.map.bonfires.find((x) => x.id === id)!;
    const c = tileCenter(b.tile);
    for (const o of this.bonfireFx.get(id) ?? []) o.destroy();
    if (!lit) {
      this.bonfireFx.set(id, []);
      return;
    }
    const glow = this.add.image(c.x, c.y - 6, 'light').setScale(2.4 / RES).setBlendMode(Phaser.BlendModes.ADD).setDepth(c.y + 1);
    const flames = [-7, 0, 7].map((dx, i) => {
      const f = this.add.image(c.x + dx, c.y - 4, 'fx_flame').setScale((i === 1 ? 1.3 : 0.9) / RES).setOrigin(0.5, 0.9).setDepth(c.y + 2);
      this.tweens.add({ targets: f, scaleY: f.scaleY * 1.25, scaleX: f.scaleX * 0.85, duration: 180 + i * 40, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      return f;
    });
    this.tweens.add({ targets: glow, alpha: 0.75, duration: 420, yoyo: true, repeat: -1 });
    const embers = this.add.particles(c.x, c.y - 10, 'fx_ember', {
      speedY: { min: -40, max: -20 },
      speedX: { min: -10, max: 10 },
      lifespan: 1200,
      frequency: 220,
      alpha: { start: 1, end: 0 },
      scale: { start: 1 / RES, end: 0.3 / RES },
    }).setDepth(c.y + 3);
    this.bonfireFx.set(id, [glow, ...flames, embers]);
  }

  update(time: number, delta: number): void {
    const dt = Math.min(delta, 50);
    this.keyboard.update();
    const intent = this.collector.poll(time);
    const events = this.fsm.update(dt, time, intent);
    this.handlePlayerEvents(events);
    this.movePlayer(dt);
    this.view.setPosition(this.pos.x, this.pos.y);
    this.view.sync(dt);
    this.forest.fadeTreesNear(this.pos.x, this.pos.y);
  }

  protected handlePlayerEvents(events: PlayerEvent[]): void {
    for (const e of events) {
      if (e.type === 'attackActive') this.slashFx();
    }
  }

  private movePlayer(dt: number): void {
    const v = this.fsm.velocity;
    if (v.x === 0 && v.y === 0) return;
    const thicket = tileAt(this.map, tileOf(this.pos)) === ',' ? 0.6 : 1;
    const d = { x: (v.x * dt * thicket) / 1000, y: (v.y * dt * thicket) / 1000 };
    this.pos = moveCircle(this.pos, d, PLAYER_RADIUS, this.blocked);
  }

  setGateClosed(closed: boolean): void {
    this.gateClosed = closed;
    this.blocked = isBlockedTile(this.map, closed);
    this.forest.setGateClosed(closed);
  }

  private slashFx(): void {
    const a = this.fsm.currentAttack();
    if (!a) return;
    const f = this.fsm.facing;
    const reach = Math.min(a.range, 90) * 0.6;
    const img = this.add
      .image(this.pos.x + Math.cos(f) * reach, this.pos.y - 22 + Math.sin(f) * reach * 0.6, 'fx_slash')
      .setRotation(f)
      .setScale((a.range / 60) / RES)
      .setDepth(this.pos.y + 5)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: img, alpha: 0, duration: 160, onComplete: () => img.destroy() });
  }
}
