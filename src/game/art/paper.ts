import Phaser from 'phaser';
import { addTex, blob, cutPath, hatch, ink, jit, line, smoothPath, specks, type Ctx, type Rand } from './canvas';
import { PALETTE as C } from './palette';

// ── Hero ──────────────────────────────────────────────────────

function hero(scene: Phaser.Scene): void {
  addTex(scene, 'p_head', 36, 40, (ctx, r) => {
    // ash-grey hood with a drooping point
    ctx.beginPath();
    ctx.moveTo(6, 34);
    ctx.bezierCurveTo(2, 22, 6, 10, 15, 6);
    ctx.bezierCurveTo(19, 3, 22, 1, 27, 0.5);
    ctx.bezierCurveTo(24, 4, 26, 6, 29, 11);
    ctx.bezierCurveTo(33, 18, 33, 28, 29, 35);
    ctx.bezierCurveTo(22, 38, 12, 38, 6, 34);
    ctx.closePath();
    ink(ctx, '#5a5248', 1.8);
    ctx.save();
    ctx.clip();
    hatch(ctx, 2, 4, 32, 34, 14, r, C.ink, 5, 0.35);
    ctx.restore();
    // face in the hood opening
    blob(ctx, 19, 23, 9, 10, r, 0.04);
    ink(ctx, C.paper, 1.4);
    ctx.save();
    blob(ctx, 19, 23, 9, 10, r, 0);
    ctx.clip();
    ctx.fillStyle = C.paperShade;
    ctx.globalAlpha = 0.7;
    ctx.fillRect(9, 13, 20, 5);
    ctx.restore();
    // ash smudge across the cheek
    line(ctx, [[13, 27], [16, 28.5]], 1.4, '#7d746a');
    for (const ex of [16, 23]) {
      ctx.beginPath();
      ctx.ellipse(ex, 23, 2.3, 3.2, 0, 0, Math.PI * 2);
      ctx.fillStyle = C.ink;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + 0.8, 22, 0.7, 0, Math.PI * 2);
      ctx.fillStyle = C.paper;
      ctx.fill();
    }
    // hood rim
    ctx.beginPath();
    ctx.ellipse(19, 23, 10.5, 11.5, 0, Math.PI * 0.9, Math.PI * 2.1);
    ctx.strokeStyle = '#3a342e';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }, [0.5, 0.9]);

  addTex(scene, 'p_body_cloak', 30, 34, (ctx, r) => {
    const hem: [number, number][] = [[9, 2], [21, 2], [26, 14], [29, 31]];
    for (let x = 29; x >= 1; x -= 4) hem.push([x, 31 + (x % 8 === 1 ? 3 : 0) + jit(r, 1)]);
    hem.push([1, 31], [4, 14]);
    cutPath(ctx, hem, r, 0.5);
    ink(ctx, C.cloth, 1.6);
    ctx.save();
    cutPath(ctx, hem, r, 0);
    ctx.clip();
    hatch(ctx, 0, 8, 30, 26, 14, r, C.ink, 5, 0.4);
    line(ctx, [[15, 4], [15, 30]], 0.8, C.clothLight);
    ctx.restore();
    blob(ctx, 15, 4, 3, 2.5, r, 0.1, 8);
    ink(ctx, C.rust, 1);
  }, [0.5, 0.08]);

  addTex(scene, 'p_body_leather', 30, 34, (ctx, r) => {
    const pts: [number, number][] = [[7, 2], [23, 2], [26, 12], [25, 30], [5, 30], [4, 12]];
    cutPath(ctx, pts, r, 0.6);
    ink(ctx, C.leather, 1.6);
    ctx.save();
    cutPath(ctx, pts, r, 0);
    ctx.clip();
    ctx.fillStyle = C.leatherDark;
    ctx.fillRect(0, 20, 30, 4);
    ctx.setLineDash([1.5, 2]);
    line(ctx, [[15, 3], [15, 20]], 0.8, C.paperShade);
    ctx.setLineDash([]);
    hatch(ctx, 4, 4, 22, 26, 10, r, C.ink, 4, 0.3);
    ctx.restore();
    blob(ctx, 15, 22, 2.5, 2, r, 0.1, 8);
    ink(ctx, C.ironLight, 0.8);
  }, [0.5, 0.08]);

  addTex(scene, 'p_body_ironplate', 34, 34, (ctx, r) => {
    const pts: [number, number][] = [[9, 3], [25, 3], [28, 14], [26, 30], [8, 30], [6, 14]];
    cutPath(ctx, pts, r, 0.5);
    ink(ctx, C.iron, 1.8);
    ctx.save();
    cutPath(ctx, pts, r, 0);
    ctx.clip();
    for (const y of [12, 19, 25]) line(ctx, [[4, y], [30, y + 1]], 1, C.ink);
    ctx.fillStyle = C.ironLight;
    ctx.globalAlpha = 0.5;
    ctx.fillRect(10, 4, 4, 7);
    ctx.globalAlpha = 1;
    specks(ctx, 34, 34, 18, r, C.rust, 0.5, 0.9);
    ctx.restore();
    for (const [x, y] of [[5, 6], [29, 6]] as const) {
      blob(ctx, x, y, 6, 5, r, 0.12, 9);
      ink(ctx, C.ironLight, 1.4);
    }
    for (const x of [11, 17, 23]) {
      ctx.beginPath();
      ctx.arc(x, 16, 0.9, 0, Math.PI * 2);
      ctx.fillStyle = C.ink;
      ctx.fill();
    }
  }, [0.5, 0.1]);

  const sleeves: Record<string, string> = { cloak: C.cloth, leather: C.leatherDark, ironplate: C.iron };
  for (const [armor, color] of Object.entries(sleeves)) {
    addTex(scene, `p_arm_${armor}`, 9, 21, (ctx, r) => {
      cutPath(ctx, [[2, 1], [7, 1], [6.5, 15], [2.5, 15]], r, 0.4);
      ink(ctx, color, 1.3);
      blob(ctx, 4.5, 17, 2.8, 2.8, r, 0.1, 8);
      ink(ctx, C.paper, 1.2);
    }, [0.5, 0.08]);
  }

  addTex(scene, 'p_leg', 9, 19, (ctx, r) => {
    cutPath(ctx, [[2.5, 0], [6.5, 0], [6, 13], [3, 13]], r, 0.3);
    ink(ctx, '#1e1b22', 1.2);
    cutPath(ctx, [[1.5, 12], [7, 12], [8.5, 17.5], [1, 17.5]], r, 0.4);
    ink(ctx, C.barkDark, 1.2);
  }, [0.5, 0.04]);
}

