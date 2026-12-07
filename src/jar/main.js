// 手機 3D 爬蟲道具箱控制器：
// 3 大養爬道具：🪲 3D 活餌蟲罐（傾斜倒蟲） / 💦 噴霧加濕器 / 🔦 移動暖燈與 UV 紫光燈

import { BUG_TYPES, JAR_CONFIG } from '../shared/config.js';
import { initI18n } from '../shared/i18n.js';
import { JarAudioEngine } from '../shared/jar-audio.js';
import { TerrariumLink } from '../shared/link.js';
import { MSG_TYPE, getOrCreateRoomCode, sanitizeRoomCode } from '../shared/protocol.js';
import { BugJarPhysics } from './jar-physics.js';
import { BugJarScene } from './jar-scene.js';
import { TiltInput } from './tilt-input.js';

const stageEl = document.getElementById('jar-stage');
const sensorBtn = document.getElementById('btn-sensor');
const sensorHint = document.getElementById('sensor-hint');
const fillBar = document.getElementById('fill-bar');
const angleReadout = document.getElementById('angle-readout');
const bugButtons = document.querySelectorAll('[data-bug]');
const toolButtons = document.querySelectorAll('[data-tool]');
const feedbackPill = document.getElementById('feedback-pill');
const tiltSlider = document.getElementById('tilt-slider');
const roomJoinBar = document.getElementById('room-join-bar');
const roomInput = document.getElementById('room-input');
const btnJoinRoom = document.getElementById('btn-join-room');

const mistOverlay = document.getElementById('mist-overlay');
const mistBtn = document.getElementById('btn-big-mist');
const lampOverlay = document.getElementById('lamp-overlay');
const lampPad = document.getElementById('lamp-pad');
const lampDot = document.getElementById('lamp-dot');
const btnLampMode = document.getElementById('btn-lamp-mode');

const params = new URLSearchParams(window.location.search);
const isEmbedded = params.get('embedded') === '1';
if (isEmbedded) document.body.classList.add('embedded');

let roomCode = getOrCreateRoomCode('jar');
if (!isEmbedded && !roomCode) roomJoinBar.classList.add('visible');

const link = new TerrariumLink('jar', { room: roomCode, embedded: isEmbedded });
const physics = new BugJarPhysics();
const scene = new BugJarScene(stageEl);

const jarAudio = new JarAudioEngine({
  enabled: !isEmbedded,
  defaultThrottleMs: 80,
  recipes: {
    lamp: (s) => ({
      throttleMs: 80,
      layers: [
        { type: 'tone', wave: 'sine', freq: s.mode === 'uv' ? 820 : 520, freqEnd: s.mode === 'uv' ? 1040 : 620, duration: 0.06, gain: 0.055, attack: 0.005 },
      ],
    }),
    mutate: {
      throttleMs: 80,
      layers: [
        { type: 'tone', wave: 'triangle', freq: 440, freqEnd: 659.25, duration: 0.12, gain: 0.085, attack: 0.006 },
        { type: 'tone', wave: 'sine', freq: 880, freqEnd: 1174.66, duration: 0.16, delay: 0.06, gain: 0.08, attack: 0.008 },
      ],
    },
  },
});
jarAudio.bindToggleButton(document.getElementById('btn-jar-sound'));

let currentBugId = 'dubia';
let currentTool = 'jar'; // 'jar' | 'mist' | 'lamp'
let lampMode = 'warm';
let pendingPourCount = 0;
let lastSendTime = 0;
let feedbackTimer = null;
let eatenTotal = 0;

function joinEnteredRoom() {
  const code = sanitizeRoomCode(roomInput.value);
  if (!code) return;
  roomCode = code;
  roomJoinBar.classList.remove('visible');
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('room', code);
    window.history.replaceState({}, '', url.toString());
  } catch {}
  link.setRoom(code);
  scene.setLabelInfo(`○ 連線房號 ${code}…`, '請確認電腦已開爬蟲箱');
}
btnJoinRoom.addEventListener('click', joinEnteredRoom);
roomInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') joinEnteredRoom(); });

const tiltInput = new TiltInput((msg) => { sensorHint.textContent = msg; });
tiltInput.attachDragElement(stageEl);

tiltSlider.addEventListener('input', () => {
  tiltInput.isDragging = true;
  tiltInput.setManualAngle(Number(tiltSlider.value));
});
tiltSlider.addEventListener('change', () => {
  tiltInput.isDragging = false;
  tiltSlider.value = '0';
});

sensorBtn.addEventListener('click', async () => {
  const ok = await tiltInput.enableSensor();
  if (ok) {
    sensorBtn.textContent = '🧭 陀螺儀運作中';
    sensorBtn.classList.add('active');
  }
});

if (!isEmbedded && window.isSecureContext && !tiltInput.needsIosPermission) {
  tiltInput.enableSensor().then((ok) => {
    if (ok) {
      sensorBtn.textContent = '🧭 陀螺儀運作中';
      sensorBtn.classList.add('active');
    }
  });
}

// 切換活餌／爬蟲補劑種類
bugButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.bug;
    const spec = BUG_TYPES[id];
    if (!spec) return;
    currentBugId = id;
    bugButtons.forEach((b) => b.classList.toggle('active', b.dataset.bug === id));
    scene.setBugType(spec);
    const liveliness = spec.behavior === 'moth' ? 1.85
      : spec.behavior === 'hop' ? 1.35
        : spec.behavior === 'scuttle' ? 1.15 : 0.25;
    physics.setLiveliness(liveliness);
    physics.resetFull();
    jarAudio.play('uiTap');
  });
});

