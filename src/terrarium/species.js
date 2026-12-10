// 7 種原創發光線稿爬蟲定義與動態繪製
// 變色龍彈舌捕食、流光蛇 9 節 S 型蜿蜒吐信、豹紋守宮爬玻璃壁、鬆獅蜥炸鬍鬚、
// 紅眼樹蛙跳躍鼓喉、星龜縮殼、帝王蠍 UV 紫光真實毒液青螢光！

import { GLOW_PALETTE } from '../shared/config.js';
import { ProceduralGait } from '../shared/leg-ik.js';
import { glowCircle, glowDot, glowLine, glowStroke } from './glow-draw.js';

const GECKO_LEG_DEFS = [
  { hipX: 6, hipY: -5, restX: 11, restY: -13, l1: 6.2, l2: 6.2, bendDir: -1, group: 0 },
  { hipX: 6, hipY: 5, restX: 11, restY: 13, l1: 6.2, l2: 6.2, bendDir: 1, group: 1 },
  { hipX: -7, hipY: -4, restX: -11, restY: -12, l1: 6.0, l2: 6.0, bendDir: 1, group: 1 },
  { hipX: -7, hipY: 4, restX: -11, restY: 12, l1: 6.0, l2: 6.0, bendDir: -1, group: 0 },
];

const SCORPION_LEG_DEFS = [
  { hipX: -6, hipY: -2, restX: -9, restY: 4.5, l1: 4.6, l2: 4.8, bendDir: -1, group: 0 },
  { hipX: -1, hipY: -2, restX: -2, restY: 4.5, l1: 4.6, l2: 4.8, bendDir: -1, group: 1 },
  { hipX: 4, hipY: -2, restX: 5, restY: 4.5, l1: 4.6, l2: 4.8, bendDir: 1, group: 0 },
  { hipX: 9, hipY: -2, restX: 11, restY: 4.5, l1: 4.6, l2: 4.8, bendDir: 1, group: 1 },
];

export const REPTILE_SPECIES = [
  {
    id: 'chameleon',
    name: '賽博變色龍',
    tag: '樹棲·彈舌',
    slots: 1,
    palette: GLOW_PALETTE.lime,
    accent: GLOW_PALETTE.cyan,
    speed: 24,
    radius: 24,
    maxFull: 4,
    habit: 'branch',
  },
  {
    id: 'snake',
    name: '流光青蛇',
    tag: '大型·蜿蜒',
    slots: 2,
    palette: GLOW_PALETTE.teal,
    accent: GLOW_PALETTE.crimson,
    speed: 44,
    radius: 34,
    maxFull: 5,
    habit: 'ground_slither',
  },
  {
    id: 'gecko',
    name: '豹紋守宮',
    tag: '爬壁·微笑',
    slots: 1,
    palette: GLOW_PALETTE.amber,
    accent: GLOW_PALETTE.magenta,
    speed: 38,
    radius: 20,
    maxFull: 4,
    habit: 'wall_climb',
  },
  {
    id: 'dragon',
    name: '賽博鬆獅蜥',
    tag: '曬背·炸鬍',
    slots: 1,
    palette: GLOW_PALETTE.orange,
    accent: GLOW_PALETTE.gold,
    speed: 32,
    radius: 26,
    maxFull: 4,
    habit: 'basker',
  },
  {
    id: 'frog',
    name: '螢光紅眼樹蛙',
    tag: '喜濕·彈跳',
    slots: 1,
    palette: GLOW_PALETTE.lime,
    accent: GLOW_PALETTE.crimson,
    speed: 36,
    radius: 17,
    maxFull: 3,
    habit: 'hopper',
  },
  {
    id: 'tortoise',
    name: '星紋陸龜',
    tag: '慢活·縮殼',
    slots: 1,
    palette: GLOW_PALETTE.gold,
    accent: GLOW_PALETTE.amber,
    speed: 17,
    radius: 22,
    maxFull: 4,
    habit: 'ground_slow',
  },
  {
    id: 'scorpion',
    name: '賽博帝王蠍',
    tag: 'UV發螢光',
    slots: 1,
    palette: GLOW_PALETTE.violet,
    accent: GLOW_PALETTE.magenta,
    speed: 30,
    radius: 22,
    maxFull: 3,
    habit: 'nocturnal',
  },
];

