// 爬蟲箱立體棲地場景：
// - 雙主題：🌴 賽博雨林 (rainforest) 與 🏜️ 霓虹荒漠 (desert)
// - 可攀爬樹枝曲線（變色龍沿著樹枝漫步！）、曬背石、石窟山洞、水盆、發光蕨類／仙人掌
// - 可移動 ☀️ UVB 暖燈 / 🔮 UV 紫光燈光錐（照到帝王蠍會觸發真實世界 UV 螢光！）
// - 💦 噴霧細雨、玻璃水珠、溫濕度模擬、🧬 霓虹蛻皮殘殼

import { NEON_PALETTE, TERRARIUM_CONFIG } from '../shared/config.js';
import { neonCircle, neonDot, neonLine, neonStroke } from './neon-draw.js';

export class Habitat {
  constructor() {
    this.w = TERRARIUM_CONFIG.refWidth;
    this.h = TERRARIUM_CONFIG.refHeight;
    this.theme = 'rainforest'; // 'rainforest' | 'desert'

    // 環境溫濕度
    this.tempC = 28.5;
    this.humidity = 62;

    // 頂部燈具狀態：'warm' (曬背暖燈) | 'uv' (UV 紫光螢光燈)
    this.lamp = {
      mode: 'warm',
      x: this.w * 0.36,
      targetX: this.w * 0.36,
      width: 155,
      on: true,
    };

    // 動態特效陣列
    this.mistDrops = [];
    this.glassDrops = [];
    this.shockwaves = [];
    this.dropBeams = [];
    this.shedShells = [];
    this.ambientSpores = [];

    this.branches = [];
    this.ferns = [];
    this.cacti = [];
    this.rock = { x: 0, y: 0, rx: 56, ry: 24 };
    this.cave = { x: 0, y: 0, rx: 46, ry: 34 };
    this.pond = { x: 0, y: 0, rx: 44 };

    this._rebuildTerrain();
    for (let i = 0; i < 14; i++) {
      this.ambientSpores.push(this._makeSpore());
    }
  }

  setTheme(theme) {
    this.theme = theme === 'desert' ? 'desert' : 'rainforest';
    if (this.theme === 'desert') {
      this.humidity = Math.min(this.humidity, 42);
      this.tempC = Math.max(this.tempC, 31.0);
    } else {
      this.humidity = Math.max(this.humidity, 64);
      this.tempC = Math.min(this.tempC, 28.5);
    }
    this._rebuildTerrain();
  }

  setLamp(mode = null, xNorm = null) {
    if (mode === 'warm' || mode === 'uv') {
      this.lamp.mode = mode;
    }
    if (xNorm != null) {
      this.lamp.targetX = Math.max(68, Math.min(this.w - 68, xNorm * this.w));
    }
  }

  toggleLampMode() {
    this.lamp.mode = this.lamp.mode === 'warm' ? 'uv' : 'warm';
    return this.lamp.mode;
  }

  /**
   * 判斷某座標是否在目前燈光光錐照射範圍內（供曬背吸引與帝王蠍 UV 螢光判斷）
   */
  isUnderLamp(x, y) {
    if (!this.lamp.on) return false;
    const progress = Math.max(0, Math.min(1, (y - TERRARIUM_CONFIG.roofY) / (this.h - 80)));
    const halfCone = 36 + progress * (this.lamp.width * 0.88);
    return Math.abs(x - this.lamp.x) <= halfCone;
  }

  isUvLit(x, y) {
    return this.lamp.mode === 'uv' && this.isUnderLamp(x, y);
  }

  getGroundY(x) {
    const base = this.h - 46;
    return base + Math.sin(x * 0.009 + 0.6) * 11 + Math.cos(x * 0.022) * 5;
  }

  /**
   * 取得可攀爬樹枝上任意比例 t (0~1) 的座標與切線角度（二次貝茲曲線）
   */
  getBranchPoint(branchIndex, t) {
    const b = this.branches[branchIndex] || this.branches[0];
    if (!b) return { x: this.w * 0.5, y: this.h * 0.45, angle: 0 };
    const u = 1 - t;
    const x = u * u * b.x0 + 2 * u * t * b.cx + t * t * b.x1;
    const y = u * u * b.y0 + 2 * u * t * b.cy + t * t * b.y1;
    const dx = 2 * u * (b.cx - b.x0) + 2 * t * (b.x1 - b.cx);
    const dy = 2 * u * (b.cy - b.y0) + 2 * t * (b.y1 - b.cy);
    return { x, y, angle: Math.atan2(dy, dx) };
  }

