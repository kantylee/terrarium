// 零外部音檔、零依賴之手機端程序化回饋音效引擎（4 個生態專案 jar.html 共用）：
// 1. 行動端手勢自動解鎖（pointerdown / touchstart / keydown + iOS 靜音 buffer 暖機 + visibilitychange 恢復）
// 2. 分通道節流（預設 80ms，防止滑動/倒顆粒高頻連發爆音或耗盡 CPU）
// 3. 狀態綁定配方合成（支援 tone 振盪器 + noise 濾波噪音層與動態狀態參數）

import { triggerHaptic } from './haptics.js';

const RECIPE_HAPTIC_MAP = {
  uiTap: 'selection',
  pour: 'light',
  tap: 'medium',
  bell: 'medium',
  knock: 'medium',
  sumo: 'medium',
  breeze: 'medium',
  spook: 'warning',
  mist: 'double',
  borb: 'double',
  pupate: 'double',
  chrysalis: 'double',
  eatFav: 'double',
  sipFav: 'double',
  mutate: 'double',
  eat: 'light',
  chirp: 'light',
  land: 'light',
  celebrate: 'success',
  eclose: 'success',
};

const BASE_RECIPES = {
  uiTap: {
    throttleMs: 45,
    layers: [
      { type: 'tone', wave: 'triangle', freq: 620, freqEnd: 880, duration: 0.048, gain: 0.08, attack: 0.004, jitter: 0.04 },
    ],
  },
  pour: (state = {}) => {
    const fillRatio = Math.max(0.05, Math.min(1, Number(state.fillRatio ?? 0.8)));
    const tiltAbs = Math.min(105, Math.abs(Number(state.tiltDeg ?? 45)));
    const scale = Number(state.pitchScale ?? 1.0);
    // 罐內剩餘越少，玻璃共鳴音高越清脆；傾斜越大音量與節奏越明快
    const resonance = (360 + (1 - fillRatio) * 320) * scale;
    const tiltBoost = 0.75 + (tiltAbs / 105) * 0.45;
    return {
      throttleMs: 80,
      layers: [
        { type: 'tone', wave: 'sine', freq: resonance, freqEnd: resonance * 1.28, duration: 0.055, gain: 0.075 * tiltBoost, attack: 0.004, jitter: 0.07 },
        { type: 'noise', filter: 'bandpass', freq: 2400 * scale, q: 2.0, duration: 0.032, gain: 0.035 * tiltBoost },
      ],
    };
  },
  drag: (state = {}) => {
    const xNorm = Math.max(0, Math.min(1, Number(state.xNorm ?? 0.5)));
    const yNorm = Math.max(0, Math.min(1, Number(state.yNorm ?? 0.5)));
    const baseFreq = Number(state.baseFreq ?? 520);
    const freq = baseFreq * (0.78 + xNorm * 0.48) * (1.12 - yNorm * 0.24);
    return {
      throttleMs: 80,
      layers: [
        { type: 'tone', wave: 'sine', freq, freqEnd: freq * 1.08, duration: 0.055, gain: 0.05, attack: 0.008, jitter: 0.03 },
        { type: 'noise', filter: 'bandpass', freq: freq * 2.6, q: 1.6, duration: 0.045, gain: 0.025 },
      ],
    };
  },
  mist: {
    throttleMs: 80,
    layers: [
      { type: 'noise', filter: 'highpass', freq: 2600, q: 0.8, duration: 0.24, gain: 0.11 },
      { type: 'tone', wave: 'sine', freq: 980, freqEnd: 1420, duration: 0.12, gain: 0.035, attack: 0.01, jitter: 0.04 },
    ],
  },
  eat: {
    throttleMs: 80,
    layers: [
      { type: 'tone', wave: 'triangle', freq: 523.25, freqEnd: 659.25, duration: 0.09, gain: 0.085, attack: 0.006, jitter: 0.03 },
      { type: 'tone', wave: 'sine', freq: 783.99, freqEnd: 1046.5, duration: 0.11, delay: 0.045, gain: 0.075, attack: 0.006, jitter: 0.03 },
    ],
  },
  celebrate: {
    throttleMs: 80,
    layers: [
      { type: 'tone', wave: 'triangle', freq: 523.25, freqEnd: 523.25, duration: 0.11, delay: 0, gain: 0.08, attack: 0.006, jitter: 0.01 },
      { type: 'tone', wave: 'triangle', freq: 659.25, freqEnd: 659.25, duration: 0.11, delay: 0.07, gain: 0.08, attack: 0.006, jitter: 0.01 },
      { type: 'tone', wave: 'sine', freq: 783.99, freqEnd: 1046.5, duration: 0.22, delay: 0.14, gain: 0.095, attack: 0.008, jitter: 0.01 },
    ],
  },
};