function resolvePalette(entity, time, uvLit) {
  const base = entity.spec;

  // 真實生態彩蛋：帝王蠍被 UV 紫光燈照到時，全身發出高亮度毒液青色螢光！
  if (base.id === 'scorpion' && uvLit) {
    return {
      ...base,
      palette: GLOW_PALETTE.uvGlow,
      accent: GLOW_PALETTE.cyan,
    };
  }

  if (entity.mutation === 'biolum') {
    const h1 = (time * 90 + entity.phase * 57) % 360;
    const h2 = (h1 + 115) % 360;
    return {
      ...base,
      palette: { core: `hsl(${h1}, 100%, 68%)`, glow: `hsl(${h1}, 95%, 34%)` },
      accent: { core: `hsl(${h2}, 100%, 72%)`, glow: `hsl(${h2}, 95%, 36%)` },
    };
  }

  // 變色龍天生會隨時間與環境柔和緩慢變色！
  if (base.id === 'chameleon') {
    const hue = (uvLit ? 275 : 118) + Math.sin(time * 0.45 + entity.phase) * 48;
    const h2 = (hue + 55) % 360;
    return {
      ...base,
      palette: { core: `hsl(${hue}, 100%, 66%)`, glow: `hsl(${hue}, 90%, 32%)` },
      accent: { core: `hsl(${h2}, 100%, 70%)`, glow: `hsl(${h2}, 90%, 36%)` },
    };
  }

  if (entity.mutation === 'jade') {
    return { ...base, accent: GLOW_PALETTE.jade };
  }
  return base;
}