// ── Weapons (drawn pointing up, pivot at the grip) ────────────

function weapons(scene: Phaser.Scene): void {
  addTex(scene, 'w_dagger', 8, 26, (ctx, r) => {
    cutPath(ctx, [[4, 1], [6.5, 6], [6, 17], [2.5, 17], [2, 7]], r, 0.4);
    ink(ctx, C.ironLight, 1.1);
    cutPath(ctx, [[1, 17], [7, 17], [7, 18.5], [1, 18.5]], r, 0.2);
    ink(ctx, C.rust, 0.9);
    cutPath(ctx, [[3, 18.5], [5, 18.5], [5, 25], [3, 25]], r, 0.2);
    ink(ctx, C.barkDark, 0.9);
  }, [0.5, 0.86]);

  addTex(scene, 'w_sword', 12, 58, (ctx, r) => {
    cutPath(ctx, [[6, 1], [8.5, 6], [8, 44], [4, 44], [3.5, 6]], r, 0.5);
    ink(ctx, C.ironLight, 1.3);
    line(ctx, [[6, 6], [6, 42]], 0.7, C.iron);
    cutPath(ctx, [[0.5, 44], [11.5, 44], [11, 47], [1, 47]], r, 0.3);
    ink(ctx, C.rust, 1);
    cutPath(ctx, [[4.5, 47], [7.5, 47], [7.5, 55], [4.5, 55]], r, 0.2);
    ink(ctx, C.barkDark, 1);
    blob(ctx, 6, 56, 2, 2, r, 0.1, 6);
    ink(ctx, C.rust, 0.8);
  }, [0.5, 0.88]);

  addTex(scene, 'w_axe', 28, 58, (ctx, r) => {
    cutPath(ctx, [[12.5, 4], [15.5, 4], [15, 57], [13, 57]], r, 0.4);
    ink(ctx, C.bark, 1.2);
    const head: [number, number][] = [[14, 6], [24, 2], [27, 12], [24, 22], [14, 17]];
    cutPath(ctx, head, r, 0.6);
    ink(ctx, C.iron, 1.4);
    line(ctx, [[25, 4], [26.5, 12], [24, 20]], 1.2, C.ironLight);
    cutPath(ctx, [[14, 8], [8, 6], [9, 14], [14, 15]], r, 0.4);
    ink(ctx, C.iron, 1.1);
  }, [0.5, 0.92]);

  addTex(scene, 'w_spear', 10, 96, (ctx, r) => {
    cutPath(ctx, [[4, 14], [6, 14], [6, 95], [4, 95]], r, 0.3);
    ink(ctx, C.thorn, 1.1);
    cutPath(ctx, [[5, 0], [8.5, 9], [5, 16], [1.5, 9]], r, 0.4);
    ink(ctx, C.ironLight, 1.1);
    for (let y = 22; y < 80; y += 9) {
      line(ctx, [[6, y], [8.5, y - 2.5]], 0.9, C.thornLight);
      line(ctx, [[4, y + 4], [1.5, y + 1.5]], 0.9, C.thornLight);
    }
  }, [0.5, 0.72]);

  addTex(scene, 'w_thornSickle', 38, 62, (ctx, r) => {
    cutPath(ctx, [[17.5, 14], [20.5, 14], [20, 61], [18, 61]], r, 0.4);
    ink(ctx, C.thorn, 1.2);
    ctx.beginPath();
    ctx.moveTo(19, 16);
    ctx.bezierCurveTo(6, 14, 1, 4, 10, 1);
    ctx.bezierCurveTo(20, -1, 34, 6, 37, 20);
    ctx.bezierCurveTo(30, 10, 22, 8, 19, 16);
    ctx.closePath();
    ink(ctx, C.bone, 1.4);
    ctx.save();
    ctx.clip();
    hatch(ctx, 4, 0, 34, 18, 10, r, C.blood, 4, 0.5);
    ctx.restore();
    for (let y = 24; y < 56; y += 8) line(ctx, [[20, y], [23.5, y - 3]], 1, C.thornLight);
  }, [0.5, 0.9]);
}

