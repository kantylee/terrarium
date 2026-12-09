// 純數學 6 軸姿態融合 (Madgwick AHRS)、瀏覽器傾角解纏平滑與自適應晃動偵測
// 零 DOM / 外部依賴，未來可直接直譯 C++ 搭配微雪 ESP32-S3 QMI8658 六軸感測器使用

export class MadgwickAHRS {
  constructor({ beta = 0.08 } = {}) {
    this.beta = beta;
    this.q0 = 1;
    this.q1 = 0;
    this.q2 = 0;
    this.q3 = 0;
  }

  reset() {
    this.q0 = 1;
    this.q1 = 0;
    this.q2 = 0;
    this.q3 = 0;
  }

  updateIMU(gxRad, gyRad, gzRad, ax, ay, az, dt) {
    const safeDt = Math.max(0.001, Math.min(0.05, Number(dt) || 0.016));
    let { q0, q1, q2, q3 } = this;

    let qDot1 = 0.5 * (-q1 * gxRad - q2 * gyRad - q3 * gzRad);
    let qDot2 = 0.5 * (q0 * gxRad + q2 * gzRad - q3 * gyRad);
    let qDot3 = 0.5 * (q0 * gyRad - q1 * gzRad + q3 * gxRad);
    let qDot4 = 0.5 * (q0 * gzRad + q1 * gyRad - q2 * gxRad);

    const aNorm = Math.hypot(ax, ay, az);
    if (aNorm > 1e-5) {
      const invA = 1 / aNorm;
      const nax = ax * invA;
      const nay = ay * invA;
      const naz = az * invA;

      const _2q0 = 2 * q0;
      const _2q1 = 2 * q1;
      const _2q2 = 2 * q2;
      const _2q3 = 2 * q3;
      const _4q0 = 4 * q0;
      const _4q1 = 4 * q1;
      const _4q2 = 4 * q2;
      const _8q1 = 8 * q1;
      const _8q2 = 8 * q2;
      const q0q0 = q0 * q0;
      const q1q1 = q1 * q1;
      const q2q2 = q2 * q2;
      const q3q3 = q3 * q3;

      let s0 = _4q0 * q2q2 + _2q2 * nax + _4q0 * q1q1 - _2q1 * nay;
      let s1 = _4q1 * q3q3 - _2q3 * nax + 4 * q0q0 * q1 - _2q0 * nay - _4q1 + _8q1 * q1q1 + _8q1 * q2q2 + _4q1 * naz;
      let s2 = 4 * q0q0 * q2 + _2q0 * nax + _4q2 * q3q3 - _2q3 * nay - _4q2 + _8q2 * q1q1 + _8q2 * q2q2 + _4q2 * naz;
      let s3 = 4 * q1q1 * q3 - _2q1 * nax + 4 * q2q2 * q3 - _2q2 * nay;

      const sNorm = Math.hypot(s0, s1, s2, s3);
      if (sNorm > 1e-6) {
        const invS = 1 / sNorm;
        s0 *= invS;
        s1 *= invS;
        s2 *= invS;
        s3 *= invS;
        qDot1 -= this.beta * s0;
        qDot2 -= this.beta * s1;
        qDot3 -= this.beta * s2;
        qDot4 -= this.beta * s3;
      }
    }

    q0 += qDot1 * safeDt;
    q1 += qDot2 * safeDt;
    q2 += qDot3 * safeDt;
    q3 += qDot4 * safeDt;

    const qNorm = Math.hypot(q0, q1, q2, q3);
    if (qNorm > 1e-6 && Number.isFinite(qNorm)) {
      const invQ = 1 / qNorm;
      this.q0 = q0 * invQ;
      this.q1 = q1 * invQ;
      this.q2 = q2 * invQ;
      this.q3 = q3 * invQ;
    } else {
      this.reset();
    }
  }

  getEulerDeg() {
    const { q0, q1, q2, q3 } = this;
    const rad2deg = 180 / Math.PI;
    const roll = Math.atan2(q0 * q1 + q2 * q3, 0.5 - q1 * q1 - q2 * q2) * rad2deg;
    const sinp = Math.max(-1, Math.min(1, 2 * (q0 * q2 - q3 * q1)));
    const pitch = Math.asin(sinp) * rad2deg;
    const yaw = Math.atan2(q1 * q2 + q0 * q3, 0.5 - q2 * q2 - q3 * q3) * rad2deg;
    return { roll, pitch, yaw };
  }
}

