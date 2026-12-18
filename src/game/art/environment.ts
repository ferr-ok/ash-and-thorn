import Phaser from 'phaser';
import { addTex, blob, cutPath, hatch, ink, jit, line, specks, type Ctx, type Rand } from './canvas';
import { PALETTE as C } from './palette';

const T = 64;

function grassTuft(ctx: Ctx, x: number, y: number, r: Rand, color: string): void {
  for (let i = 0; i < 4; i++) line(ctx, [[x, y], [x + jit(r, 3), y - 3 - r() * 4]], 0.9, color);
}

function ground(scene: Phaser.Scene): void {
  for (let v = 0; v < 4; v++) {
    addTex(scene, `tile_ground_${v}`, T, T, (ctx, r) => {
      ctx.fillStyle = C.earth;
      ctx.fillRect(0, 0, T, T);
      for (let i = 0; i < 3; i++) {
        blob(ctx, r() * T, r() * T, 8 + r() * 12, 5 + r() * 8, r, 0.2);
        ctx.fillStyle = C.earthLight;
        ctx.globalAlpha = 0.5;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      specks(ctx, T, T, 26, r, C.ink, 0.35, 1);
      specks(ctx, T, T, 8, r, C.bone, 0.12, 0.8);
      for (let i = 0; i < 2 + v; i++) grassTuft(ctx, 6 + r() * 52, 10 + r() * 50, r, i % 2 ? C.moss : C.mossLight);
    });
  }

  addTex(scene, 'tile_canopy', T, T, (ctx, r) => {
    ctx.fillStyle = '#0f1310';
    ctx.fillRect(0, 0, T, T);
    specks(ctx, T, T, 30, r, C.pine, 0.8, 3);
    specks(ctx, T, T, 12, r, C.pineLight, 0.5, 2);
  });

  addTex(scene, 'tile_water', T, T, (ctx, r) => {
    ctx.fillStyle = C.water;
    ctx.fillRect(0, 0, T, T);
    for (let i = 0; i < 5; i++) {
      const x = r() * T;
      const y = r() * T;
      line(ctx, [[x, y], [x + 8 + r() * 8, y + jit(r, 1)]], 1, C.waterLight);
    }
    specks(ctx, T, T, 6, r, C.shard, 0.12, 0.8);
  });

  addTex(scene, 'tile_thicket', T, T, (ctx, r) => {
    for (let i = 0; i < 14; i++) {
      const x = r() * T;
      const y = 10 + r() * 50;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + jit(r, 14), y - 10, x + jit(r, 18), y - 18 - r() * 8);
      ctx.strokeStyle = i % 2 ? C.thorn : C.ink;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    specks(ctx, T, T, 10, r, C.thornLight, 0.7, 1);
  });
}

function trees(scene: Phaser.Scene): void {
  // crooked dead trees
  for (let v = 0; v < 3; v++) {
    addTex(scene, `tree_${v}`, 96, 156, (ctx, r) => {
      const lean = jit(r, 10);
      // trunk
      ctx.beginPath();
      ctx.moveTo(40, 156);
      ctx.bezierCurveTo(42 + lean, 110, 36 - lean, 70, 46 + lean, 20);
      ctx.lineTo(52 + lean, 22);
      ctx.bezierCurveTo(44 - lean, 72, 52 + lean, 110, 58, 156);
      ctx.closePath();
      ink(ctx, C.bark, 2);
      ctx.save();
      ctx.clip();
      hatch(ctx, 30, 20, 30, 136, 30, r, C.ink, 7, 0.5);
      ctx.restore();
      // branches
      const branch = (x: number, y: number, dir: number, len: number, w: number, depth: number) => {
        const a = -Math.PI / 2 + dir * (0.5 + r() * 0.6);
        const x2 = x + Math.cos(a) * len;
        const y2 = y + Math.sin(a) * len;
        line(ctx, [[x, y], [(x + x2) / 2 + jit(r, 3), (y + y2) / 2 + jit(r, 3)], [x2, y2]], w, C.ink);
        if (depth > 0) {
          branch(x2, y2, dir, len * 0.6, w * 0.6, depth - 1);
          branch(x2, y2, -dir * 0.5, len * 0.5, w * 0.5, depth - 1);
        }
      };
      for (let i = 0; i < 5; i++) {
        const y = 30 + i * 16 + jit(r, 4);
        branch(46 + lean * (1 - i / 5), y, i % 2 ? 1 : -1, 20 + r() * 16, 3, 2);
      }
      // a few dark leaf clumps
      for (let i = 0; i < 5; i++) {
        blob(ctx, 20 + r() * 56, 14 + r() * 60, 9 + r() * 8, 6 + r() * 5, r, 0.3);
        ink(ctx, i % 2 ? C.pine : C.pineLight, 1.2);
      }
    }, [0.5, 0.96]);
  }

  // jagged dark firs
  for (let v = 0; v < 2; v++) {
    addTex(scene, `fir_${v}`, 84, 150, (ctx, r) => {
      line(ctx, [[42, 150], [42, 120]], 7, C.barkDark);
      const tiers = 5;
      for (let i = 0; i < tiers; i++) {
        const top = 6 + i * 22;
        const bottom = top + 40;
        const half = 12 + i * 7;
        const pts: [number, number][] = [[42 + jit(r, 2), top]];
        const steps = 6;
        for (let s = 0; s <= steps; s++) {
          const x = 42 + half - (s / steps) * half * 2;
          const y = bottom - (s % 2 ? 6 + r() * 4 : 0);
          pts.push([x, y]);
        }
        cutPath(ctx, pts, r, 1.2);
        ink(ctx, i % 2 ? C.pine : C.pineLight, 1.8);
      }
      specks(ctx, 84, 140, 14, r, C.ink, 0.4, 1.5);
    }, [0.5, 0.97]);
  }

  for (let v = 0; v < 3; v++) {
    addTex(scene, `bush_${v}`, 44, 32, (ctx, r) => {
      for (let i = 0; i < 4; i++) {
        blob(ctx, 10 + i * 8 + jit(r, 2), 18 + jit(r, 3), 9, 8, r, 0.25);
        ink(ctx, i % 2 ? C.moss : C.pine, 1.4);
      }
      for (let i = 0; i < 3; i++) grassTuft(ctx, 8 + r() * 28, 30, r, C.mossLight);
    }, [0.5, 0.92]);
    addTex(scene, `rock_${v}`, 34, 24, (ctx, r) => {
      cutPath(ctx, [[3, 20], [7, 8], [16, 3], [27, 6], [31, 18], [26, 22], [8, 22]], r, 1.5);
      ink(ctx, '#4a4743', 1.6);
      line(ctx, [[12, 8], [15, 15]], 0.9, C.ink);
      specks(ctx, 34, 24, 6, r, C.mossLight, 0.6, 1.4);
    }, [0.5, 0.9]);
  }
}

function props(scene: Phaser.Scene): void {
  addTex(scene, 'gate', T, 84, (ctx, r) => {
    for (let i = 0; i < 4; i++) {
      const x = 6 + i * 15;
      cutPath(ctx, [[x, 82], [x, 18], [x + 5, 6 + r() * 6], [x + 10, 18], [x + 10, 82]], r, 0.8);
      ink(ctx, C.bark, 1.6);
    }
    for (const y of [30, 62]) line(ctx, [[2, y], [62, y + jit(r, 2)]], 3, C.barkDark);
    for (let i = 0; i < 16; i++) {
      const x = r() * T;
      const y = 20 + r() * 60;
      line(ctx, [[x, y], [x + jit(r, 6), y - 4 - r() * 4]], 1.3, C.thornLight);
    }
  }, [0.5, 0.95]);

  addTex(scene, 'bonfire', 56, 44, (ctx, r) => {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      blob(ctx, 28 + Math.cos(a) * 20, 32 + Math.sin(a) * 8, 5, 4, r, 0.2, 8);
      ink(ctx, '#4a4743', 1.2);
    }
    // charred logs
    cutPath(ctx, [[12, 34], [42, 26], [44, 30], [14, 38]], r, 0.6);
    ink(ctx, C.barkDark, 1.4);
    cutPath(ctx, [[14, 26], [44, 34], [42, 38], [12, 30]], r, 0.6);
    ink(ctx, C.bark, 1.4);
    // an old carved stake
    cutPath(ctx, [[26, 32], [26, 4], [28, 0], [30, 4], [30, 32]], r, 0.4);
    ink(ctx, C.barkDark, 1.4);
    line(ctx, [[27, 10], [29, 14], [27, 18]], 0.9, C.ember);
    specks(ctx, 56, 44, 10, r, C.bone, 0.4, 1);
  }, [0.5, 0.8]);

  addTex(scene, 'item_glint', 26, 26, (ctx) => {
    const g = ctx.createRadialGradient(13, 13, 0, 13, 13, 13);
    g.addColorStop(0, 'rgba(255,245,220,0.95)');
    g.addColorStop(0.25, 'rgba(255,220,160,0.6)');
    g.addColorStop(1, 'rgba(255,220,160,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 26, 26);
    line(ctx, [[13, 2], [13, 24]], 1, 'rgba(255,245,220,0.7)');
    line(ctx, [[2, 13], [24, 13]], 1, 'rgba(255,245,220,0.7)');
  });

  addTex(scene, 'corpse', 44, 22, (ctx, r) => {
    cutPath(ctx, [[4, 14], [14, 8], [36, 9], [42, 15], [34, 20], [8, 20]], r, 1);
    ink(ctx, C.cloth, 1.4);
    blob(ctx, 38, 12, 5, 4.5, r, 0.1);
    ink(ctx, C.bone, 1.2);
  }, [0.5, 0.7]);

  addTex(scene, 'pillar', 40, 90, (ctx, r) => {
    cutPath(ctx, [[6, 88], [8, 20], [14, 8], [22, 14], [30, 4], [34, 26], [34, 88]], r, 1.2);
    ink(ctx, '#3e3b38', 1.8);
    hatch(ctx, 8, 20, 26, 66, 18, r, C.ink, 6, 0.5);
    for (let i = 0; i < 6; i++) line(ctx, [[6 + r() * 28, 30 + r() * 50], [6 + r() * 28, 30 + r() * 50]], 1.2, C.thorn);
  }, [0.5, 0.95]);
}

function overlays(scene: Phaser.Scene): void {
  addTex(scene, 'vignette', 256, 256, (ctx) => {
    const g = ctx.createRadialGradient(128, 128, 60, 128, 128, 182);
    g.addColorStop(0, 'rgba(8,6,5,0)');
    g.addColorStop(0.65, 'rgba(8,6,5,0.45)');
    g.addColorStop(1, 'rgba(8,6,5,0.95)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  });

  addTex(scene, 'fog', 256, 256, (ctx, r) => {
    for (let i = 0; i < 16; i++) {
      const x = r() * 256;
      const y = r() * 256;
      const rad = 30 + r() * 60;
      for (const [dx, dy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]]) {
        const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
        g.addColorStop(0, 'rgba(150,150,170,0.10)');
        g.addColorStop(1, 'rgba(150,150,170,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 256, 256);
      }
    }
  });

  addTex(scene, 'light', 128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,170,90,0.55)');
    g.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
}

/** The abandoned farm: log huts with sagging roofs, palisade stakes, the chest; plus the map fragment. */
function farm(scene: Phaser.Scene): void {
  addTex(scene, 'hut', 196, 196, (ctx, r) => {
    // log walls
    const wall: [number, number][] = [[14, 190], [14, 92], [182, 92], [182, 190]];
    cutPath(ctx, wall, r, 1);
    ink(ctx, C.bark, 2);
    ctx.save();
    cutPath(ctx, wall, r, 0);
    ctx.clip();
    for (let y = 98; y < 190; y += 12) line(ctx, [[10, y + jit(r, 1.5)], [186, y + jit(r, 2)]], 1.4, C.barkDark);
    hatch(ctx, 14, 92, 168, 98, 30, r, C.ink, 6, 0.35);
    ctx.restore();
    // a dark doorway, the door long gone
    cutPath(ctx, [[84, 190], [84, 134], [112, 134], [112, 190]], r, 0.8);
    ink(ctx, C.void, 1.6);
    // a shuttered window
    cutPath(ctx, [[34, 122], [62, 122], [62, 146], [34, 146]], r, 0.6);
    ink(ctx, C.ink, 1.4);
    line(ctx, [[36, 128], [60, 140]], 2, C.bark);
    // sagging thatch roof with a hole
    const roof: [number, number][] = [[2, 102], [40, 40], [98, 8], [150, 34], [194, 100], [150, 108], [98, 96], [44, 110]];
    cutPath(ctx, roof, r, 2);
    ink(ctx, '#4a3f2a', 2);
    ctx.save();
    cutPath(ctx, roof, r, 0);
    ctx.clip();
    for (let i = 0; i < 70; i++) {
      const x = r() * 196;
      const y = 10 + r() * 100;
      line(ctx, [[x, y], [x + jit(r, 4), y + 8 + r() * 6]], 1, i % 3 ? '#6b5a3a' : C.barkDark);
    }
    blob(ctx, 126, 58, 14, 10, r, 0.2);
    ctx.fillStyle = C.void;
    ctx.fill();
    ctx.restore();
    specks(ctx, 196, 196, 20, r, C.mossLight, 0.5, 1.6);
  }, [0.5, 0.97]);

  addTex(scene, 'palisade', 64, 76, (ctx, r) => {
    for (let i = 0; i < 4; i++) {
      const x = 4 + i * 15 + jit(r, 1.5);
      const top = 8 + r() * 10;
      cutPath(ctx, [[x, 74], [x, top + 8], [x + 5, top], [x + 10, top + 8], [x + 10, 74]], r, 0.8);
      ink(ctx, i % 2 ? C.bark : '#4a3828', 1.6);
    }
    for (const y of [32, 58]) line(ctx, [[1, y + jit(r, 2)], [63, y + jit(r, 2)]], 2.4, C.barkDark);
    specks(ctx, 64, 76, 6, r, C.mossLight, 0.4, 1.4);
  }, [0.5, 0.92]);

  const chest = (open: boolean) => (ctx: Ctx, r: Rand) => {
    cutPath(ctx, [[4, 40], [4, 18], [52, 18], [52, 40]], r, 0.6);
    ink(ctx, C.leatherDark, 1.8);
    for (const x of [12, 44]) line(ctx, [[x, 18], [x, 40]], 2.4, C.iron);
    if (open) {
      cutPath(ctx, [[4, 18], [8, 2], [56, 0], [52, 18]], r, 0.6);
      ink(ctx, C.leather, 1.6);
      cutPath(ctx, [[7, 19], [49, 19], [47, 24], [9, 24]], r, 0.3);
      ink(ctx, C.void, 1);
    } else {
      cutPath(ctx, [[2, 20], [6, 8], [50, 8], [54, 20]], r, 0.6);
      ink(ctx, C.leather, 1.8);
      cutPath(ctx, [[24, 16], [32, 16], [32, 26], [24, 26]], r, 0.3);
      ink(ctx, C.ironLight, 1.2);
    }
  };
  addTex(scene, 'chest_closed', 56, 42, chest(false), [0.5, 0.85]);
  addTex(scene, 'chest_open', 58, 42, chest(true), [0.5, 0.85]);

  addTex(scene, 'map_fragment', 30, 26, (ctx, r) => {
    cutPath(ctx, [[2, 6], [12, 2], [28, 4], [26, 22], [14, 24], [3, 20]], r, 1.2);
    ink(ctx, C.paperShade, 1.4);
    line(ctx, [[6, 10], [12, 14], [18, 11], [24, 15]], 1, C.bark);
    line(ctx, [[8, 18], [14, 17]], 1, C.blood);
    line(ctx, [[19, 6], [22, 9]], 1.2, C.blood);
    line(ctx, [[22, 6], [19, 9]], 1.2, C.blood);
  }, [0.5, 0.7]);
}

export function generateEnvironmentTextures(scene: Phaser.Scene): void {
  ground(scene);
  trees(scene);
  props(scene);
  farm(scene);
  overlays(scene);
}