// ── Enemies ───────────────────────────────────────────────────

function eyes(ctx: Ctx, pts: [number, number][], color: string, rad = 1.6): void {
  for (const [x, y] of pts) {
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 4;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }
}

function shambler(scene: Phaser.Scene): void {
  addTex(scene, 'e_shambler_body', 48, 54, (ctx, r) => {
    // legs
    cutPath(ctx, [[15, 40], [21, 40], [20, 53], [13, 53]], r, 0.6);
    ink(ctx, C.rotDark, 1.4);
    cutPath(ctx, [[27, 40], [33, 40], [35, 53], [28, 53]], r, 0.6);
    ink(ctx, C.rotDark, 1.4);
    // hunched lumpy torso
    const torso: [number, number][] = [[8, 30], [10, 16], [20, 8], [32, 9], [40, 18], [42, 32], [36, 44], [12, 44]];
    smoothPath(ctx, torso.map(([x, y]) => [x + jit(r, 1.2), y + jit(r, 1.2)]));
    ink(ctx, C.rot, 1.8);
    ctx.save();
    smoothPath(ctx, torso);
    ctx.clip();
    specks(ctx, 48, 54, 30, r, C.mossLight, 0.5, 1.6);
    hatch(ctx, 6, 24, 38, 22, 16, r, C.ink, 5, 0.4);
    ctx.restore();
    // drooping head
    blob(ctx, 30, 16, 8, 7, r, 0.12);
    ink(ctx, C.rotDark, 1.5);
    eyes(ctx, [[28, 17], [33, 16.5]], C.emberLight, 1.2);
    // moss strands
    for (let i = 0; i < 4; i++) {
      const x = 14 + i * 7;
      line(ctx, [[x, 42], [x + jit(r, 2), 47 + r() * 3]], 1, C.mossLight);
    }
  }, [0.5, 0.95]);

  addTex(scene, 'e_shambler_arm', 12, 34, (ctx, r) => {
    cutPath(ctx, [[3, 1], [9, 1], [8, 26], [4, 26]], r, 0.7);
    ink(ctx, C.rot, 1.4);
    for (const dx of [-2, 1, 4]) line(ctx, [[6, 26], [6 + dx * 1.3, 33]], 1.6, C.bone);
  }, [0.5, 0.06]);
}