export class JarAudioEngine {
  constructor(options = {}) {
    this._enabled = options.enabled !== undefined ? Boolean(options.enabled) : true;
    this.defaultThrottleMs = Math.max(0, Number(options.defaultThrottleMs ?? 80));
    this.masterGainValue = Math.max(0.05, Math.min(1, Number(options.masterGain ?? 0.42)));
    this.recipes = { ...BASE_RECIPES, ...(options.recipes || {}) };

    this.ctx = null;
    this.masterGain = null;
    this._unlocked = false;
    this._noiseBuffer = null;
    this._lastPlayed = new Map();
    this._toggleBtn = null;

    this._installUnlockListeners();
  }

  get enabled() {
    return this._enabled;
  }

  setEnabled(on) {
    this._enabled = Boolean(on);
    if (this._enabled) this.unlock();
    this._syncButton();
    return this._enabled;
  }

  toggle() {
    const next = this.setEnabled(!this._enabled);
    if (next) this.play('uiTap');
    return next;
  }

  bindToggleButton(btnEl) {
    this._toggleBtn = btnEl || null;
    if (!this._toggleBtn) return;
    this._syncButton();
    this._toggleBtn.addEventListener('click', () => {
      this.toggle();
    });
  }

  _syncButton() {
    if (!this._toggleBtn) return;
    this._toggleBtn.textContent = this._enabled ? '🔊' : '🔇';
    this._toggleBtn.classList.toggle('muted', !this._enabled);
    this._toggleBtn.setAttribute('aria-pressed', String(this._enabled));
  }

