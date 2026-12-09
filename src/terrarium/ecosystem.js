// 爬蟲生態系統 AI：
// - 變色龍沿樹枝曲線漫步＋鎖定獵物彈舌秒殺
// - 豹紋守宮 360° 貼玻璃壁自由攀爬
// - 鬆獅蜥主動尋找 UVB 暖燈光錐攤平曬背＋同類相遇點頭炸鬍鬚示威
// - 紅眼樹蛙受噴霧加濕激發拋物線彈跳＋鼓喉鳴叫＋彈舌捕蟲
// - 星紋陸龜慢活啃食＋遇到蛇靠近時害羞縮殼
// - 賽博帝王蠍夜間巡邏＋UV 紫光螢光反應
// - 琥珀蜜露／輻射甲蟲觸發「微光蛻皮進化」＋兩隻變異爬蟲相遇孵化迷你小爬蟲寶寶！

import { MUTATIONS, TERRARIUM_CONFIG } from '../shared/config.js';
import { computeMatrixForce } from '../shared/species-matrix.js';
import { REPTILE_SPECIES, drawReptile } from './species.js';

const REPTILE_MATRIX = {
  tortoise: { snake: -0.85, scorpion: -0.55 },
  dragon: { dragon: -0.55, snake: -0.3 },
  frog: { snake: -0.75, scorpion: -0.7, frog: 0.25 },
  gecko: { snake: -0.7, scorpion: -0.65 },
  snake: { frog: 0.25, gecko: 0.2, snake: -0.4 },
  scorpion: { scorpion: -0.6 },
};

export class TerrariumEcosystem {
  constructor(habitat, bugSystem, callbacks = {}) {
    this.habitat = habitat;
    this.bugs = bugSystem;
    this.onEat = callbacks.onEat || (() => {});
    this.onMutate = callbacks.onMutate || (() => {});
    this.onHatch = callbacks.onHatch || (() => {});
    this.onCroak = callbacks.onCroak || (() => {});

    this.creatures = [];
    this.totalEaten = 0;
    this.breedCooldown = 10.0;
    this.maxCreatures = 12;

    // 預設精選首發陣容：每種棲息層都有代表，畫面立體飽滿！
    const starters = ['chameleon', 'snake', 'gecko', 'dragon', 'frog', 'scorpion'];
    for (const id of starters) {
      this._spawnById(id, true);
    }
  }

  getActiveCreatures() {
    return this.creatures.filter((c) => !c.leaving);
  }

  getSpeciesCounts() {
    const counts = {};
    for (const s of REPTILE_SPECIES) counts[s.id] = 0;
    for (const c of this.creatures) {
      if (!c.leaving) counts[c.spec.id] = (counts[c.spec.id] || 0) + 1;
    }
    return counts;
  }

  addSpecies(id) {
    if (this.getActiveCreatures().length >= this.maxCreatures) {
      return { ok: false, reason: `生態箱最多同時容納 ${this.maxCreatures} 隻爬蟲` };
    }
    const c = this._spawnById(id, false);
    return c ? { ok: true, creature: c } : { ok: false, reason: '找不到此物種' };
  }

  removeSpecies(id) {
    const target = this.creatures.find((c) => c.spec.id === id && !c.leaving);
    if (!target) return false;
    target.leaving = true;
    target.leaveDir = target.x > this.habitat.w * 0.5 ? 1 : -1;
    return true;
  }

  applyPreset(ids) {
    for (const c of this.creatures) {
      c.leaving = true;
      c.leaveDir = c.x > this.habitat.w * 0.5 ? 1 : -1;
    }
    for (const id of ids.slice(0, this.maxCreatures)) {
      this._spawnById(id, true);
    }
  }

