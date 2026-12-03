// 爬蟲專屬活餌與補劑物理系統：
// - 杜比亞蟑螂 (dubia)：落地後沿紅土快速竄逃
// - 跳躍草蜢 (locust)：間歇性高彈力拋物線跳躍
// - 趨光夜蛾 (moth)：拍動雙翅主動飛向 UVB / UV 燈光錐周圍盤旋！
// - 琥珀蜜露 (amber_jelly)：發光六角蜜滴，吃下觸發「翠玉蛻皮」
// - 輻射甲蟲 (rad_beetle)：高能生物螢光甲蟲，吃下觸發「生物螢光蛻變」

import { BUG_TYPES, TERRARIUM_CONFIG } from '../shared/config.js';
import { glowCircle, glowDot, glowStroke } from './glow-draw.js';

export class BugSystem {
  constructor() {
    this.items = [];
    this.sparkles = [];
  }

  spawn(x, count = 1, bugTypeId = 'dubia', habitat = null) {
    const type = BUG_TYPES[bugTypeId] || BUG_TYPES.dubia;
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
        vx: (Math.random() - 0.5) * 52,
        vy: type.behavior === 'moth' ? 24 + Math.random() * 22 : 42 + Math.random() * 38,
        facing: Math.random() < 0.5 ? 1 : -1,
        hopTimer: 0.5 + Math.random() * 1.4,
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

      if (b.type.behavior === 'moth') {
        // 🦋 趨光夜蛾：會自然往頂部暖燈 / UV 燈光錐周圍盤旋飛舞！
        const targetX = habitat.lamp.x + Math.sin(time * 1.6 + b.phase) * 115;
        const targetY = TERRARIUM_CONFIG.roofY + 86 + Math.cos(time * 2.1 + b.phase * 2) * 58;
        b.vx += ((targetX - b.x) * 1.15 + Math.sin(time * 4.2 + b.phase) * 35) * dt;
        b.vy += ((targetY - b.y) * 1.25 + Math.cos(time * 3.8 + b.phase) * 28) * dt;
        b.vx = Math.max(-68, Math.min(68, b.vx * Math.pow(0.45, dt)));
        b.vy = Math.max(-54, Math.min(54, b.vy * Math.pow(0.45, dt)));
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.x < 24) { b.x = 24; b.vx = Math.abs(b.vx); }
        if (b.x > w - 24) { b.x = w - 24; b.vx = -Math.abs(b.vx); }
        if (b.y < TERRARIUM_CONFIG.roofY + 24) { b.y = TERRARIUM_CONFIG.roofY + 24; b.vy = Math.abs(b.vy); }
        if (b.y > floorY - 26) { b.y = floorY - 26; b.vy = -Math.abs(b.vy); }
        b.onGround = false;
      } else {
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
          // 🦗 跳躍草蜢：大跨度拋物線彈跳
          b.hopTimer -= dt;
          if (b.hopTimer <= 0) {
            b.facing = Math.random() < 0.5 ? 1 : -1;
            b.vx = b.facing * (55 + Math.random() * 60);
            b.vy = -(155 + Math.random() * 85);
            b.onGround = false;
            b.hopTimer = 1.0 + Math.random() * 1.7;
          }
        } else if (b.type.behavior === 'scuttle') {
          // 🪲 杜比亞蟑螂 / ☢️ 輻射甲蟲：快速間歇竄爬
          b.hopTimer -= dt;
          if (b.hopTimer <= 0) {
            if (Math.random() < 0.45) b.facing *= -1;
            b.hopTimer = 0.8 + Math.random() * 1.4;
          }
          const spd = b.type.id === 'rad_beetle' ? 28 : 34;
          b.x += b.facing * spd * dt;
          b.y = habitat.getGroundY(b.x) - 3;
        } else {
          // 🍯 琥珀蜜露：靜靜停在土上發光引誘爬蟲
          b.y = floorY;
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
      const d = b.facing;

      if (b.type.id === 'rad_beetle') {
        const hue = 165 + Math.sin(time * 5 + b.phase) * 35;
        pal = { core: `hsl(${hue}, 100%, 66%)`, glow: `hsl(${hue}, 95%, 32%)` };
      }

      if (b.type.behavior === 'moth') {
        // 🦋 趨光夜蛾：雙翅振翼
        const flap = Math.sin(time * 22 + b.phase) * 5.5;
        glowStroke(ctx, pal, (c) => {
          c.moveTo(b.x, b.y);
          c.quadraticCurveTo(b.x - 7, b.y - 6 + flap, b.x - 9, b.y + 2 + flap * 0.5);
          c.lineTo(b.x, b.y + 2);
          c.moveTo(b.x, b.y);
          c.quadraticCurveTo(b.x + 7, b.y - 6 + flap, b.x + 9, b.y + 2 + flap * 0.5);
          c.lineTo(b.x, b.y + 2);
        }, 1.25, fade * 0.9);
        glowDot(ctx, { core: '#ffffff', glow: pal.core }, b.x, b.y, 1.8, fade);
      } else if (b.type.behavior === 'hop') {
        // 🦗 跳躍草蜢
        glowStroke(ctx, pal, (c) => {
          c.moveTo(b.x - d * 6, b.y);
          c.lineTo(b.x + d * 5, b.y - 1.5);
          c.moveTo(b.x - d * 1, b.y);
          c.lineTo(b.x - d * 4, b.y - 7);
          c.lineTo(b.x - d * 8, b.y + 1);
          c.moveTo(b.x + d * 5, b.y - 1.5);
          c.lineTo(b.x + d * 9, b.y - 5.5);
        }, 1.35, fade);
      } else if (b.type.behavior === 'jelly') {
        // 🍯 琥珀蜜露：六角發光果凍滴
        const r = b.type.radius + Math.sin(time * 5 + b.phase) * 0.5;
        glowStroke(ctx, pal, (c) => {
          for (let k = 0; k < 6; k++) {
            const a = (Math.PI / 3) * k - Math.PI / 6;
            const px = b.x + Math.cos(a) * r;
            const py = b.y - 1.5 + Math.sin(a) * r;
            if (k === 0) c.moveTo(px, py);
            else c.lineTo(px, py);
          }
          c.closePath();
        }, 1.3, fade * 0.95);
        glowDot(ctx, pal, b.x, b.y - 1.5, 2.0, fade);
      } else {
        // 🪲 杜比亞蟑螂 / ☢️ 輻射甲蟲（帶橢圓背甲與雙觸鬚）
        glowStroke(ctx, pal, (c) => {
          c.ellipse(b.x, b.y - 1, 5.5, 2.8, 0, 0, Math.PI * 2);
          c.moveTo(b.x + d * 5, b.y - 1.5);
          c.lineTo(b.x + d * 9.5, b.y - 4.5);
          c.moveTo(b.x + d * 5, b.y - 0.5);
          c.lineTo(b.x + d * 9, b.y - 1.5);
        }, 1.3, fade);
        if (b.type.isGene) {
          const pulse = 6.5 + Math.sin(time * 8 + b.phase) * 1.4;
          glowCircle(ctx, pal, b.x, b.y - 1, pulse, 0.95, fade * 0.65);
        }
      }
    }

    for (const s of this.sparkles) {
      const a = Math.max(0, s.life / s.maxLife);
      glowDot(ctx, s.palette, s.x, s.y, 1.7 * a + 0.6, a);
    }
  }
}
