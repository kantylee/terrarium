// 純數學 2D 閉式兩骨解析 IK ＋ 世界座標鎖腳交替步態引擎（借鑑 procedural-spider 思路）
// 零 DOM / Three.js 依賴，未來可直接直譯 C++ 移植至 ESP32

export function solveTwoBoneIK(hx, hy, tx, ty, l1, l2, bendDir = 1) {
  const dx = tx - hx;
  const dy = ty - hy;
  const rawDist = Math.hypot(dx, dy);
  const minD = Math.max(0.5, Math.abs(l1 - l2) + 0.05);
  const maxD = Math.max(minD + 0.1, l1 + l2 - 0.05);

  const ux = rawDist > 1e-4 ? dx / rawDist : 1;
  const uy = rawDist > 1e-4 ? dy / rawDist : 0;
  const d = Math.max(minD, Math.min(maxD, rawDist));

  const fx = hx + ux * d;
  const fy = hy + uy * d;

  const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA)) * (bendDir >= 0 ? 1 : -1);

  const kx = hx + (ux * cosA - uy * sinA) * l1;
  const ky = hy + (ux * sinA + uy * cosA) * l1;

  return { hx, hy, kx, ky, fx, fy };
}

export class ProceduralGait {
  constructor(legDefs, options = {}) {
    this.legDefs = legDefs;
    this.stepThreshold = Number(options.stepThreshold) || 10;
    this.stepHeight = Number(options.stepHeight) || 4.5;
    this.stepSpeed = Number(options.stepSpeed) || 7.5;
    this.leadFactor = Number(options.leadFactor) || 0.32;
    this.liftAxis = options.liftAxis || 'up'; // 'up' (局部 -Y 抬腿) | 'out' (俯視向外微抬)

    this._initialized = false;
    this._lastTime = null;
    this._lastBx = 0;
    this._lastBy = 0;

    this.feet = legDefs.map((d) => ({
      wx: 0,
      wy: 0,
      startWx: 0,
      startWy: 0,
      targetWx: 0,
      targetWy: 0,
      progress: 1,
      group: d.group ?? 0,
    }));
  }

  _toWorld(lx, ly, bx, by, cos, sin, sx, sy) {
    const slx = lx * sx;
    const sly = ly * sy;
    return {
      x: bx + slx * cos - sly * sin,
      y: by + slx * sin + sly * cos,
    };
  }

  _toLocal(wx, wy, bx, by, cos, sin, sx, sy) {
    const dx = wx - bx;
    const dy = wy - by;
    const rx = dx * cos + dy * sin;
    const ry = -dx * sin + dy * cos;
    return {
      x: Math.abs(sx) > 1e-4 ? rx / sx : 0,
      y: Math.abs(sy) > 1e-4 ? ry / sy : 0,
    };
  }

  updateAndSolve(bx, by, angle, sx, sy, timeSec) {
    const cos = Math.cos(angle || 0);
    const sin = Math.sin(angle || 0);
    const safeSx = Math.abs(sx) > 1e-3 ? sx : 1;
    const safeSy = Math.abs(sy) > 1e-3 ? sy : 1;
    const scaleMag = Math.max(0.25, Math.abs(safeSy));

    let dt = 0.016;
    if (this._lastTime != null) {
      dt = Math.max(0, Math.min(0.05, timeSec - this._lastTime));
    }
    this._lastTime = timeSec;

    const moveDx = this._initialized ? (bx - this._lastBx) : 0;
    const moveDy = this._initialized ? (by - this._lastBy) : 0;
    const movedDist = Math.hypot(moveDx, moveDy);
    this._lastBx = bx;
    this._lastBy = by;

    const thresh = this.stepThreshold * scaleMag;
    const teleportReset = !this._initialized || movedDist > thresh * 4.5;

    if (teleportReset) {
      this._initialized = true;
      for (let i = 0; i < this.legDefs.length; i++) {
        const def = this.legDefs[i];
        const w = this._toWorld(def.restX, def.restY, bx, by, cos, sin, safeSx, safeSy);
        const f = this.feet[i];
        f.wx = w.x;
        f.wy = w.y;
        f.startWx = w.x;
        f.startWy = w.y;
        f.targetWx = w.x;
        f.targetWy = w.y;
        f.progress = 1;
      }
    } else {
      // 計算移動方向前瞻向量
      const leadX = movedDist > 0.05 ? (moveDx / movedDist) * thresh * this.leadFactor : 0;
      const leadY = movedDist > 0.05 ? (moveDy / movedDist) * thresh * this.leadFactor : 0;

      // 統計目前哪些 group 正在跨步，實現交替三角／對角步態
      const steppingGroups = new Set();
      for (let i = 0; i < this.feet.length; i++) {
        if (this.feet[i].progress < 1) steppingGroups.add(this.feet[i].group);
      }

      for (let i = 0; i < this.legDefs.length; i++) {
        const def = this.legDefs[i];
        const f = this.feet[i];
        const ideal = this._toWorld(def.restX, def.restY, bx, by, cos, sin, safeSx, safeSy);

        if (f.progress < 1) {
          f.progress = Math.min(1, f.progress + dt * this.stepSpeed);
          // 平滑緩動（smoothstep）
          const t = f.progress * f.progress * (3 - 2 * f.progress);
          f.wx = f.startWx + (f.targetWx - f.startWx) * t;
          f.wy = f.startWy + (f.targetWy - f.startWy) * t;
        } else {
          const dist = Math.hypot(ideal.x - f.wx, ideal.y - f.wy);
          const otherGroupStepping = steppingGroups.size > 0 && !steppingGroups.has(f.group);
          if (dist > thresh && (!otherGroupStepping || dist > thresh * 1.85)) {
            f.startWx = f.wx;
            f.startWy = f.wy;
            f.targetWx = ideal.x + leadX;
            f.targetWy = ideal.y + leadY;
            f.progress = 0;
            steppingGroups.add(f.group);
          }
        }
      }
    }

    // 轉回局部座標並用兩骨解析 IK 算出膝關節與落腳點
    const solved = [];
    for (let i = 0; i < this.legDefs.length; i++) {
      const def = this.legDefs[i];
      const f = this.feet[i];
      const loc = this._toLocal(f.wx, f.wy, bx, by, cos, sin, safeSx, safeSy);
      const lift = f.progress < 1 ? Math.sin(f.progress * Math.PI) * this.stepHeight : 0;
      let tx = loc.x;
      let ty = loc.y;
      if (this.liftAxis === 'up') {
        ty -= lift;
      } else {
        // 俯視視角（如爬壁守宮）：跨步時稍微微向外擴張並前擺
        ty += (def.restY >= 0 ? 1 : -1) * lift * 0.35;
      }
      const ik = solveTwoBoneIK(def.hipX, def.hipY, tx, ty, def.l1, def.l2, def.bendDir);
      solved.push({ ...ik, stepping: f.progress < 1 });
    }
    return solved;
  }
}