  _rebuildTerrain() {
    const w = this.w;
    const h = this.h;
    const gL = this.getGroundY(w * 0.14);
    const gR = this.getGroundY(w * 0.86);

    // 兩條主要可攀爬枯木／藤蔓曲線
    this.branches = [
      {
        x0: w * 0.05, y0: gL - 22,
        cx: w * 0.28, cy: h * 0.42,
        x1: w * 0.56, y1: h * 0.34,
      },
      {
        x0: w * 0.94, y0: gR - 26,
        cx: w * 0.72, cy: h * 0.48,
        x1: w * 0.44, y1: h * 0.54,
      },
    ];

    // 曬背岩、石洞、水盆位置
    this.rock = { x: w * 0.28, y: this.getGroundY(w * 0.28), rx: 56, ry: 22 };
    this.cave = { x: w * 0.78, y: this.getGroundY(w * 0.78), rx: 48, ry: 34 };
    this.pond = { x: w * 0.54, y: this.getGroundY(w * 0.54), rx: 46 };

    // 植物群
    this.ferns = [
      { x: w * 0.10, fronds: 5, scale: 1.05, pal: NEON_PALETTE.lime },
      { x: w * 0.43, fronds: 4, scale: 0.82, pal: NEON_PALETTE.teal },
      { x: w * 0.89, fronds: 5, scale: 1.0,  pal: NEON_PALETTE.lime },
    ];
    if (w >= 780) {
      this.ferns.push({ x: w * 0.65, fronds: 4, scale: 0.9, pal: NEON_PALETTE.teal });
    }

    this.cacti = [
      { x: w * 0.12, h: 108, arms: true },
      { x: w * 0.44, h: 74,  arms: false },
      { x: w * 0.88, h: 118, arms: true },
    ];
    if (w >= 780) {
      this.cacti.push({ x: w * 0.66, h: 86, arms: true });
    }
  }

  resize(worldW, worldH) {
    const prevW = this.w || TERRARIUM_CONFIG.refWidth;
    this.w = Math.max(360, worldW);
    this.h = Math.max(320, worldH);
    const ratio = this.w / prevW;
    this.lamp.x = Math.max(68, Math.min(this.w - 68, this.lamp.x * ratio));
    this.lamp.targetX = Math.max(68, Math.min(this.w - 68, this.lamp.targetX * ratio));
    this._rebuildTerrain();
  }

  _makeSpore() {
    return {
      x: 30 + Math.random() * (this.w - 60),
      y: 60 + Math.random() * (this.h - 120),
      vx: (Math.random() - 0.5) * 10,
      vy: (Math.random() - 0.5) * 8,
      phase: Math.random() * Math.PI * 2,
      r: 1.0 + Math.random() * 1.4,
    };
  }

  addDropBeam(x, color = NEON_PALETTE.amber.core) {
    this.dropBeams.push({ x, color, life: 0.65, maxLife: 0.65 });
  }

  addShockwave(x, y, strength = 1.0, palette = NEON_PALETTE.white) {
    this.shockwaves.push({
      x, y,
      radius: 6,
      maxRadius: 140 * strength,
      alpha: 0.95,
      palette,
    });
  }

  addShedShell(x, y, facing, radius, palette) {
    this.shedShells.push({
      x, y, facing, radius, palette,
      life: 4.5,
      maxLife: 4.5,
    });
  }

  sprayMist(xNorm = 0.5, strength = 1.0) {
    const cx = Math.max(60, Math.min(this.w - 60, xNorm * this.w));
    const count = Math.round(28 * strength);
    for (let i = 0; i < count; i++) {
      this.mistDrops.push({
        x: cx + (Math.random() - 0.5) * 210,
        y: TERRARIUM_CONFIG.roofY + Math.random() * 18,
        vx: (Math.random() - 0.5) * 32,
        vy: 135 + Math.random() * 110,
        life: 1.4 + Math.random() * 0.7,
      });
    }
    // 玻璃凝結發光水珠
    for (let i = 0; i < 8; i++) {
      if (this.glassDrops.length > 32) this.glassDrops.shift();
      this.glassDrops.push({
        x: Math.max(24, Math.min(this.w - 24, cx + (Math.random() - 0.5) * 260)),
        y: 65 + Math.random() * (this.h * 0.55),
        r: 1.6 + Math.random() * 2.1,
        vy: 5 + Math.random() * 9,
        life: 6.5 + Math.random() * 4.5,
        maxLife: 11,
      });
    }
    this.humidity = Math.min(96, this.humidity + 11 * strength);
    this.tempC = Math.max(23.5, this.tempC - 0.45 * strength);
  }