  _installUnlockListeners() {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const onGesture = () => {
      this.unlock();
    };
    const opts = { passive: true, capture: true };
    window.addEventListener('pointerdown', onGesture, opts);
    window.addEventListener('touchstart', onGesture, opts);
    window.addEventListener('keydown', onGesture, opts);

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this._enabled && this.ctx && this.ctx.state === 'suspended') {
          try { this.ctx.resume()?.catch?.(() => {}); } catch {}
        }
      });
    }
  }

  unlock() {
    const AC = (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext))
      || (typeof globalThis !== 'undefined' && (globalThis.AudioContext || globalThis.webkitAudioContext));
    if (!AC) return false;

    if (!this.ctx) {
      this.ctx = new AC();
      const gain = this.ctx.createGain();
      gain.gain.value = this.masterGainValue;

      if (typeof this.ctx.createDynamicsCompressor === 'function') {
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.ratio.value = 6;
        gain.connect(comp);
        comp.connect(this.ctx.destination);
      } else {
        gain.connect(this.ctx.destination);
      }
      this.masterGain = gain;
    }

    if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      try {
        const res = this.ctx.resume();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {}
    }

    if (!this._unlocked && typeof this.ctx.createBuffer === 'function' && typeof this.ctx.createBufferSource === 'function') {
      try {
        const silent = this.ctx.createBuffer(1, 1, this.ctx.sampleRate || 44100);
        const src = this.ctx.createBufferSource();
        src.buffer = silent;
        src.connect(this.masterGain || this.ctx.destination);
        src.start(0);
        this._unlocked = true;
      } catch {}
    }

    return true;
  }

  _getNoiseBuffer() {
    if (this._noiseBuffer || !this.ctx || typeof this.ctx.createBuffer !== 'function') return this._noiseBuffer;
    const rate = this.ctx.sampleRate || 44100;
    const len = Math.max(1, Math.floor(rate * 0.6));
    const buf = this.ctx.createBuffer(1, len, rate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this._noiseBuffer = buf;
    return buf;
  }

  play(recipeId, state = {}) {
    const raw = this.recipes[recipeId];
    if (!raw) return false;

    const spec = typeof raw === 'function' ? raw(state) : raw;
    if (!spec || !Array.isArray(spec.layers) || spec.layers.length === 0) return false;

    const nowMs = typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
    const throttleMs = spec.throttleMs !== undefined ? Math.max(0, Number(spec.throttleMs)) : this.defaultThrottleMs;
    const lastMs = this._lastPlayed.get(recipeId);
    if (lastMs !== undefined && nowMs - lastMs < throttleMs) {
      return false;
    }
    this._lastPlayed.set(recipeId, nowMs);

    const hapticPreset = state?.haptic === false ? null : (spec.haptic ?? RECIPE_HAPTIC_MAP[recipeId] ?? null);
    if (!this._enabled) {
      if (hapticPreset) triggerHaptic(hapticPreset);
      return false;
    }

    if (!this.unlock() || !this.ctx) {
      if (hapticPreset) triggerHaptic(hapticPreset);
      return false;
    }

    const baseTime = Number(this.ctx.currentTime || 0);
    const dest = this.masterGain || this.ctx.destination;

    if (hapticPreset) triggerHaptic(hapticPreset);

    for (const layer of spec.layers) {
      if (layer.type === 'noise') {
        this._playNoiseLayer(layer, baseTime, dest);
      } else {
        this._playToneLayer(layer, baseTime, dest);
      }
    }
    return true;
  }

  _playToneLayer(layer, baseTime, dest) {
    const start = baseTime + Math.max(0, Number(layer.delay ?? 0));
    const dur = Math.max(0.015, Number(layer.duration ?? 0.08));
    const attack = Math.min(dur * 0.45, Math.max(0.002, Number(layer.attack ?? 0.008)));
    const jitter = Number(layer.jitter ?? 0.04);
    const factor = jitter > 0 ? 1 + (Math.random() * 2 - 1) * jitter : 1;
    const freqStart = Math.max(40, Number(layer.freq ?? 440) * factor);
    const freqEnd = Math.max(40, Number(layer.freqEnd ?? layer.freq ?? 440) * factor);
    const peakGain = Math.max(0.002, Number(layer.gain ?? 0.1));

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = layer.wave || 'sine';
    osc.frequency.setValueAtTime(freqStart, start);
    if (Math.abs(freqEnd - freqStart) > 0.5) {
      osc.frequency.exponentialRampToValueAtTime(freqEnd, start + dur);
    }

    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peakGain, start + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(g);
    g.connect(dest);
    osc.start(start);
    osc.stop(start + dur + 0.01);
  }

  _playNoiseLayer(layer, baseTime, dest) {
    const buf = this._getNoiseBuffer();
    if (!buf) return;
    const start = baseTime + Math.max(0, Number(layer.delay ?? 0));
    const dur = Math.max(0.015, Number(layer.duration ?? 0.12));
    const peakGain = Math.max(0.002, Number(layer.gain ?? 0.07));

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = layer.filter || 'bandpass';
    filter.frequency.setValueAtTime(Math.max(80, Number(layer.freq ?? 1800)), start);
    filter.Q.setValueAtTime(Math.max(0.2, Number(layer.q ?? 1.0)), start);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peakGain, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(start);
    src.stop(start + dur + 0.01);
  }
}