  _spawnById(id, inside = false, overrides = {}) {
    const spec = REPTILE_SPECIES.find((s) => s.id === id);
    if (!spec) return null;

    const w = this.habitat.w;
    const h = this.habitat.h;
    const branchIdx = Math.random() < 0.5 ? 0 : 1;
    const branchT = 0.25 + Math.random() * 0.55;

    let x = overrides.x;
    let y = overrides.y;
    if (x == null || y == null) {
      if (spec.habit === 'branch') {
        const pt = this.habitat.getBranchPoint(branchIdx, branchT);
        x = pt.x;
        y = pt.y - 6;
      } else if (spec.habit === 'wall_climb') {
        x = 90 + Math.random() * Math.max(120, w - 180);
        y = 110 + Math.random() * Math.max(100, h - 220);
      } else {
        x = inside ? 70 + Math.random() * Math.max(120, w - 140) : (Math.random() < 0.5 ? -30 : w + 30);
        y = this.habitat.getGroundY(Math.max(20, Math.min(w - 20, x))) - 6;
      }
    }

    const entity = {
      id: `${spec.id}-${Math.random().toString(36).slice(2, 6)}`,
      spec,
      x,
      y,
      vx: 0,
      vy: 0,
      facing: Math.random() < 0.5 ? 1 : -1,
      heading: 0,
      branchIdx,
      branchT,
      branchDir: Math.random() < 0.5 ? 1 : -1,
      branchAngle: 0,
      onGround: spec.habit !== 'wall_climb' && spec.habit !== 'branch',
      targetX: x,
      targetY: y,
      retargetTimer: 1.5 + Math.random() * 3.0,
      phase: Math.random() * Math.PI * 2,
      scale: overrides.scale ?? 1.0,
      targetScale: overrides.targetScale ?? 1.0,
      mutation: overrides.mutation ?? null,
      trail: [],
      trailTimer: 0,
      tongue: { active: false, tx: 0, ty: 0, progress: 0, targetBug: null },
      tongueCooldown: 0.8,
      eyeAngle: 0,
      beardPuff: 0,
      beardHold: 0,
      tuckTimer: 0,
      croakTimer: 0,
      spookTimer: 0,
      happyTimer: overrides.happyTimer ?? 0,
      eatenCount: 0,
      belly: 0,
      digestTimer: 0,
      leaving: false,
      leaveDir: 1,
    };

    this.creatures.push(entity);
    return entity;
  }

  onMistSprayed() {
    // 噴霧時樹蛙興奮彈跳＋鼓喉鳴叫！
    let croaked = false;
    for (const c of this.getActiveCreatures()) {
      if (c.spec.habit === 'hopper') {
        c.croakTimer = 1.6;
        if (c.onGround) {
          c.vx = (Math.random() < 0.5 ? 1 : -1) * (55 + Math.random() * 55);
          c.vy = -(165 + Math.random() * 75);
          c.onGround = false;
        }
        croaked = true;
      }
    }
    if (croaked) this.onCroak();
  }

  _updateNaturalInteractions() {
    // 爬蟲間的自然互動（領地示威與警戒縮殼）：
    // - 兩隻鬆獅蜥相遇會彼此點頭炸鬍鬚宣示領地
    // - 大蛇游近星龜時，星龜會害羞縮一下頭
    const active = this.getActiveCreatures();
    for (let i = 0; i < active.length; i++) {
      const a = active[i];
      for (let j = i + 1; j < active.length; j++) {
        const b = active[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist > 78) continue;
        if (a.spec.id === 'dragon' && b.spec.id === 'dragon') {
          if (a.beardHold <= 0) a.beardHold = 2.6;
          if (b.beardHold <= 0) b.beardHold = 2.6;
        }
        if (a.spec.id === 'tortoise' && b.spec.id === 'snake' && a.tuckTimer <= 0) {
          a.tuckTimer = 2.4;
        } else if (b.spec.id === 'tortoise' && a.spec.id === 'snake' && b.tuckTimer <= 0) {
          b.tuckTimer = 2.4;
        }
      }
    }
  }

  _consumeBug(c, bug, method = '捕食') {
    if (!bug || bug.eaten) return;
    bug.eaten = true;
    c.eatenCount = Math.min(c.spec.maxFull, c.eatenCount + 1);
    c.digestTimer = 0;
    c.happyTimer = 1.25;
    this.totalEaten++;

    if (bug.type.isGene && bug.type.mutation) {
      const mutId = bug.type.mutation;
      const mut = MUTATIONS[mutId];
      c.mutation = mutId;
      // 🧬 微光蛻皮：原地留下發光蛻皮殘殼＋進化光環！
      this.habitat.addShedShell(c.x, c.y, c.facing, c.spec.radius, mut.palette);
      this.habitat.addShockwave(c.x, c.y, 0.9, mut.palette);
      this.bugs.spawnSparkle(bug.x, bug.y, mut.palette, 14);
      this.onMutate(c.spec.name, mutId, `${mut.badge} ${mut.name}`);
    } else {
      this.bugs.spawnSparkle(bug.x, bug.y, c.spec.palette, 7);
    }

    this.onEat(c.spec.name, method, this.totalEaten);
  }