export function drawReptile(ctx, entity, time, habitat) {
  const { x, y, facing, phase, mutation } = entity;
  const uvLit = habitat ? habitat.isUvLit(x, y) : false;
  const spec = resolvePalette(entity, time, uvLit);
  const scale = entity.scale ?? 1.0;

  // 蛻變微光尾跡
  if (entity.trail && entity.trail.length > 0) {
    const tPal = mutation === 'biolum' ? spec.palette : GLOW_PALETTE.jade;
    for (const pt of entity.trail) {
      const a = Math.max(0, pt.life / pt.maxLife) * 0.6;
      glowDot(ctx, tPal, pt.x, pt.y, (1.1 + a * 1.4) * scale, a);
    }
  }

  // 變色龍 / 樹蛙彈舌捕食線（世界座標繪製，直擊獵物！）
  if (entity.tongue && entity.tongue.active) {
    const t = entity.tongue;
    const ext = Math.sin(Math.min(1, t.progress) * Math.PI); // 0 -> 1 -> 0 彈出再收回
    const sx = x + facing * (spec.id === 'chameleon' ? 18 : 10) * scale;
    const sy = y - (spec.id === 'chameleon' ? 10 : 4) * scale;
    const ex = sx + (t.tx - sx) * ext;
    const ey = sy + (t.ty - sy) * ext;
    glowLine(ctx, GLOW_PALETTE.magenta, sx, sy, ex, ey, 2.0, 0.95);
    glowDot(ctx, GLOW_PALETTE.crimson, ex, ey, 3.0, 1.0);
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  if (spec.id === 'gecko') {
    // 豹紋守宮在玻璃上自由旋轉朝向爬行！
    ctx.rotate(entity.heading || 0);
  } else {
    if (spec.id === 'chameleon') {
      ctx.rotate(entity.branchAngle || 0);
    }
    ctx.scale(facing, 1);
  }

  switch (spec.id) {
    case 'chameleon': drawChameleon(ctx, spec, entity, time); break;
    case 'snake':     drawSnake(ctx, spec, entity, time); break;
    case 'gecko':     drawGecko(ctx, spec, entity, time); break;
    case 'dragon':    drawBeardedDragon(ctx, spec, entity, time); break;
    case 'frog':      drawTreeFrog(ctx, spec, entity, time); break;
    case 'tortoise':  drawTortoise(ctx, spec, entity, time); break;
    case 'scorpion':  drawScorpion(ctx, spec, entity, time, uvLit); break;
  }

  // 🧬 蛻皮進化疊加視覺特效
  if (mutation === 'jade') {
    // 翠玉生命光點柔和環繞
    const r = spec.radius * 0.9;
    for (let k = 0; k < 3; k++) {
      const a = time * 2.4 + phase + (Math.PI * 2 * k) / 3;
      glowDot(ctx, GLOW_PALETTE.jade, Math.cos(a) * r, Math.sin(a) * r * 0.55 - 4, 1.5, 0.85);
    }
  } else if (mutation === 'biolum') {
    const a1 = time * 4.2 + phase;
    const r = spec.radius * 0.95;
    glowDot(ctx, spec.palette, Math.cos(a1) * r, Math.sin(a1) * r * 0.65, 1.8, 0.92);
    glowDot(ctx, spec.accent, Math.cos(a1 + Math.PI) * r, Math.sin(a1 + Math.PI) * r * 0.65, 1.8, 0.92);
  }

  if (entity.happyTimer > 0) {
    const a = Math.min(1, entity.happyTimer);
    glowDot(ctx, GLOW_PALETTE.white, 0, -spec.radius - 10 - (1.2 - entity.happyTimer) * 12, 2.0, a);
  }

  ctx.restore();
}

// ---------- 7 種爬蟲精細線稿 ----------

function drawChameleon(ctx, s, e, time) {
  const walk = Math.abs(e.vx || 0) > 1 ? Math.sin(time * 7 + e.phase) * 3.5 : 0;
  // 拱背身體 + 頭冠（Casque）
  glowStroke(ctx, s.palette, (c) => {
    c.moveTo(19, -8);     // 吻尖
    c.lineTo(13, -21);    // 高聳頭冠
    c.lineTo(5, -16);
    c.quadraticCurveTo(-5, -24, -17, -11); // 圓拱背脊
    c.quadraticCurveTo(-24, -3, -17, 2);
    c.lineTo(14, -1);
    c.closePath();
  }, 1.75);

  // 招牌捲捲螺旋尾
  glowStroke(ctx, s.palette, (c) => {
    c.moveTo(-17, -4);
    c.bezierCurveTo(-30, -2, -31, 13, -21, 13);
    c.bezierCurveTo(-15, 13, -15, 6, -21, 6);
  }, 1.5);

  // 抓枝雙腳（鉗狀爪）
  glowStroke(ctx, s.accent, (c) => {
    c.moveTo(7, -1); c.lineTo(9 + walk, 9);
    c.moveTo(-8, 0); c.lineTo(-10 - walk, 9);
  }, 1.45);

  // 流光肋條斑紋
  glowLine(ctx, s.accent, 0, -17, -1, -4, 1.1, 0.78);
  glowLine(ctx, s.accent, -7, -16, -8, -4, 1.1, 0.78);

  // 獨立轉動圓錐大眼
  const lookAng = e.eyeAngle ?? (Math.sin(time * 1.9 + e.phase) * 1.4);
  glowCircle(ctx, s.accent, 11, -11, 3.6, 1.25);
  glowDot(ctx, GLOW_PALETTE.white, 11 + Math.cos(lookAng) * 1.4, -11 + Math.sin(lookAng) * 1.4, 1.25);
}

function drawSnake(ctx, s, e, time) {
  // 9 節正弦波流光蛇身
  const segs = 8;
  const moveSpd = Math.abs(e.vx || 0) > 2 ? 7.2 : 2.6;
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const px = 26 - i * 8.2;
    const py = -4 + Math.sin(time * moveSpd + e.phase - i * 0.85) * (3.5 + Math.min(4, i * 0.5));
    pts.push([px, py]);
  }

  // 蛇身外輪廓（吃飽中段微微鼓起）
  const bulge = (e.belly || 0) * 3.2;
  glowStroke(ctx, s.palette, (c) => {
    c.moveTo(pts[0][0] + 6, pts[0][1]);
    for (let i = 0; i <= segs; i++) {
      const midBulge = i === 3 ? bulge : 0;
      const half = Math.max(1.2, 4.6 - i * 0.42 + midBulge);
      c.lineTo(pts[i][0], pts[i][1] - half);
    }
    for (let i = segs; i >= 0; i--) {
      const midBulge = i === 3 ? bulge : 0;
      const half = Math.max(1.2, 4.6 - i * 0.42 + midBulge);
      c.lineTo(pts[i][0], pts[i][1] + half);
    }
    c.closePath();
  }, 1.65);

  // 背部菱形流光花紋
  glowStroke(ctx, s.accent, (c) => {
    for (let i = 1; i < segs - 1; i += 2) {
      const [px, py] = pts[i];
      c.moveTo(px + 3, py);
      c.lineTo(px, py - 2.4);
      c.lineTo(px - 3, py);
      c.lineTo(px, py + 2.4);
      c.closePath();
    }
  }, 1.0, 0.85);

  // 週期性吐出紅色分叉信子！
  const [hx, hy] = pts[0];
  if (Math.sin(time * 2.4 + e.phase) > 0.55) {
    const tLen = 9 + Math.sin(time * 22) * 2;
    glowStroke(ctx, GLOW_PALETTE.crimson, (c) => {
      c.moveTo(hx + 6, hy);
      c.lineTo(hx + 6 + tLen, hy);
      c.lineTo(hx + 6 + tLen + 4, hy - 3);
      c.moveTo(hx + 6 + tLen, hy);
      c.lineTo(hx + 6 + tLen + 4, hy + 3);
    }, 1.15, 0.95);
  }

  glowDot(ctx, GLOW_PALETTE.gold, hx + 2, hy - 2, 1.7);
}

