// 3D 活餌蟲罐 2D 物理模擬：
// 特色：活餌在玻璃瓶裡會自己隨機微跳／蠢動（像真的杜比亞蟑螂、草蜢與趨光夜蛾！），傾斜翻蓋限流倒出、立起補滿

import { JAR_CONFIG } from '../shared/config.js';

export function jarRadiusAt(y) {
  if (y < -1.12) return 0.72;
  if (y < 0.55) return 0.80;
  if (y < 0.88) {
    const t = (y - 0.55) / (0.88 - 0.55);
    return 0.80 - t * 0.34;
  }
  return 0.46;
}

export class BugJarPhysics {
  constructor() {
    this.particles = [];
    this.falling = [];
    this.lidAngle = 0;
    this.pourAccumulator = 0;
    this.refillAccumulator = 0;
    this.fillCapacity = JAR_CONFIG.particleCount;
    this.liveliness = 1.0; // 活餌躁動程度
    this.resetFull();
  }

  setLiveliness(val) {
    this.liveliness = val;
  }

  resetFull() {
    this.particles = [];
    this.falling = [];
    const cols = 9;
    for (let i = 0; i < this.fillCapacity; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      this.particles.push({
        x: ((col / (cols - 1)) - 0.5) * 1.2 + (Math.random() - 0.5) * 0.1,
        y: Math.min(0.28, -1.02 + row * 0.11),
        z: (Math.random() - 0.5) * 0.65,
        vx: 0,
        vy: 0,
        r: 0.062 + Math.random() * 0.015,
        hopTimer: Math.random() * 1.6,
      });
    }
  }

  get fillRatio() {
    return this.particles.length / this.fillCapacity;
  }

  step(dt, tiltDeg) {
    const absTilt = Math.abs(tiltDeg);
    const tiltRad = (tiltDeg * Math.PI) / 180;

    const targetLid = absTilt > JAR_CONFIG.pourStartDeg
      ? Math.min(1.48, ((absTilt - JAR_CONFIG.pourStartDeg) / 55) * 1.48)
      : 0;
    this.lidAngle += (targetLid - this.lidAngle) * Math.min(1, dt * 10);

    const g = 6.8;
    const gx = Math.sin(tiltRad) * g;
    const gy = -Math.cos(tiltRad) * g;

    const list = this.particles;
    const n = list.length;

    for (let i = 0; i < n; i++) {
      const p = list[i];

      // 活餌在瓶中偶爾自己彈跳／飛舞蠢動！
      p.hopTimer -= dt;
      if (p.hopTimer <= 0) {
        p.hopTimer = 0.5 + Math.random() * 1.8;
        p.vx += (Math.random() - 0.5) * 1.8 * this.liveliness;
        p.vy += (0.8 + Math.random() * 1.8) * this.liveliness;
      }

      p.vx = (p.vx + gx * dt) * Math.pow(0.32, dt);
      p.vy = (p.vy + gy * dt) * Math.pow(0.32, dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.y < -1.10 + p.r) {
        p.y = -1.10 + p.r;
        if (p.vy < 0) p.vy *= -0.25;
      }

      const topLimit = this.lidAngle > 0.25 ? 1.15 : 1.02;
      if (p.y > topLimit - p.r) {
        p.y = topLimit - p.r;
        if (p.vy > 0) p.vy *= -0.2;
      }

      const maxR = Math.max(0.14, jarRadiusAt(p.y) - p.r * 1.25);
      const r2 = p.x * p.x + p.z * p.z;
      if (r2 > maxR * maxR) {
        const d = Math.sqrt(r2) || 1;
        const scale = maxR / d;
        p.x *= scale;
        p.z *= scale;
        p.vx *= -0.25;
      }
    }

    const minDist = 0.125;
    const minDist2 = minDist * minDist;
    for (let i = 0; i < n; i++) {
      const a = list[i];
      for (let j = i + 1; j < n; j++) {
        const b = list[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.00001 && d2 < minDist2) {
          const d = Math.sqrt(d2);
          const push = (minDist - d) * 0.36;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push; a.y -= ny * push;
          b.x += nx * push; b.y += ny * push;
        }
      }
    }

    let pouredCount = 0;
    if (absTilt >= JAR_CONFIG.pourStartDeg && list.length > 0) {
      const intensity = Math.min(1, (absTilt - JAR_CONFIG.pourStartDeg) / (JAR_CONFIG.pourFullDeg - JAR_CONFIG.pourStartDeg));
      const rate = 2.2 + intensity * (JAR_CONFIG.maxPourPerSec - 2.2);
      this.pourAccumulator += rate * dt;

      while (this.pourAccumulator >= 1 && list.length > 0) {
        this.pourAccumulator -= 1;
        let topIdx = 0;
        for (let i = 1; i < list.length; i++) {
          if (list[i].y > list[topIdx].y) topIdx = i;
        }
        const [out] = list.splice(topIdx, 1);
        pouredCount++;

        this.falling.push({
          x: Math.sign(tiltDeg || 1) * 0.14 + (Math.random() - 0.5) * 0.24,
          y: 1.18,
          z: out.z * 0.4,
          vx: Math.sign(tiltDeg || 1) * (0.4 + Math.random() * 0.65),
          vy: 0.65 + Math.random() * 0.65,
          age: 0,
          maxAge: 1.15,
          r: out.r,
        });
      }
    } else {
      this.pourAccumulator = 0;
    }

    if (absTilt <= JAR_CONFIG.refillDeg && list.length < this.fillCapacity) {
      this.refillAccumulator += JAR_CONFIG.refillRate * dt;
      while (this.refillAccumulator >= 1 && list.length < this.fillCapacity) {
        this.refillAccumulator -= 1;
        list.push({
          x: (Math.random() - 0.5) * 0.65,
          y: 0.72 + Math.random() * 0.18,
          z: (Math.random() - 0.5) * 0.5,
          vx: (Math.random() - 0.5) * 0.25,
          vy: -1.2,
          r: 0.062 + Math.random() * 0.015,
          hopTimer: Math.random() * 1.4,
        });
      }
    } else {
      this.refillAccumulator = 0;
    }

    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.age += dt;
      if (f.age >= f.maxAge) { this.falling.splice(i, 1); continue; }
      f.vx += gx * 0.9 * dt;
      f.vy += gy * 0.9 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
    }

    return pouredCount;
  }
}