// 切換 3 大互動道具
function setTool(tool) {
  currentTool = tool;
  toolButtons.forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
  mistOverlay.classList.toggle('active', tool === 'mist');
  lampOverlay.classList.toggle('active', tool === 'lamp');
  jarAudio.play('uiTap');
}
toolButtons.forEach((btn) => btn.addEventListener('click', () => setTool(btn.dataset.tool)));

// 💦 噴霧道具
mistBtn.addEventListener('pointerdown', () => {
  link.send(MSG_TYPE.MIST, { xNorm: 0.25 + Math.random() * 0.5, strength: 1.0 }, 'tank');
  mistBtn.classList.add('pulse');
  setTimeout(() => mistBtn.classList.remove('pulse'), 180);
  if (navigator.vibrate) navigator.vibrate([15, 20, 15]);
  jarAudio.play('mist');
  showFeedback('💦 噴出微光水霧！濕度上升中');
});

// 🔦 移動暖燈 & UV 紫光切換
btnLampMode.addEventListener('click', () => {
  lampMode = lampMode === 'warm' ? 'uv' : 'warm';
  btnLampMode.textContent = lampMode === 'uv' ? '🔮 目前：UV 紫光（照蠍子發螢光！）' : '☀️ 目前：UVB 曬背暖燈';
  btnLampMode.classList.toggle('uv', lampMode === 'uv');
  lampDot.classList.toggle('uv', lampMode === 'uv');
  link.send(MSG_TYPE.LAMP, { mode: lampMode }, 'tank');
  jarAudio.play('lamp', { mode: lampMode });
  showFeedback(lampMode === 'uv' ? '🔮 已切換 UV 紫光燈！' : '☀️ 已切換 UVB 暖燈！');
});

let draggingLamp = false;
let lastLampSent = 0;
function sendLampPos(ev) {
  const rect = lampPad.getBoundingClientRect();
  const nx = Math.max(0.1, Math.min(0.9, (ev.clientX - rect.left) / rect.width));
  lampDot.style.left = `${nx * 100}%`;
  const now = performance.now();
  if (now - lastLampSent > 40) {
    lastLampSent = now;
    link.send(MSG_TYPE.LAMP, { mode: lampMode, xNorm: nx }, 'tank');
    jarAudio.play('lamp', { mode: lampMode, xNorm: nx });
  }
}
lampPad.addEventListener('pointerdown', (ev) => {
  draggingLamp = true;
  lampPad.setPointerCapture?.(ev.pointerId);
  sendLampPos(ev);
});
lampPad.addEventListener('pointermove', (ev) => { if (draggingLamp) sendLampPos(ev); });
lampPad.addEventListener('pointerup', () => { draggingLamp = false; });
lampPad.addEventListener('pointercancel', () => { draggingLamp = false; });

// 雙向回饋通知
function showFeedback(text) {
  feedbackPill.textContent = text;
  feedbackPill.classList.add('show');
  scene.setLabelInfo(null, text);
  clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => feedbackPill.classList.remove('show'), 2000);
}

link.on(MSG_TYPE.EATEN, (data) => {
  eatenTotal++;
  if (navigator.vibrate) navigator.vibrate(15);
  jarAudio.play('eat');
  showFeedback(`🦎 ${data.species || '爬蟲'}${data.method || '捕食'}！(${eatenTotal})`);
});

link.on(MSG_TYPE.MUTATE, (data) => {
  if (navigator.vibrate) navigator.vibrate([20, 30, 45]);
  jarAudio.play('mutate');
  showFeedback(`🧬 ${data.species}蛻皮進化：${data.label}！`);
});

link.on(MSG_TYPE.HATCH, (data) => {
  if (navigator.vibrate) navigator.vibrate([25, 25, 25, 25, 50]);
  jarAudio.play('celebrate');
  showFeedback(`🥚 孵化變異寶寶：${data.species}！`);
});

link.on('presence', (p) => {
  const tag = p.room ? `房號 ${p.room}` : '爬蟲箱';
  if (p.hasRemotePeer) {
    scene.setLabelInfo(`● 已連線 ${tag}`, isEmbedded ? '拖曳或拉滑桿倒活餌' : '歪手機把活餌倒進去');
  } else if (p.room && (p.wsConnected || p.p2pState === 'connecting' || p.p2pReady)) {
    scene.setLabelInfo(`○ 尋找 ${tag}…`, '請確認電腦已開啟同房號爬蟲箱');
  } else if (!p.room && !isEmbedded) {
    scene.setLabelInfo('○ 尚未配對房號', '請在上方輸入 4 碼房號');
  } else {
    scene.setLabelInfo('○ 離線試玩', '歪斜或拖曳測試物理');
  }
});

let lastFrame = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const timeSec = now / 1000;

  const tiltDeg = currentTool === 'jar' ? tiltInput.update(dt) : 0;
  const poured = physics.step(dt, tiltDeg);
  if (poured > 0) {
    pendingPourCount += poured;
    jarAudio.play('pour', {
      tiltDeg,
      fillRatio: physics.fillRatio,
      pitchScale: BUG_TYPES[currentBugId]?.behavior === 'moth' ? 1.2 : 0.95,
    });
  }

  if (pendingPourCount > 0 && now - lastSendTime >= JAR_CONFIG.sendIntervalMs) {
    const batch = pendingPourCount;
    pendingPourCount = 0;
    lastSendTime = now;
    link.send(MSG_TYPE.FEED, { count: batch, angleDeg: Math.round(tiltDeg), bugType: currentBugId }, 'tank');
  }

  fillBar.style.width = `${Math.round(physics.fillRatio * 100)}%`;
  angleReadout.textContent = `${Math.round(tiltDeg)}°`;

  scene.render(physics, tiltDeg, timeSec);
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);

initI18n();