function drawGecko(ctx, s, e, time) {
  // 俯視爬壁豹紋守宮（沿玻璃壁 360° 爬行！）
  const step = Math.hypot(e.vx || 0, e.vy || 0) > 3 ? Math.sin(time * 13 + e.phase) * 4 : 0;
  const wag = Math.sin(time * 4 + e.phase) * (e.spookTimer > 0 ? 7 : 2.5);
  const tailFat = 4.2 + (e.belly || 0) * 3.0;

  // 頭部＋身體
  glowStroke(ctx, s.palette, (c) => {
    c.moveTo(20, 0);
    c.quadraticCurveTo(15, -7, 8, -5);
    c.quadraticCurveTo(-2, -7.5, -10, -4.5);
    c.quadraticCurveTo(-22, -tailFat + wag * 0.4, -31, wag); // 招牌肥尾
    c.quadraticCurveTo(-22, tailFat + wag * 0.4, -10, 4.5);
    c.quadraticCurveTo(-2, 7.5, 8, 5);
    c.quadraticCurveTo(15, 7, 20, 0);
  }, 1.65);

  // 四隻張開的爬壁小爪（世界座標鎖腳＋2D 兩骨解析 IK，告別滑步）
  if (!e._gait) {
    e._gait = new ProceduralGait(GECKO_LEG_DEFS, {
      stepThreshold: 8.5,
      stepHeight: 3.2,
      stepSpeed: 8.5,
      leadFactor: 0.35,
      liftAxis: 'out',
    });
  }
  const sc = e.scale ?? 1.0;
  const ikLegs = e._gait.updateAndSolve(e.x, e.y, e.heading || 0, sc, sc, time);
  glowStroke(ctx, s.palette, (c) => {
    for (const lg of ikLegs) {
      c.moveTo(lg.hx, lg.hy);
      c.lineTo(lg.kx, lg.ky);
      c.lineTo(lg.fx, lg.fy);
    }
  }, 1.35);

  // 流光豹紋圓點
  glowDot(ctx, s.accent, 2, -2, 1.4, 0.9);
  glowDot(ctx, s.accent, -4, 2, 1.5, 0.9);
  glowDot(ctx, s.accent, -16, wag * 0.3, 1.6, 0.9);

  // 呆萌大雙眼
  glowDot(ctx, GLOW_PALETTE.white, 14, -3.5, 1.7);
  glowDot(ctx, GLOW_PALETTE.white, 14, 3.5, 1.7);
}

