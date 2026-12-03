// 手機陀螺儀 (DeviceOrientation) + 滑鼠/觸控拖曳雙輸入模組
// 同時支援 iOS Safari requestPermission()、Android Chrome、以及桌面/HTTP 拖曳傾倒

export class TiltInput {
  constructor(onStatusChange = () => {}) {
    this.onStatusChange = onStatusChange;
    this.sensorActive = false;
    this.sensorAngle = 0;
    this.manualAngle = 0;
    this.isDragging = false;
    this.currentAngle = 0;
    this.mode = 'manual'; // 'sensor' | 'manual'
    this._boundOrientation = (ev) => this._onOrientation(ev);
    this._gotReading = false;
  }

  get needsIosPermission() {
    return (
      typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function'
    );
  }

  get isSecure() {
    return window.isSecureContext;
  }

  async enableSensor() {
    if (typeof DeviceOrientationEvent === 'undefined') {
      this.onStatusChange('此裝置無傾斜感測器，已使用觸控拖曳傾倒');
      return false;
    }
    if (!this.isSecure) {
      this.onStatusChange('目前為 HTTP，請用 HTTPS 開啟陀螺儀或直接拖曳罐子');
      return false;
    }

    try {
      if (this.needsIosPermission) {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') {
          this.onStatusChange('未授權感測器，仍可用手指拖曳罐子傾倒');
          return false;
        }
      }
      window.addEventListener('deviceorientation', this._boundOrientation, true);
      this.sensorActive = true;
      this.onStatusChange('偵測陀螺儀中… 請試著左右歪手機');

      setTimeout(() => {
        if (!this._gotReading) {
          this.onStatusChange('未讀到手機感測器（可用手指左右拖曳罐子傾倒）');
        }
      }, 1800);
      return true;
    } catch (err) {
      this.onStatusChange(`感測器啟用失敗，請直接拖曳罐子 (${err.message || err})`);
      return false;
    }
  }

  _onOrientation(ev) {
    if (ev.gamma == null && ev.beta == null) return;
    if (!this._gotReading) {
      this._gotReading = true;
      this.mode = 'sensor';
      this.onStatusChange('陀螺儀已連線 · 歪斜手機即可倒魚食');
    }

    // 依螢幕方向取左右傾角（直握時 gamma 為左右傾角 -90 ~ +90）
    let angle = ev.gamma || 0;
    const beta = ev.beta || 0;

    // 處理手機翻超過 90° 時 gamma 跳號問題
    if (Math.abs(beta) > 105) {
      angle = angle >= 0 ? 180 - angle : -180 - angle;
    }

    this.sensorAngle = Math.max(-115, Math.min(115, angle * 1.15));
  }

  setManualAngle(deg) {
    this.manualAngle = Math.max(-115, Math.min(115, deg));
  }

  attachDragElement(el) {
    let startX = 0;
    let startAngle = 0;

    el.addEventListener('pointerdown', (ev) => {
      if (ev.target.closest('button, input, .controls-dock, .top-bar')) return;
      this.isDragging = true;
      startX = ev.clientX;
      startAngle = this.manualAngle;
      el.setPointerCapture?.(ev.pointerId);
    });

    el.addEventListener('pointermove', (ev) => {
      if (!this.isDragging) return;
      const dx = ev.clientX - startX;
      this.manualAngle = Math.max(-115, Math.min(115, startAngle + dx * 0.65));
    });

    const endDrag = () => {
      this.isDragging = false;
    };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
  }

  update(dt) {
    let target;
    if (this.isDragging) {
      target = this.manualAngle;
    } else if (this._gotReading) {
      target = this.sensorAngle;
      // 放開拖曳時 manualAngle 也平順回正
      this.manualAngle *= Math.pow(0.02, dt);
    } else {
      // 未拖曳且無陀螺儀時，若手動拖過則自動彈回直立（讓瓶子立起來補滿！）
      this.manualAngle *= Math.pow(0.03, dt);
      if (Math.abs(this.manualAngle) < 0.6) this.manualAngle = 0;
      target = this.manualAngle;
    }

    // 低通平滑濾波，手感像真的握著玻璃罐
    this.currentAngle += (target - this.currentAngle) * Math.min(1, dt * 11);
    return this.currentAngle;
  }
}
