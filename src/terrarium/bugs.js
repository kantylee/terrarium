// 活餌與煉金基因蟲物理系統：
// - 蟋蟀 (cricket / gene_volt)：落地後間歇性拋物線彈跳逃跑！
// - 麵包蟲 (mealworm / gene_prism)：地面緩慢扭動蠕行
// - 螢火蟲 (firefly)：空中發光閃爍盤旋（變色龍與樹蛙彈舌首選目標！）

import { BUG_TYPES, TERRARIUM_CONFIG } from '../shared/config.js';
import { neonCircle, neonDot, neonStroke } from './neon-draw.js';

export class BugSystem {
  constructor() {
    this.items = [];
    this.sparkles = [];
  }

  spawn(x, count = 1, bugTypeId = 'cricket', habitat = null) {
    const type = BUG_TYPES[bugTypeId] || BUG_TYPES.cricket;
    const [minLife, maxLife] = type.lifetime;
    const worldW = habitat ? habitat.w : TERRARIUM_CONFIG.refWidth;

    if (habitat) {
      habitat.addDropBeam(x, type.core);
    }

    for (let i = 0; i < count; i++) {
      if (this.items.length >= TERRARIUM_CONFIG.maxBugs) {
        this.items.shift();
      }
      const bx = Math.max(26, Math.min(worldW - 26, x + (Math.random() - 0.5) * 32));
      const by = TERRARIUM_CONFIG.roofY + 6 + Math.random() * 14;
      this.items.push({
        x: bx,
        y: by,
        vx: (Math.random() - 0.5) * 48,
        vy: type.behavior === 'fly' ? 28 + Math.random() * 25 : 40 + Math.random() * 40,
        facing: Math.random() < 0.5 ? 1 : -1,
        hopTimer: 0.6 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        age: 0,
        maxAge: minLife + Math.random() * (maxLife - minLife),
        type,
        onGround: false,
        eaten: false,
      });
    }
  }