  update(dt, time) {
    // 燈具平滑移動
    this.lamp.x += (this.lamp.targetX - this.lamp.x) * Math.min(1, dt * 7);

    // 溫濕度自然平衡
    const targetTemp = this.lamp.mode === 'warm'
      ? (this.theme === 'desert' ? 33.0 : 29.2)
      : (this.theme === 'desert' ? 27.5 : 25.4);
    const targetHum = this.theme === 'desert' ? 32 : 60;
    this.tempC += (targetTemp - this.tempC) * dt * 0.08;
    this.humidity += (targetHum - this.humidity) * dt * 0.035;

    for (const sp of this.ambientSpores) {
      sp.x += (sp.vx + Math.sin(time * 1.1 + sp.phase) * 6) * dt;
      sp.y += (sp.vy + Math.cos(time * 0.9 + sp.phase) * 5) * dt;
      if (sp.x < 20) sp.x = this.w - 20;
      if (sp.x > this.w - 20) sp.x = 20;
      if (sp.y < 52) sp.y = this.h - 70;
      if (sp.y > this.h - 60) sp.y = 58;
    }

    for (let i = this.mistDrops.length - 1; i >= 0; i--) {
      const m = this.mistDrops[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.life -= dt;
      if (m.life <= 0 || m.y >= this.getGroundY(m.x)) {
        this.mistDrops.splice(i, 1);
      }
    }

    for (let i = this.glassDrops.length - 1; i >= 0; i--) {
      const d = this.glassDrops[i];
      d.y += d.vy * dt;
      d.life -= dt;
      if (d.life <= 0 || d.y > this.h - 40) this.glassDrops.splice(i, 1);
    }

    for (let i = this.dropBeams.length - 1; i >= 0; i--) {
      this.dropBeams[i].life -= dt;
      if (this.dropBeams[i].life <= 0) this.dropBeams.splice(i, 1);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.radius += 240 * dt;
      s.alpha = Math.max(0, 1 - s.radius / s.maxRadius);
      if (s.radius >= s.maxRadius) this.shockwaves.splice(i, 1);
    }

    for (let i = this.shedShells.length - 1; i >= 0; i--) {
      this.shedShells[i].life -= dt;
      if (this.shedShells[i].life <= 0) this.shedShells.splice(i, 1);
    }
  }

  _drawNeonSign(ctx, cx, topY, chars, borderPal, textPal, alpha) {
    const boxW = 30;
    const boxH = chars.length * 26 + 14;
    const x = cx - boxW / 2;
    neonStroke(ctx, borderPal, (c) => { c.roundRect(x, topY, boxW, boxH, 5); }, 1.1, alpha * 0.8);
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha * 1.15);
    ctx.font = '700 16px "PingFang TC", "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textPal.core;
    ctx.shadowColor = textPal.core;
    ctx.shadowBlur = 11;
    chars.forEach((ch, idx) => ctx.fillText(ch, cx, topY + 20 + idx * 26));
    ctx.restore();
  }