export class TiltSmoother {
  constructor({ deadzoneDeg = 0.65, minAlpha = 0.16, maxAlpha = 0.52 } = {}) {
    this.deadzoneDeg = deadzoneDeg;
    this.minAlpha = minAlpha;
    this.maxAlpha = maxAlpha;
    this._initialized = false;
    this._lastRaw = 0;
    this.value = 0;
  }

  reset() {
    this._initialized = false;
    this._lastRaw = 0;
    this.value = 0;
  }

  feedOrientation(gamma, beta = 0, gain = 1.15, maxDeg = 115) {
    let angle = Number(gamma) || 0;
    const safeBeta = Number(beta) || 0;

    // 處理手機垂直翻轉超過 105° 時 gamma 符號反轉跳號
    if (Math.abs(safeBeta) > 105) {
      angle = angle >= 0 ? 180 - angle : -180 - angle;
    }

    // 角度連續解纏，防止 ±180° 邊界突跳
    if (this._initialized) {
      let delta = angle - this._lastRaw;
      while (delta > 180) { angle -= 360; delta = angle - this._lastRaw; }
      while (delta < -180) { angle += 360; delta = angle - this._lastRaw; }
    }
    this._lastRaw = angle;

    const scaled = Math.max(-maxDeg, Math.min(maxDeg, angle * gain));
    if (!this._initialized) {
      this._initialized = true;
      this.value = scaled;
      return this.value;
    }

    const diff = scaled - this.value;
    if (Math.abs(diff) < this.deadzoneDeg) {
      return this.value;
    }

    // 變化快時降低延遲、微幅晃動時強化平滑抗抖
    const speedMix = Math.min(1, Math.abs(diff) / 24);
    const alpha = this.minAlpha + (this.maxAlpha - this.minAlpha) * speedMix;
    this.value += diff * alpha;
    return this.value;
  }
}

export class AdaptiveShakeDetector {
  constructor({
    emaAlpha = 0.08,
    kStd = 2.6,
    minDelta = 6.2,
    cooldownMs = 220,
  } = {}) {
    this.emaAlpha = emaAlpha;
    this.kStd = kStd;
    this.minDelta = minDelta;
    this.cooldownMs = cooldownMs;

    this._mean = 9.81;
    this._var = 0.5;
    this._lastShakeAt = -1e9;
    this._hitTimes = [];
  }

  feed(ax = 0, ay = 0, az = 0, nowMs = Date.now()) {
    const mag = Math.hypot(Number(ax) || 0, Number(ay) || 0, Number(az) || 0);
    if (!Number.isFinite(mag)) {
      return { triggered: false, intensity: 0, bpm: null };
    }

    const stdDev = Math.sqrt(Math.max(0.04, this._var));
    const threshold = this._mean + Math.max(this.minDelta, this.kStd * stdDev);
    const excess = mag - threshold;

    let triggered = false;
    let intensity = 0;
    let bpm = null;

    if (excess > 0 && nowMs - this._lastShakeAt >= this.cooldownMs) {
      triggered = true;
      this._lastShakeAt = nowMs;
      intensity = Math.max(0.5, Math.min(1.6, 0.75 + excess / 10));

      this._hitTimes.push(nowMs);
      while (this._hitTimes.length > 6) this._hitTimes.shift();
      while (this._hitTimes.length > 1 && nowMs - this._hitTimes[0] > 3200) {
        this._hitTimes.shift();
      }
      if (this._hitTimes.length >= 2) {
        let sum = 0;
        for (let i = 1; i < this._hitTimes.length; i++) {
          sum += this._hitTimes[i] - this._hitTimes[i - 1];
        }
        const avgMs = sum / (this._hitTimes.length - 1);
        if (avgMs > 180) {
          bpm = Math.max(65, Math.min(190, Math.round(60000 / avgMs)));
        }
      }
    }

    // 僅在非劇烈峰值時緩慢更新背景雜訊統計，避免自適應閾值被搖晃拉得過高
    if (!triggered && mag < this._mean + this.minDelta * 1.4) {
      const diff = mag - this._mean;
      this._mean += this.emaAlpha * diff;
      this._var = (1 - this.emaAlpha) * this._var + this.emaAlpha * diff * diff;
    }

    return { triggered, intensity, bpm };
  }
}