function hound(scene: Phaser.Scene): void {
  addTex(scene, 'e_hound_body', 54, 32, (ctx, r) => {
    for (const x of [12, 18, 36, 42]) {
      cutPath(ctx, [[x - 2, 18], [x + 2, 18], [x + 1 + jit(r, 1), 31], [x - 2, 31]], r, 0.4);
      ink(ctx, C.barkDark, 1.1);
    }
    const body: [number, number][] = [[6, 14], [14, 8], [30, 9], [44, 6], [50, 12], [46, 21], [30, 20], [12, 22]];
    smoothPath(ctx, body.map(([x, y]) => [x + jit(r, 0.8), y + jit(r, 0.8)]));
    ink(ctx, '#2e2624', 1.6);
    ctx.save();
    smoothPath(ctx, body);
    ctx.clip();
    for (let x = 20; x < 38; x += 4) line(ctx, [[x, 11], [x - 2, 19]], 0.9, C.bone);
    ctx.restore();
    // tail
    line(ctx, [[7, 14], [1, 8], [2, 4]], 2, C.ink);
    // ridge of hackles
    for (let x = 14; x < 44; x += 3) line(ctx, [[x, 9], [x - 1.5, 5 + jit(r, 1)]], 1, C.ink);
  }, [0.5, 0.92]);

  addTex(scene, 'e_hound_head', 26, 18, (ctx, r) => {
    const pts: [number, number][] = [[2, 5], [10, 2], [24, 7], [25, 10], [12, 11], [3, 12]];
    cutPath(ctx, pts, r, 0.5);
    ink(ctx, '#2e2624', 1.4);
    // jaw
    cutPath(ctx, [[5, 11], [22, 11], [18, 16], [6, 15]], r, 0.5);
    ink(ctx, C.barkDark, 1.2);
    for (let x = 10; x < 22; x += 3) line(ctx, [[x, 11], [x + 0.6, 13]], 0.9, C.bone);
    eyes(ctx, [[12, 6]], C.blood, 1.4);
    line(ctx, [[4, 3], [2, -1]], 1.4, C.ink);
  }, [0.15, 0.5]);
}

function thornGuard(scene: Phaser.Scene): void {
  addTex(scene, 'e_thornGuard_body', 34, 58, (ctx, r) => {
    for (const x of [12, 21]) {
      cutPath(ctx, [[x, 40], [x + 4, 40], [x + 4, 57], [x - 1, 57]], r, 0.4);
      ink(ctx, C.thorn, 1.2);
    }
    const robe: [number, number][] = [[10, 18], [24, 18], [27, 42], [7, 42]];
    cutPath(ctx, robe, r, 0.6);
    ink(ctx, C.thorn, 1.6);
    ctx.save();
    cutPath(ctx, robe, r, 0);
    ctx.clip();
    for (let y = 22; y < 42; y += 5) line(ctx, [[6, y], [28, y + 2]], 0.8, C.thornLight);
    ctx.restore();
    // head with a mask and thorn crown
    blob(ctx, 17, 12, 7, 8, r, 0.06);
    ink(ctx, C.bone, 1.6);
    line(ctx, [[13, 12], [21, 12]], 1.6, C.ink);
    eyes(ctx, [[14.5, 12], [19.5, 12]], C.emberLight, 0.9);
    for (let i = 0; i < 7; i++) {
      const x = 10 + i * 2.4;
      line(ctx, [[x, 6], [x + jit(r, 1.5), 0.5 + r() * 2]], 1.3, C.thorn);
    }
  }, [0.5, 0.96]);

  addTex(scene, 'e_thornGuard_shield', 24, 28, (ctx, r) => {
    blob(ctx, 12, 14, 10.5, 12.5, r, 0.04, 14);
    ink(ctx, C.bark, 1.8);
    ctx.save();
    blob(ctx, 12, 14, 10.5, 12.5, r, 0, 14);
    ctx.clip();
    for (let x = 4; x < 22; x += 4) line(ctx, [[x, 0], [x + 1, 28]], 0.8, C.barkDark);
    ctx.restore();
    // thorn emblem
    line(ctx, [[12, 5], [12, 23]], 1.4, C.thornLight);
    line(ctx, [[12, 10], [16, 7]], 1.1, C.thornLight);
    line(ctx, [[12, 16], [8, 13]], 1.1, C.thornLight);
  }, [0.5, 0.5]);
}

