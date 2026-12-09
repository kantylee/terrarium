// 純數學極簡跨物種吸引／排斥力矩陣（借鑑 Particle Life 分段力曲線）
// 零 DOM / 外部依賴，未來可直接直譯 C++ 移植至 ESP32

export function computeMatrixForce(selfId, selfX, selfY, neighbors, matrix, options = {}) {
  const rMin = Number(options.rMin) || 32;
  const rMax = Math.max(rMin + 4, Number(options.rMax) || 150);
  const strength = Number(options.strength) || 28;
  const maxForce = Number(options.maxForce) || strength * 1.4;
  const getId = options.getId || ((n) => n.id);
  const getX = options.getX || ((n) => n.x);
  const getY = options.getY || ((n) => n.y);
  const skip = options.skip || null;

  const row = matrix?.[selfId];
  let fx = 0;
  let fy = 0;
  const halfSpan = (rMax - rMin) * 0.5;
  const mid = rMin + halfSpan;

  for (let i = 0; i < neighbors.length; i++) {
    const other = neighbors[i];
    if (!other || (skip && skip(other))) continue;
    const ox = getX(other);
    const oy = getY(other);
    const dx = ox - selfX;
    const dy = oy - selfY;
    const d = Math.hypot(dx, dy);
    if (d < 1e-4 || d >= rMax) continue;

    let mag = 0;
    if (d < rMin) {
      // 近距離平滑排斥，防止個體重疊貼死
      mag = -(1 - d / rMin);
    } else if (row) {
      const otherId = getId(other);
      const w = row[otherId] ?? row['*'] ?? 0;
      if (w !== 0) {
        const tri = 1 - Math.abs(d - mid) / halfSpan;
        mag = w * Math.max(0, tri);
      }
    }

    if (mag !== 0) {
      const scale = (mag * strength) / d;
      fx += dx * scale;
      fy += dy * scale;
    }
  }

  const total = Math.hypot(fx, fy);
  if (total > maxForce && total > 0) {
    const clamp = maxForce / total;
    fx *= clamp;
    fy *= clamp;
  }
  return {
    fx: Number.isFinite(fx) ? fx : 0,
    fy: Number.isFinite(fy) ? fy : 0,
  };
}
