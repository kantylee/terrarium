// 跨平台語意化觸覺引擎（支援 Android Vibration API 與 iOS Safari Switch Taptic 觸覺）
// 零依賴、不支援平台自動靜默降級

const PRESET_PATTERNS = {
  selection: [8],
  light: [12],
  medium: [20],
  heavy: [32],
  double: [12, 24, 14],
  triple: [14, 24, 14, 24, 28],
  success: [15, 25, 15, 25, 35],
  warning: [28, 35, 28],
};

class HapticController {
  constructor() {
    this._iosLabel = null;
    this._iosInput = null;
    this._timers = new Set();
    this._isIOS = this._detectIOS();
  }

  _detectIOS() {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isAppleTouch = /iPhone|iPad|iPod/i.test(ua)
      || (navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints || 0) > 1);
    return isAppleTouch;
  }

  _ensureIOSSwitch() {
    if (this._iosLabel || typeof document === 'undefined' || !document.body) return this._iosLabel;
    try {
      const label = document.createElement('label');
      label.setAttribute('aria-hidden', 'true');
      label.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;';

      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('switch', '');
      input.tabIndex = -1;
      input.style.cssText = 'margin:0;padding:0;';

      label.appendChild(input);
      document.body.appendChild(label);
      this._iosLabel = label;
      this._iosInput = input;
    } catch {
      this._iosLabel = null;
      this._iosInput = null;
    }
    return this._iosLabel;
  }

  _pulseIOS() {
    const label = this._ensureIOSSwitch();
    if (!label) return false;
    try {
      label.click();
      return true;
    } catch {
      return false;
    }
  }

  trigger(preset = 'light') {
    const pattern = Array.isArray(preset)
      ? preset
      : (typeof preset === 'number' ? [preset] : (PRESET_PATTERNS[preset] || PRESET_PATTERNS.light));

    // 1. Android / 支援 Web Vibration API 之平台
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern.length === 1 ? pattern[0] : pattern);
        return true;
      } catch {}
    }

    // 2. iOS Safari（透過原生 <input type="checkbox" switch> 觸發 Taptic Engine）
    if (this._isIOS) {
      let delay = 0;
      let fired = false;
      for (let i = 0; i < pattern.length; i += 2) {
        const dur = Math.max(0, Number(pattern[i]) || 0);
        const pause = Math.max(0, Number(pattern[i + 1]) || 0);
        if (delay === 0) {
          fired = this._pulseIOS() || fired;
        } else {
          const t = setTimeout(() => {
            this._timers.delete(t);
            this._pulseIOS();
          }, delay);
          this._timers.add(t);
          fired = true;
        }
        delay += dur + pause;
      }
      return fired;
    }

    return false;
  }
}

export const haptics = new HapticController();

export function triggerHaptic(preset = 'light') {
  return haptics.trigger(preset);
}