  drawBack(ctx, time, holoMode = false) {
    const w = this.w;
    const h = this.h;
    const isUv = this.lamp.mode === 'uv';

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    // 1. 頂部 UVB 暖燈 / UV 紫光燈光錐（稜鏡模式保持純黑底僅留燈條）
    if (!holoMode && this.lamp.on) {
      const lx = this.lamp.x;
      const topY = TERRARIUM_CONFIG.roofY;
      const botY = h - 38;
      const spread = this.lamp.width;
      const grad = ctx.createLinearGradient(lx, topY, lx, botY);
      if (isUv) {
        grad.addColorStop(0, 'rgba(157, 92, 255, 0.28)');
        grad.addColorStop(0.55, 'rgba(92, 32, 180, 0.13)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        grad.addColorStop(0, 'rgba(255, 180, 72, 0.24)');
        grad.addColorStop(0.55, 'rgba(255, 128, 36, 0.08)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      }
      ctx.save();
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(lx - 36, topY);
      ctx.lineTo(lx + 36, topY);
      ctx.lineTo(lx + spread, botY);
      ctx.lineTo(lx - spread, botY);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 頂部爬蟲箱通風網框與發光燈具
    neonLine(ctx, NEON_PALETTE.cyan, 12, TERRARIUM_CONFIG.roofY, w - 12, TERRARIUM_CONFIG.roofY, 1.1, 0.45);
    const lampPal = isUv ? NEON_PALETTE.uv : NEON_PALETTE.amber;
    neonStroke(ctx, lampPal, (c) => {
      c.roundRect(this.lamp.x - 42, TERRARIUM_CONFIG.roofY - 12, 84, 14, 5);
    }, 1.7, 0.95);
    neonLine(ctx, lampPal, this.lamp.x - 32, TERRARIUM_CONFIG.roofY + 2, this.lamp.x + 32, TERRARIUM_CONFIG.roofY + 2, 2.2, 0.95);

    // 2. 港風賽博微縮招牌（延續系列原創世界觀！）
    const flick = Math.sin(time * 21) * Math.sin(time * 3.1) > 0.93 ? 0.28 : 1.0;
    const signAlpha = (holoMode ? 0.3 : 0.38) * flick;
    if (this.theme === 'rainforest') {
      this._drawNeonSign(ctx, w * 0.07, 95, ['養', '爬'], NEON_PALETTE.lime, NEON_PALETTE.cyan, signAlpha);
      if (w >= 540) {
        this._drawNeonSign(ctx, w * 0.93, 95, ['蛻', '變'], NEON_PALETTE.magenta, NEON_PALETTE.amber, signAlpha);
      }
    } else {
      this._drawNeonSign(ctx, w * 0.07, 95, ['沙', '漠'], NEON_PALETTE.orange, NEON_PALETTE.amber, signAlpha);
      if (w >= 540) {
        this._drawNeonSign(ctx, w * 0.93, 95, ['紫', '光'], NEON_PALETTE.uv, NEON_PALETTE.uvGlow, signAlpha);
      }
    }

    // 3. 背景植物（雨林龜背竹／蕨類 或 荒漠霓虹仙人掌）
    if (this.theme === 'rainforest') {
      const plantPal = isUv ? NEON_PALETTE.uvGlow : NEON_PALETTE.lime;
      for (const f of this.ferns) {
        const gy = this.getGroundY(f.x) + 2;
        for (let i = 0; i < f.fronds; i++) {
          const angle = -Math.PI * 0.82 + (i / (f.fronds - 1)) * Math.PI * 0.64;
          const len = (58 + (i % 2) * 26) * f.scale;
          const sway = Math.sin(time * 1.4 + f.x * 0.04 + i) * 7;
          const tx = f.x + Math.cos(angle) * len + sway;
          const ty = gy + Math.sin(angle) * len;
          const pal = isUv ? plantPal : f.pal;
          neonStroke(ctx, pal, (c) => {
            c.moveTo(f.x, gy);
            c.quadraticCurveTo(f.x + Math.cos(angle) * len * 0.5, gy + Math.sin(angle) * len * 0.6 - 8, tx, ty);
          }, 1.35, 0.72);
          // 葉瓣小線
          neonStroke(ctx, pal, (c) => {
            const mx = (f.x + tx) * 0.5;
            const my = (gy + ty) * 0.5;
            c.moveTo(mx, my); c.lineTo(mx - 8, my - 7);
            c.moveTo(mx, my); c.lineTo(mx + 8, my - 7);
          }, 0.95, 0.52);
        }
      }
    } else {
      const cactusPal = isUv ? NEON_PALETTE.uvGlow : NEON_PALETTE.lime;
      for (const ca of this.cacti) {
        const gy = this.getGroundY(ca.x) + 2;
        neonStroke(ctx, cactusPal, (c) => {
          c.roundRect(ca.x - 9, gy - ca.h, 18, ca.h, 9);
          if (ca.arms) {
            c.moveTo(ca.x - 9, gy - ca.h * 0.52);
            c.quadraticCurveTo(ca.x - 28, gy - ca.h * 0.52, ca.x - 28, gy - ca.h * 0.78);
            c.moveTo(ca.x + 9, gy - ca.h * 0.38);
            c.quadraticCurveTo(ca.x + 28, gy - ca.h * 0.38, ca.x + 28, gy - ca.h * 0.66);
          }
        }, 1.5, 0.78);
      }
    }

    // 4. 兩條發光可攀爬枯木樹枝（變色龍專用通道！）
    const branchPal = this.theme === 'rainforest' ? NEON_PALETTE.amber : NEON_PALETTE.orange;
    for (const b of this.branches) {
      neonStroke(ctx, branchPal, (c) => {
        c.moveTo(b.x0, b.y0);
        c.quadraticCurveTo(b.cx, b.cy, b.x1, b.y1);
      }, 2.4, 0.82);
      // 樹枝細分岔
      const mid = { x: (b.x0 + 2 * b.cx + b.x1) * 0.25, y: (b.y0 + 2 * b.cy + b.y1) * 0.25 };
      neonStroke(ctx, branchPal, (c) => {
        c.moveTo(mid.x, mid.y);
        c.quadraticCurveTo(mid.x + 18, mid.y - 16, mid.x + 34, mid.y - 26);
      }, 1.25, 0.62);
    }

    // 5. 曬背岩石（左側）與石窟山洞（右側）
    const rockPal = this.theme === 'desert' ? NEON_PALETTE.orange : NEON_PALETTE.teal;
    neonStroke(ctx, rockPal, (c) => {
      c.ellipse(this.rock.x, this.rock.y + 4, this.rock.rx, this.rock.ry, 0, Math.PI, 0);
      c.lineTo(this.rock.x - this.rock.rx, this.rock.y + 4);
    }, 1.5, 0.75);

    neonStroke(ctx, NEON_PALETTE.violet, (c) => {
      c.ellipse(this.cave.x, this.cave.y + 4, this.cave.rx, this.cave.ry, 0, Math.PI, 0);
      c.ellipse(this.cave.x - 4, this.cave.y + 4, this.cave.rx * 0.48, this.cave.ry * 0.56, 0, Math.PI, 0);
    }, 1.45, 0.75);

    // 淺水盆（雨林模式顯示水波）
    if (this.theme === 'rainforest') {
      neonStroke(ctx, NEON_PALETTE.cyan, (c) => {
        c.ellipse(this.pond.x, this.pond.y + 2, this.pond.rx, 8, 0, 0, Math.PI * 2);
      }, 1.4, 0.8);
    }

    // 6. 地面線條（紅土／苔蘚）
    const groundPal = this.theme === 'desert' ? NEON_PALETTE.orange : NEON_PALETTE.amber;
    neonStroke(ctx, groundPal, (c) => {
      c.moveTo(0, this.getGroundY(0));
      for (let x = 8; x <= w; x += 8) c.lineTo(x, this.getGroundY(x));
    }, 1.65, 0.86);

    // 7. 蛻皮殘殼殘影（半透明慢慢消散）
    for (const sh of this.shedShells) {
      const a = Math.max(0, sh.life / sh.maxLife) * 0.65;
      neonStroke(ctx, sh.palette || NEON_PALETTE.white, (c) => {
        c.ellipse(sh.x, sh.y, sh.radius * 0.85, sh.radius * 0.42, 0, 0, Math.PI * 2);
      }, 1.1, a);
    }

    // 飄浮微光孢子 / UV 螢光微塵
    const sporePal = isUv ? NEON_PALETTE.uvGlow : (this.theme === 'rainforest' ? NEON_PALETTE.lime : NEON_PALETTE.amber);
    for (const sp of this.ambientSpores) {
      const glow = 0.35 + Math.sin(time * 2.5 + sp.phase) * 0.25;
      neonDot(ctx, sporePal, sp.x, sp.y, sp.r, glow);
    }
  }

  drawFront(ctx) {
    // 隔空投餵活餌光門
    for (const bm of this.dropBeams) {
      const a = Math.max(0, bm.life / bm.maxLife);
      const pal = { core: bm.color, glow: NEON_PALETTE.cyan.glow };
      ctx.save();
      const grad = ctx.createLinearGradient(bm.x, TERRARIUM_CONFIG.roofY, bm.x, TERRARIUM_CONFIG.roofY + 95);
      grad.addColorStop(0, bm.color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = a * 0.26;
      ctx.fillStyle = grad;
      ctx.fillRect(bm.x - 16, TERRARIUM_CONFIG.roofY, 32, 95);
      ctx.restore();
      neonStroke(ctx, pal, (c) => {
        c.ellipse(bm.x, TERRARIUM_CONFIG.roofY + 3, 20 * (1.2 - a * 0.3), 4.5, 0, 0, Math.PI * 2);
      }, 1.25, a * 0.85);
    }

    // 噴霧細雨
    for (const m of this.mistDrops) {
      neonLine(ctx, NEON_PALETTE.cyan, m.x, m.y, m.x - m.vx * 0.03, m.y - 8, 1.0, 0.72);
    }

    // 玻璃水珠
    for (const d of this.glassDrops) {
      const a = Math.min(0.7, (d.life / d.maxLife) * 0.9);
      neonCircle(ctx, NEON_PALETTE.cyan, d.x, d.y, d.r, 0.95, a);
    }

    // 敲玻璃 / 進化光環
    for (const s of this.shockwaves) {
      const pal = s.palette || NEON_PALETTE.white;
      neonCircle(ctx, pal, s.x, s.y, s.radius, 1.5, s.alpha * 0.85);
      if (s.radius > 16) {
        neonCircle(ctx, NEON_PALETTE.cyan, s.x, s.y, s.radius * 0.68, 1.0, s.alpha * 0.45);
      }
    }
  }
}