function lanternKeeper(scene: Phaser.Scene): void {
  addTex(scene, 'e_lanternKeeper_body', 34, 54, (ctx, r) => {
    const robe: [number, number][] = [[17, 2], [25, 10], [28, 30], [31, 52], [3, 52], [6, 30], [9, 10]];
    cutPath(ctx, robe, r, 0.6);
    ink(ctx, '#241f26', 1.7);
    ctx.save();
    cutPath(ctx, robe, r, 0);
    ctx.clip();
    hatch(ctx, 0, 16, 34, 38, 18, r, C.ink, 6, 0.45);
    // hood opening
    blob(ctx, 17, 13, 5.5, 6.5, r, 0.06);
    ctx.fillStyle = C.ink;
    ctx.fill();
    ctx.restore();
    eyes(ctx, [[15, 13], [19, 13]], C.lantern, 1);
    // tattered hem
    for (let x = 4; x < 31; x += 4) line(ctx, [[x, 51], [x + jit(r, 1), 54]], 1.2, C.ink);
  }, [0.5, 0.96]);

  addTex(scene, 'e_lanternKeeper_lantern', 16, 30, (ctx, r) => {
    line(ctx, [[8, 0], [8, 9]], 1.2, C.ink);
    ctx.save();
    ctx.shadowColor = C.lantern;
    ctx.shadowBlur = 10;
    cutPath(ctx, [[3, 10], [13, 10], [12, 25], [4, 25]], r, 0.4);
    ink(ctx, C.lantern, 1.3);
    ctx.restore();
    line(ctx, [[8, 10], [8, 25]], 0.8, C.ink);
    cutPath(ctx, [[2, 8], [14, 8], [12, 11], [4, 11]], r, 0.3);
    ink(ctx, C.iron, 1);
  }, [0.5, 0.04]);
}