  _tryMutantHatching(dt) {
    this.breedCooldown = Math.max(0, this.breedCooldown - dt);
    if (this.breedCooldown > 0) return;

    const active = this.getActiveCreatures();
    if (active.length >= this.maxCreatures) return;
    const mutated = active.filter((c) => c.mutation && c.scale >= 0.9);
    if (mutated.length < 2) return;

    for (let i = 0; i < mutated.length; i++) {
      for (let j = i + 1; j < mutated.length; j++) {
        const a = mutated[i];
        const b = mutated[j];
        if (Math.hypot(a.x - b.x, a.y - b.y) < 58) {
          this.breedCooldown = 24.0;
          const parent = Math.random() < 0.5 ? a : b;
          const babyMut = a.mutation === b.mutation ? a.mutation : 'biolum';
          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5;
          this._spawnById(parent.spec.id, true, {
            x: mx,
            y: my,
            scale: 0.54,
            targetScale: 0.92,
            mutation: babyMut,
            happyTimer: 1.8,
          });
          this.habitat.addShockwave(mx, my, 0.95, MUTATIONS[babyMut]?.palette);
          this.bugs.spawnSparkle(mx, my, MUTATIONS[babyMut]?.palette || parent.spec.palette, 15);
          this.onHatch(`${parent.spec.name}寶寶`, babyMut);
          return;
        }
      }
    }
  }

  getStats() {
    const active = this.getActiveCreatures();
    return {
      creatures: active.length,
      mutatedCount: active.filter((c) => Boolean(c.mutation)).length,
      bugCount: this.bugs.items.length,
      totalEaten: this.totalEaten,
      tempC: this.habitat.tempC,
      humidity: this.habitat.humidity,
    };
  }