function drawBeardedDragon(ctx, s, e, time) {
  const walk = Math.abs(e.vx || 0) > 2 ? Math.sin(time * 10 + e.phase) * 3.5 : 0;
  const puff = e.beardPuff || 0;
  const bob = puff > 0.1 ? Math.sin(time * 16) * 3.5 * puff : 0;

  // 寬扁曬背身軀＋長尖尾
  glowStroke(ctx, s.palette, (c) => {
    c.moveTo(24, -7 + bob);
    c.lineTo(12, -13 + bob);
    c.quadraticCurveTo(-2, -12, -16, -6);
    c.lineTo(-38, -2); // 長尾
    c.lineTo(-16, 2);
    c.quadraticCurveTo(-2, 6, 12, 2 + bob * 0.5);
    c.lineTo(24, -2 + bob);
    c.closePath();
  }, 1.75);

  // 下巴流光棘刺鬍鬚（受驚時大面積炸開成洋紅/亮金棘刺！）
  const beardLen = 4 + puff * 10;
  const beardPal = puff > 0.15 ? GLOW_PALETTE.crimson : s.accent;
  glowStroke(ctx, beardPal, (c) => {
    for (let i = 0; i < 5; i++) {
      const bx = 11 + i * 2.6;
      const by = 1 + bob * 0.7;
      c.moveTo(bx, by);
      c.lineTo(bx + 1.5, by + beardLen);
    }
  }, 1.35, 0.95);

  // 背棘鋸齒線
  glowStroke(ctx, s.accent, (c) => {
    for (let x = 8; x >= -14; x -= 5.5) {
      c.moveTo(x, -11);
      c.lineTo(x - 2, -15);
      c.lineTo(x - 4, -10.5);
    }
  }, 1.0, 0.82);

  // 強壯四肢
  glowStroke(ctx, s.palette, (c) => {
    c.moveTo(9, 2);  c.lineTo(13 + walk, 10);
    c.moveTo(-9, 2); c.lineTo(-12 - walk, 10);
  }, 1.45);

  glowDot(ctx, GLOW_PALETTE.white, 17, -7 + bob, 1.9);
}

function drawTreeFrog(ctx, s, e, time) {
  const airborne = !e.onGround;
  const croak = e.croakTimer > 0 ? Math.sin(time * 24) * 2.5 + 3.5 : 0;

  // 圓潤蛙身
  glowStroke(ctx, s.palette, (c) => {
    c.ellipse(0, -6, 12, 8, -0.18, 0, Math.PI * 2);
  }, 1.7);

  // 喉囊鼓起鳴叫！
  if (croak > 0.5) {
    glowCircle(ctx, GLOW_PALETTE.amber, 10, -2, croak + 2, 1.25, 0.95);
  }

  // 後彈跳腿（起跳時伸展，落地時摺疊）
  glowStroke(ctx, s.palette, (c) => {
    if (airborne) {
      c.moveTo(-8, -3); c.lineTo(-20, 6); c.lineTo(-26, 3);
      c.moveTo(7, -2);  c.lineTo(14, 5);
    } else {
      c.moveTo(-7, -3); c.lineTo(-14, -7); c.lineTo(-9, 3); c.lineTo(-15, 3);
      c.moveTo(7, -2);  c.lineTo(10, 3);
    }
  }, 1.45);

  // 招牌流光紅大眼
  glowCircle(ctx, s.accent, 8, -11, 3.2, 1.4);
  glowDot(ctx, GLOW_PALETTE.white, 9, -11, 1.1);
}