function matron(scene: Phaser.Scene): void {
  addTex(scene, 'boss_body', 96, 118, (ctx, r) => {
    // bramble skirt
    const skirt: [number, number][] = [[34, 40], [62, 40], [74, 80], [92, 114], [4, 114], [22, 80]];
    cutPath(ctx, skirt, r, 1.2);
    ink(ctx, C.thorn, 2.2);
    ctx.save();
    cutPath(ctx, skirt, r, 0);
    ctx.clip();
    for (let i = 0; i < 26; i++) {
      const x = 4 + r() * 88;
      const y = 44 + r() * 70;
      line(ctx, [[x, y], [x + jit(r, 10), y + 6 + r() * 10]], 1.4, i % 3 ? C.thornLight : C.ink);
    }
    specks(ctx, 96, 118, 30, r, C.blood, 0.5, 1.4);
    ctx.restore();
    // thorns sticking out of the hem
    for (let x = 6; x < 92; x += 6) line(ctx, [[x, 112], [x + jit(r, 3), 117]], 1.4, C.ink);
    // bodice
    const torso: [number, number][] = [[36, 16], [60, 16], [64, 42], [32, 42]];
    cutPath(ctx, torso, r, 0.8);
    ink(ctx, '#2a1f22', 2);
    ctx.save();
    cutPath(ctx, torso, r, 0);
    ctx.clip();
    for (let y = 20; y < 42; y += 4) line(ctx, [[34, y], [62, y + 1]], 0.9, C.thornLight);
    ctx.restore();
  }, [0.5, 0.97]);

  addTex(scene, 'boss_head', 44, 52, (ctx, r) => {
    // pale mask
    blob(ctx, 22, 30, 12, 15, r, 0.04);
    ink(ctx, C.bone, 2);
    for (const ex of [17, 27]) {
      ctx.beginPath();
      ctx.ellipse(ex, 28, 3, 4.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = C.ink;
      ctx.fill();
    }
    eyes(ctx, [[17, 29], [27, 29]], C.blood, 1.1);
    line(ctx, [[18, 38], [22, 39.5], [26, 38]], 1.1, C.ink);
    // crack
    line(ctx, [[25, 16], [23, 22], [26, 25]], 0.9, C.ink);
    // thorn crown
    for (let i = 0; i < 11; i++) {
      const a = Math.PI + 0.2 + (i / 10) * (Math.PI - 0.4);
      const x0 = 22 + Math.cos(a) * 12;
      const y0 = 22 + Math.sin(a) * 10;
      const len = 8 + r() * 10;
      line(ctx, [[x0, y0], [x0 + Math.cos(a) * len, y0 + Math.sin(a) * len]], 2, C.thorn);
    }
  }, [0.5, 0.88]);

  addTex(scene, 'boss_arm', 22, 76, (ctx, r) => {
    const pts: [number, number][] = [[7, 1], [15, 1], [13, 30], [14, 58], [8, 58], [9, 30]];
    cutPath(ctx, pts, r, 0.8);
    ink(ctx, C.thorn, 1.6);
    for (let y = 8; y < 56; y += 7) line(ctx, [[13, y], [17 + r() * 3, y - 3]], 1.1, C.thornLight);
    // branch fingers
    for (const dx of [-7, -3, 1, 5, 8]) line(ctx, [[11, 58], [11 + dx, 70 + r() * 5]], 1.6, C.bone);
  }, [0.5, 0.04]);
}

// ── Effects ───────────────────────────────────────────────────

function effects(scene: Phaser.Scene): void {
  addTex(scene, 'fx_slash', 64, 64, (ctx) => {
    ctx.beginPath();
    ctx.arc(32, 32, 28, -1.1, 1.1);
    ctx.arc(32, 32, 20, 1.0, -1.0, true);
    ctx.closePath();
    const g = ctx.createLinearGradient(32, 0, 60, 32);
    g.addColorStop(0, 'rgba(255,245,225,0)');
    g.addColorStop(1, 'rgba(255,245,225,0.9)');
    ctx.fillStyle = g;
    ctx.fill();
  });

  addTex(scene, 'fx_telegraph', 26, 26, (ctx) => {
    ctx.save();
    ctx.shadowColor = C.emberLight;
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#fff1d6';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rad = i % 2 === 0 ? 12 : 3;
      ctx.lineTo(13 + Math.cos(a) * rad, 13 + Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });

  addTex(scene, 'fx_ember', 6, 6, (ctx) => {
    const g = ctx.createRadialGradient(3, 3, 0, 3, 3, 3);
    g.addColorStop(0, C.emberLight);
    g.addColorStop(1, 'rgba(232,116,42,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 6, 6);
  });

  addTex(scene, 'fx_spark', 4, 4, (ctx) => {
    ctx.fillStyle = '#fff1d6';
    ctx.fillRect(1, 1, 2, 2);
  });

  addTex(scene, 'fx_blood', 6, 6, (ctx) => {
    ctx.fillStyle = C.blood;
    ctx.beginPath();
    ctx.arc(3, 3, 2.5, 0, Math.PI * 2);
    ctx.fill();
  });

  addTex(scene, 'fx_shadow', 40, 14, (ctx) => {
    const g = ctx.createRadialGradient(20, 7, 0, 20, 7, 20);
    g.addColorStop(0, 'rgba(0,0,0,0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.save();
    ctx.scale(1, 0.35);
    ctx.fillRect(0, 0, 40, 40);
    ctx.restore();
  });

  addTex(scene, 'fx_crack', 64, 14, (ctx, r) => {
    let x = 0;
    let y = 7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    while (x < 64) {
      x += 4 + r() * 5;
      y = 7 + jit(r, 4);
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle = C.ember;
    ctx.lineWidth = 1.6;
    ctx.shadowColor = C.ember;
    ctx.shadowBlur = 5;
    ctx.stroke();
  });

  addTex(scene, 'proj_thorn', 22, 36, (ctx, r) => {
    cutPath(ctx, [[11, 0], [16, 22], [21, 35], [1, 35], [6, 22]], r, 0.8);
    ink(ctx, C.thorn, 1.5);
    line(ctx, [[11, 4], [11, 30]], 0.9, C.thornLight);
  }, [0.5, 0.95]);

  // a tall shaft of pale light over dropped shards, seen above the canopy
  addTex(scene, 'fx_pillar', 56, 320, (ctx) => {
    const g = ctx.createLinearGradient(0, 320, 0, 0);
    g.addColorStop(0, 'rgba(214,240,248,1)');
    g.addColorStop(0.3, 'rgba(191,227,239,0.75)');
    g.addColorStop(1, 'rgba(191,227,239,0)');
    const h = ctx.createLinearGradient(0, 0, 56, 0);
    h.addColorStop(0, 'rgba(0,0,0,0)');
    h.addColorStop(0.35, 'rgba(0,0,0,0.85)');
    h.addColorStop(0.5, 'rgba(0,0,0,1)');
    h.addColorStop(0.65, 'rgba(0,0,0,0.85)');
    h.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 56, 320);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = h;
    ctx.fillRect(0, 0, 56, 320);
    ctx.globalCompositeOperation = 'source-over';
  }, [0.5, 1]);

  addTex(scene, 'shard_pile', 26, 18, (ctx, r) => {
    ctx.save();
    ctx.shadowColor = C.shard;
    ctx.shadowBlur = 8;
    for (let i = 0; i < 6; i++) {
      const x = 4 + r() * 18;
      const h = 6 + r() * 8;
      cutPath(ctx, [[x, 17 - h], [x + 2.5, 17], [x - 2.5, 17]], r, 0.4);
      ink(ctx, C.shard, 0.8);
    }
    ctx.restore();
  }, [0.5, 0.9]);

  addTex(scene, 'proj_knife', 18, 6, (ctx, r) => {
    cutPath(ctx, [[0, 3], [12, 1], [18, 3], [12, 5]], r, 0.2);
    ink(ctx, C.ironLight, 1);
  });

  addTex(scene, 'proj_fire', 12, 14, (ctx, r) => {
    blob(ctx, 6, 9, 5, 5, r, 0.05);
    ink(ctx, C.rust, 1.2);
    cutPath(ctx, [[4.5, 1], [7.5, 1], [7.5, 5], [4.5, 5]], r, 0.2);
    ink(ctx, C.bone, 1);
    ctx.fillStyle = C.ember;
    ctx.fillRect(4, 8, 4, 3);
  });

  addTex(scene, 'proj_orb', 18, 18, (ctx) => {
    const g = ctx.createRadialGradient(9, 9, 0, 9, 9, 9);
    g.addColorStop(0, '#fff1d6');
    g.addColorStop(0.35, C.emberLight);
    g.addColorStop(1, 'rgba(232,116,42,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 18, 18);
  });

  addTex(scene, 'fx_flame', 16, 22, (ctx, r) => {
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.bezierCurveTo(14, 8, 15, 14, 12, 19);
    ctx.bezierCurveTo(10, 22, 6, 22, 4, 19);
    ctx.bezierCurveTo(1, 14, 3, 8 + jit(r, 1), 8, 0);
    const g = ctx.createLinearGradient(0, 22, 0, 0);
    g.addColorStop(0, '#fff1d6');
    g.addColorStop(0.4, C.emberLight);
    g.addColorStop(1, C.ember);
    ctx.fillStyle = g;
    ctx.fill();
  }, [0.5, 0.9]);
}

/** Старый Вожак — a hound half again as large, grey with age, scarred, with a ragged mane. */
function alphaHound(scene: Phaser.Scene): void {
  addTex(scene, 'e_alpha_body', 84, 48, (ctx, r) => {
    for (const x of [18, 27, 56, 65]) {
      cutPath(ctx, [[x - 3, 26], [x + 3, 26], [x + 2 + jit(r, 1), 46], [x - 3, 46]], r, 0.5);
      ink(ctx, C.barkDark, 1.4);
    }
    const body: [number, number][] = [[8, 22], [20, 11], [44, 13], [66, 7], [78, 16], [72, 31], [46, 30], [18, 33]];
    smoothPath(ctx, body.map(([x, y]) => [x + jit(r, 1), y + jit(r, 1)]));
    ink(ctx, '#4a4744', 2);
    ctx.save();
    smoothPath(ctx, body);
    ctx.clip();
    specks(ctx, 84, 48, 40, r, '#8a8580', 0.45, 1.5);
    for (let x = 30; x < 58; x += 5) line(ctx, [[x, 16], [x - 3, 28]], 1.1, C.bone);
    // old scars
    line(ctx, [[36, 18], [46, 25]], 1.2, C.blood);
    line(ctx, [[50, 15], [57, 22]], 1.2, C.blood);
    ctx.restore();
    line(ctx, [[10, 22], [2, 13], [3, 6]], 2.6, C.ink);
    // ragged mane over the shoulders
    for (let x = 48; x < 74; x += 2.5) line(ctx, [[x, 11], [x - 2, 2 + jit(r, 2)]], 1.4, '#6e6a66');
  }, [0.5, 0.92]);

  addTex(scene, 'e_alpha_head', 38, 26, (ctx, r) => {
    const pts: [number, number][] = [[2, 7], [14, 2], [35, 10], [36, 14], [17, 16], [4, 17]];
    cutPath(ctx, pts, r, 0.6);
    ink(ctx, '#4a4744', 1.8);
    cutPath(ctx, [[7, 16], [32, 15], [26, 23], [8, 22]], r, 0.6);
    ink(ctx, C.barkDark, 1.4);
    for (let x = 12; x < 31; x += 3.5) line(ctx, [[x, 15.5], [x + 0.8, 19]], 1.2, C.bone);
    eyes(ctx, [[17, 8]], C.emberLight, 2);
    line(ctx, [[5, 4], [3, -1]], 2, C.ink);
    line(ctx, [[10, 3], [9, -2]], 2, C.ink);
  }, [0.15, 0.5]);
}

/** Фонарная Вдова — tall, under a long veil, carrying a lantern hung from a pole. */
function lanternWidow(scene: Phaser.Scene): void {
  addTex(scene, 'e_widow_body', 40, 78, (ctx, r) => {
    const robe: [number, number][] = [[20, 2], [28, 9], [31, 34], [37, 76], [3, 76], [9, 34], [12, 9]];
    cutPath(ctx, robe, r, 0.7);
    ink(ctx, '#1d1a22', 1.8);
    ctx.save();
    cutPath(ctx, robe, r, 0);
    ctx.clip();
    hatch(ctx, 0, 20, 40, 58, 22, r, C.ink, 7, 0.45);
    // the veil: pale gauze falling from the crown to the waist
    ctx.globalAlpha = 0.55;
    cutPath(ctx, [[12, 4], [28, 4], [33, 40], [7, 40]], r, 0.8);
    ctx.fillStyle = C.paperShade;
    ctx.fill();
    ctx.globalAlpha = 1;
    for (let x = 10; x < 32; x += 3) line(ctx, [[x, 8], [x + jit(r, 2), 40]], 0.6, C.paper);
    ctx.restore();
    eyes(ctx, [[17, 15], [23, 15]], C.lantern, 1.1);
    for (let x = 5; x < 36; x += 4) line(ctx, [[x, 75], [x + jit(r, 1.5), 78]], 1.2, C.ink);
  }, [0.5, 0.97]);

  addTex(scene, 'e_widow_pole', 26, 96, (ctx, r) => {
    // the pole, held near its foot, the lantern hanging from a crook at the top
    line(ctx, [[8, 96], [8, 6], [16, 2], [20, 6]], 2.2, C.barkDark);
    line(ctx, [[20, 6], [20, 13]], 1, C.ink);
    ctx.save();
    ctx.shadowColor = C.lantern;
    ctx.shadowBlur = 14;
    cutPath(ctx, [[14, 14], [26, 14], [25, 30], [15, 30]], r, 0.4);
    ink(ctx, C.lantern, 1.4);
    ctx.restore();
    line(ctx, [[20, 14], [20, 30]], 0.8, C.ink);
    cutPath(ctx, [[13, 12], [26, 12], [24, 15], [15, 15]], r, 0.3);
    ink(ctx, C.iron, 1);
  }, [0.3, 0.8]);
}

export function generatePaperTextures(scene: Phaser.Scene): void {
  hero(scene);
  weapons(scene);
  shambler(scene);
  hound(scene);
  thornGuard(scene);
  lanternKeeper(scene);
  alphaHound(scene);
  lanternWidow(scene);
  matron(scene);
  effects(scene);
}

export type { Rand };