  update(dt, time) {
    const w = this.habitat.w;
    const h = this.habitat.h;
    this._tryMutantHatching(dt);
    this._updateNaturalInteractions();

    for (let i = this.creatures.length - 1; i >= 0; i--) {
      const c = this.creatures[i];
      const s = c.spec;
      const boost = c.mutation ? (MUTATIONS[c.mutation]?.speedBoost || 1.18) : 1.0;

      if (c.scale < c.targetScale) c.scale = Math.min(c.targetScale, c.scale + dt * 0.009);
      c.happyTimer = Math.max(0, c.happyTimer - dt);
      c.spookTimer = Math.max(0, c.spookTimer - dt);
      c.tuckTimer = Math.max(0, c.tuckTimer - dt);
      c.croakTimer = Math.max(0, c.croakTimer - dt);
      c.tongueCooldown = Math.max(0, c.tongueCooldown - dt);

      if (c.beardHold > 0) {
        c.beardHold -= dt;
        c.beardPuff = Math.min(1, c.beardPuff + dt * 5);
      } else {
        c.beardPuff = Math.max(0, c.beardPuff - dt * 1.4);
      }

      if (c.eatenCount > 0) {
        c.digestTimer += dt;
        if (c.digestTimer >= 10) {
          c.digestTimer = 0;
          c.eatenCount = Math.max(0, c.eatenCount - 1);
        }
      }
      c.belly += (c.eatenCount / s.maxFull - c.belly) * Math.min(1, dt * 3);

      // 變異星塵拖尾
      if (c.mutation) {
        c.trailTimer -= dt;
        if (c.trailTimer <= 0) {
          c.trailTimer = 0.095;
          c.trail.push({ x: c.x, y: c.y, life: 0.5, maxLife: 0.5 });
          if (c.trail.length > 9) c.trail.shift();
        }
      }
      for (let t = c.trail.length - 1; t >= 0; t--) {
        c.trail[t].life -= dt;
        if (c.trail[t].life <= 0) c.trail.splice(t, 1);
      }

      // 處理彈舌動畫
      if (c.tongue.active) {
        c.tongue.progress += dt * 4.4;
        if (c.tongue.progress >= 0.48 && c.tongue.targetBug && !c.tongue.targetBug.eaten) {
          this._consumeBug(c, c.tongue.targetBug, '彈舌秒殺');
        }
        if (c.tongue.progress >= 1.0) {
          c.tongue.active = false;
          c.tongue.targetBug = null;
        }
      }

      // 離場邏輯
      if (c.leaving) {
        c.x += c.leaveDir * 95 * dt;
        if (c.x < -70 || c.x > w + 70) {
          this.creatures.splice(i, 1);
        }
        continue;
      }

      // 找最近活餌
      let nearestBug = null;
      let nearestDist = Infinity;
      for (const b of this.bugs.items) {
        if (b.eaten) continue;
        const d = Math.hypot(b.x - c.x, b.y - c.y);
        const score = d / (b.type.attractiveness || 1);
        if (score < nearestDist) {
          nearestDist = score;
          nearestBug = b;
        }
      }

      // ---- 依各類爬蟲物理移動 ----
      if (s.habit === 'branch') {
        // 🦎 變色龍：沿樹枝貝茲曲線優雅慢爬 + 獨立眼球鎖定 + 遠距彈舌捕蟲！
        if (nearestBug) {
          const dx = nearestBug.x - c.x;
          const dy = nearestBug.y - c.y;
          const realDist = Math.hypot(dx, dy);
          c.facing = dx >= 0 ? 1 : -1;
          c.eyeAngle = Math.atan2(dy, Math.abs(dx));

          if (realDist < 185 && c.tongueCooldown <= 0 && !c.tongue.active) {
            c.tongue = { active: true, tx: nearestBug.x, ty: nearestBug.y, progress: 0, targetBug: nearestBug };
            c.tongueCooldown = 1.6;
          }
        }

        if (!c.tongue.active) {
          c.branchT += c.branchDir * 0.048 * boost * dt;
          if (c.branchT > 0.88) { c.branchT = 0.88; c.branchDir = -1; }
          if (c.branchT < 0.14) { c.branchT = 0.14; c.branchDir = 1; }
          const pt = this.habitat.getBranchPoint(c.branchIdx, c.branchT);
          c.vx = (pt.x - c.x) / Math.max(0.01, dt);
          c.x = pt.x;
          c.y = pt.y - 8;
          c.branchAngle = Math.max(-0.42, Math.min(0.42, pt.angle * (c.facing > 0 ? 1 : -1) * 0.45));
          if (!nearestBug) c.facing = c.vx >= 0 ? 1 : -1;
        }
      } else if (s.habit === 'wall_climb') {
        // 🦎 豹紋守宮：在背景玻璃牆上 360° 自由攀爬追蟲
        if (nearestBug && Math.hypot(nearestBug.x - c.x, nearestBug.y - c.y) < 260) {
          c.targetX = nearestBug.x;
          c.targetY = Math.min(h - 70, nearestBug.y);
        } else {
          c.retargetTimer -= dt;
          if (c.retargetTimer <= 0 || Math.hypot(c.targetX - c.x, c.targetY - c.y) < 20) {
            c.targetX = 55 + Math.random() * Math.max(120, w - 110);
            c.targetY = TERRARIUM_CONFIG.roofY + 55 + Math.random() * Math.max(100, h - 170);
            c.retargetTimer = 2.4 + Math.random() * 3.8;
          }
        }
        const dx = c.targetX - c.x;
        const dy = c.targetY - c.y;
        const dist = Math.hypot(dx, dy) || 1;
        const spd = (nearestBug ? s.speed * 1.65 : s.speed) * boost;
        c.vx += ((dx / dist) * spd - c.vx) * Math.min(1, dt * 4);
        c.vy += ((dy / dist) * spd - c.vy) * Math.min(1, dt * 4);
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.x = Math.max(32, Math.min(w - 32, c.x));
        c.y = Math.max(TERRARIUM_CONFIG.roofY + 34, Math.min(h - 62, c.y));
        if (Math.hypot(c.vx, c.vy) > 4) {
          c.heading = Math.atan2(c.vy, c.vx);
        }
        if (nearestBug && Math.hypot(nearestBug.x - c.x, nearestBug.y - c.y) < 24) {
          this._consumeBug(c, nearestBug, '飛撲捕食');
        }
      } else if (s.habit === 'hopper') {
        // 🐸 紅眼樹蛙：地面拋物線彈跳 + 發現飛蟲彈舌捕殺！
        const floorY = this.habitat.getGroundY(c.x) - 5;
        if (nearestBug) {
          const realDist = Math.hypot(nearestBug.x - c.x, nearestBug.y - c.y);
          c.facing = nearestBug.x >= c.x ? 1 : -1;
          if (realDist < 125 && c.tongueCooldown <= 0 && !c.tongue.active) {
            c.tongue = { active: true, tx: nearestBug.x, ty: nearestBug.y, progress: 0, targetBug: nearestBug };
            c.tongueCooldown = 1.5;
          }
        }

        if (!c.onGround) {
          c.vy += 420 * dt;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          if (c.y >= floorY) {
            c.y = floorY;
            c.vy = 0;
            c.vx = 0;
            c.onGround = true;
          }
        } else {
          c.retargetTimer -= dt * (this.habitat.humidity > 70 ? 1.8 : 1.0);
          if (c.retargetTimer <= 0) {
            const wantX = nearestBug ? nearestBug.x : (60 + Math.random() * Math.max(120, w - 120));
            const dir = wantX >= c.x ? 1 : -1;
            c.facing = dir;
            c.vx = dir * (65 + Math.random() * 55) * boost;
            c.vy = -(165 + Math.random() * 85);
            c.onGround = false;
            c.retargetTimer = 1.6 + Math.random() * 2.8;
          }
          c.y = floorY;
        }
        c.x = Math.max(28, Math.min(w - 28, c.x));
      } else {
        // 🐍 蛇 / 🦎 鬆獅蜥 / 🐢 星龜 / 🦂 帝王蠍：底層地形爬行
        if (c.tuckTimer > 0) {
          c.vx = 0;
        } else {
          const groundBug = nearestBug && nearestBug.onGround && Math.hypot(nearestBug.x - c.x, nearestBug.y - c.y) < 280
            ? nearestBug
            : null;

          if (groundBug) {
            c.targetX = groundBug.x;
          } else if (s.habit === 'basker' && this.habitat.lamp.mode === 'warm') {
            // 鬆獅蜥最愛爬到暖燈光錐正下方曬背！
            c.retargetTimer -= dt;
            if (c.retargetTimer <= 0) {
              c.targetX = this.habitat.lamp.x + (Math.random() - 0.5) * 80;
              c.retargetTimer = 4.0 + Math.random() * 4.5;
            }
          } else {
            c.retargetTimer -= dt;
            if (c.retargetTimer <= 0 || Math.abs(c.targetX - c.x) < 14) {
              if (s.habit === 'nocturnal' && this.habitat.lamp.mode === 'warm') {
                // 帝王蠍在白天偏愛待在右側石窟陰影附近；開 UV 燈就大方巡邏！
                c.targetX = this.habitat.cave.x + (Math.random() - 0.5) * 160;
              } else {
                c.targetX = 48 + Math.random() * Math.max(120, w - 96);
              }
              c.retargetTimer = 2.8 + Math.random() * 4.2;
            }
          }

          c.targetX = Math.max(36, Math.min(w - 36, c.targetX));
          const dx = c.targetX - c.x;
          const spd = (groundBug ? s.speed * 1.55 : s.speed) * boost;
          let desiredVx = Math.abs(dx) < 8 ? 0 : Math.sign(dx) * spd;
          if (!groundBug) {
            const mf = computeMatrixForce(s.id, c.x, c.y, this.creatures, REPTILE_MATRIX, {
              rMin: 36,
              rMax: 150,
              strength: 18,
              getId: (o) => o.spec.id,
              skip: (o) => o === c,
            });
            desiredVx += mf.fx;
          }
          c.vx += (desiredVx - c.vx) * Math.min(1, dt * 4.5);
          c.x += c.vx * dt;
          if (Math.abs(c.vx) > 2) c.facing = c.vx >= 0 ? 1 : -1;

          if (groundBug && Math.hypot(groundBug.x - c.x, groundBug.y - c.y) < s.radius * c.scale + 10) {
            this._consumeBug(c, groundBug, '咬住獵物');
          }
        }
        c.x = Math.max(30, Math.min(w - 30, c.x));
        c.y = this.habitat.getGroundY(c.x) - 6;
      }
    }
  }

  draw(ctx, time) {
    // 爬壁守宮先畫（偏背景層），再畫地面與樹枝生物
    for (const c of this.creatures) {
      if (c.spec.habit === 'wall_climb') drawReptile(ctx, c, time, this.habitat);
    }
    for (const c of this.creatures) {
      if (c.spec.habit !== 'wall_climb') drawReptile(ctx, c, time, this.habitat);
    }
  }
}