  spawnSparkle(x, y, palette, count = 7) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 28 + Math.random() * (count > 8 ? 72 : 42);
      this.sparkles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
        palette,
      });
    }
  }

  update(dt, time, habitat) {
    const w = habitat.w;
    const g = 340;

    for (let i = this.items.length - 1; i >= 0; i--) {
      const b = this.items[i];
      b.age += dt;
      if (b.eaten || b.age >= b.maxAge) {
        this.items.splice(i, 1);
        continue;
      }

      const floorY = habitat.getGroundY(b.x) - 3;

      if (b.type.behavior === 'fly') {
        // 螢火蟲：空中優雅盤旋閃爍
        const hoverY = TERRARIUM_CONFIG.roofY + 75 + Math.sin(b.phase * 3) * 55;
        b.vx += Math.sin(time * 2.6 + b.phase) * 55 * dt;
        b.vy += ((hoverY - b.y) * 1.2 + Math.cos(time * 3.4 + b.phase) * 32) * dt;
        b.vx = Math.max(-56, Math.min(56, b.vx * Math.pow(0.55, dt)));
        b.vy = Math.max(-48, Math.min(48, b.vy * Math.pow(0.55, dt)));
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.x < 24) { b.x = 24; b.vx = Math.abs(b.vx); }
        if (b.x > w - 24) { b.x = w - 24; b.vx = -Math.abs(b.vx); }
        if (b.y < TERRARIUM_CONFIG.roofY + 24) { b.y = TERRARIUM_CONFIG.roofY + 24; b.vy = Math.abs(b.vy); }
        if (b.y > floorY - 26) { b.y = floorY - 26; b.vy = -Math.abs(b.vy); }
        b.onGround = false;
      } else {
        // 蟋蟀 & 麵包蟲：受重力落地
        if (!b.onGround) {
          b.vy += g * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          if (b.y >= floorY) {
            b.y = floorY;
            b.vy = 0;
            b.vx *= 0.25;
            b.onGround = true;
          }
        } else if (b.type.behavior === 'hop') {
          // 蟋蟀間歇性拋物線彈跳！
          b.hopTimer -= dt;
          if (b.hopTimer <= 0) {
            b.facing = Math.random() < 0.5 ? 1 : -1;
            b.vx = b.facing * (45 + Math.random() * 55);
            b.vy = -(135 + Math.random() * 85);
            b.onGround = false;
            b.hopTimer = 1.1 + Math.random() * 1.8;
          }
        } else {
          // 麵包蟲緩慢扭動爬行
          b.x += b.facing * 12 * dt;
          b.y = habitat.getGroundY(b.x) - 3;
          if (Math.random() < dt * 0.4) b.facing *= -1;
        }

        if (b.x < 20) { b.x = 20; b.vx = Math.abs(b.vx); b.facing = 1; }
        if (b.x > w - 20) { b.x = w - 20; b.vx = -Math.abs(b.vx); b.facing = -1; }
      }
    }

    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const s = this.sparkles[i];
      s.life -= dt;
      if (s.life <= 0) { this.sparkles.splice(i, 1); continue; }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.pow(0.08, dt);
      s.vy *= Math.pow(0.08, dt);
    }
  }

  draw(ctx, time) {
    for (const b of this.items) {
      const fade = Math.min(1, (b.maxAge - b.age) / 2.0);
      let pal = { core: b.type.core, glow: b.type.glow };
      if (b.type.id === 'gene_prism') {
        const hue = (time * 165 + b.phase * 60) % 360;
        pal = { core: `hsl(${hue}, 100%, 70%)`, glow: `hsl(${hue}, 95%, 36%)` };
      }

      if (b.type.behavior === 'fly') {
        const blink = 0.55 + Math.sin(time * 9 + b.phase) * 0.45;
        neonCircle(ctx, pal, b.x, b.y, 5.2, 0.9, fade * blink * 0.65);
        neonDot(ctx, pal, b.x, b.y, 2.7, fade * blink);
        // 拍動小翅膀
        const wing = Math.sin(time * 28 + b.phase) * 3.2;
        neonStroke(ctx, { core: '#ffffff', glow: pal.core }, (c) => {
          c.moveTo(b.x, b.y); c.lineTo(b.x - 5, b.y - 3 + wing);
          c.moveTo(b.x, b.y); c.lineTo(b.x + 5, b.y - 3 - wing);
        }, 0.9, fade * 0.75);
      } else if (b.type.behavior === 'hop') {
        // 蟋蟀剪影（含後彈跳腿與觸角）
        const d = b.facing;
        neonStroke(ctx, pal, (c) => {
          c.moveTo(b.x - d * 5, b.y);
          c.lineTo(b.x + d * 4, b.y - 1);
          // 摺疊後跳腿
          c.moveTo(b.x - d * 1, b.y);
          c.lineTo(b.x - d * 4, b.y - 6);
          c.lineTo(b.x - d * 7, b.y + 1);
          // 長觸鬚
          c.moveTo(b.x + d * 4, b.y - 1);
          c.lineTo(b.x + d * 9, b.y - 5);
        }, 1.3, fade);
        if (b.type.isGene) {
          neonCircle(ctx, pal, b.x, b.y - 1, 6.2, 0.9, fade * 0.6);
        }
      } else {
        // 麵包蟲 / 幻彩基因凍
        const wig = Math.sin(time * 11 + b.phase) * 1.8;
        if (b.type.id === 'gene_prism') {
          neonCircle(ctx, pal, b.x, b.y - 1, 5.2, 1.15, fade * 0.85);
          neonDot(ctx, pal, b.x, b.y - 1, 2.6, fade);
        } else {
          neonStroke(ctx, pal, (c) => {
            c.moveTo(b.x - 6, b.y);
            c.quadraticCurveTo(b.x, b.y - 3 + wig, b.x + 6, b.y);
          }, 1.8, fade);
        }
      }
    }

    for (const s of this.sparkles) {
      const a = Math.max(0, s.life / s.maxLife);
      neonDot(ctx, s.palette, s.x, s.y, 1.7 * a + 0.6, a);
    }
  }
}