function drawTortoise(ctx, s, e, time) {
  const tucked = e.tuckTimer > 0;
  const walk = !tucked && Math.abs(e.vx || 0) > 1 ? Math.sin(time * 7 + e.phase) * 2.5 : 0;

  // 拱頂龜殼
  glowStroke(ctx, s.palette, (c) => {
    c.ellipse(0, -4, 18, 13, 0, Math.PI, 0);
    c.lineTo(-18, -4);
  }, 1.85);

  // 招牌星龜放射星紋！
  glowStroke(ctx, s.accent, (c) => {
    c.moveTo(-9, -11); c.lineTo(0, -15); c.lineTo(9, -11);
    c.moveTo(-4, -14); c.lineTo(-6, -4);
    c.moveTo(4, -14);  c.lineTo(6, -4);
    c.moveTo(-12, -8); c.lineTo(12, -8);
  }, 1.05, 0.85);

  // 未縮殼時伸出呆萌小頭與粗腿
  if (!tucked) {
    glowStroke(ctx, GLOW_PALETTE.lime, (c) => {
      c.moveTo(16, -6);
      c.quadraticCurveTo(25, -10, 26, -5);
      c.quadraticCurveTo(25, -1, 16, -3);
      // 粗短腿
      c.moveTo(10, -4); c.lineTo(11 + walk, 4);
      c.moveTo(-10, -4); c.lineTo(-11 - walk, 4);
    }, 1.5);
    glowDot(ctx, GLOW_PALETTE.white, 22, -6.5, 1.6);
  }
}

function drawScorpion(ctx, s, e, time, uvLit) {
  const walk = Math.abs(e.vx || 0) > 2 ? Math.sin(time * 15 + e.phase) * 2.5 : 0;
  const tailBob = Math.sin(time * 3.8 + e.phase) * 2.5;

  // 節狀身體
  glowStroke(ctx, s.palette, (c) => {
    c.ellipse(0, -4, 13, 5.5, 0, 0, Math.PI * 2);
  }, uvLit ? 2.1 : 1.7);

  // 高高捲起向前拱的毒尾＋毒針
  glowStroke(ctx, s.palette, (c) => {
    c.moveTo(-12, -5);
    c.bezierCurveTo(-24, -10, -22, -26, -6, -24 + tailBob);
    c.lineTo(1, -20 + tailBob); // 尖銳毒針
  }, uvLit ? 2.0 : 1.6);
  glowDot(ctx, uvLit ? GLOW_PALETTE.white : GLOW_PALETTE.crimson, 2, -19.5 + tailBob, 1.8);

  // 威武前雙大螯
  glowStroke(ctx, s.accent, (c) => {
    c.moveTo(11, -5);
    c.lineTo(19, -9);
    c.lineTo(25, -13);
    c.moveTo(19, -9);
    c.lineTo(25, -5);
  }, uvLit ? 2.0 : 1.55);

  // 4 對步足（世界座標鎖腳＋2D 兩骨解析 IK 交替步態）
  if (!e._gait) {
    e._gait = new ProceduralGait(SCORPION_LEG_DEFS, {
      stepThreshold: 7.5,
      stepHeight: 3.0,
      stepSpeed: 9.5,
      leadFactor: 0.3,
      liftAxis: 'up',
    });
  }
  const sc = e.scale ?? 1.0;
  const ikLegs = e._gait.updateAndSolve(e.x, e.y, 0, (e.facing || 1) * sc, sc, time);
  glowStroke(ctx, s.palette, (c) => {
    for (const lg of ikLegs) {
      c.moveTo(lg.hx, lg.hy);
      c.lineTo(lg.kx, lg.ky);
      c.lineTo(lg.fx, lg.fy);
    }
  }, 1.15, 0.9);

  glowDot(ctx, uvLit ? GLOW_PALETTE.white : GLOW_PALETTE.amber, 10, -6, 1.5);
}
