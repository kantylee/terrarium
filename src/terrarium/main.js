// 霓虹爬蟲生態箱主入口：
// 1:1 寬屏無變形渲染、雨林/荒漠雙主題、UVB 暖燈 / UV 紫光切換、噴霧加濕、爬蟲選擇面板、
// 內嵌 3D 活餌罐抽屜與 Cloudflare WS / GitHub Pages P2P 房間掃碼連線

import { BUG_TYPES, BUG_TYPE_ORDER, TERRARIUM_CONFIG } from '../shared/config.js';
import { TerrariumLink } from '../shared/link.js';
import {
  MSG_TYPE,
  angleToDropXNorm,
  generateRoomCode,
  getOrCreateRoomCode,
} from '../shared/protocol.js';
import { renderQRToCanvas } from '../shared/qrcode.js';
import { TerrariumAudio } from './audio.js';
import { BugSystem } from './bugs.js';
import { TerrariumEcosystem } from './ecosystem.js';
import { Habitat } from './habitat.js';
import { REPTILE_SPECIES } from './species.js';

const canvas = document.getElementById('tank-canvas');
const ctx = canvas.getContext('2d');
const stageEl = document.getElementById('tank-stage');
const toastEl = document.getElementById('tank-toast');

const roomPill = document.getElementById('room-pill');
const statusDot = document.getElementById('conn-dot');
const statusText = document.getElementById('conn-text');
const envBadge = document.getElementById('env-badge');
const statsLine = document.getElementById('stats-line');
const modeButtons = document.querySelectorAll('[data-view-mode]');

const btnInlineJar = document.getElementById('btn-inline-jar');
const btnQr = document.getElementById('btn-qr');
const btnSpecies = document.getElementById('btn-species');
const btnTheme = document.getElementById('btn-theme');
const btnLamp = document.getElementById('btn-lamp');
const btnMist = document.getElementById('btn-mist');
const btnBugType = document.getElementById('btn-bug-type');
const btnTapGlass = document.getElementById('btn-tap');
const btnSound = document.getElementById('btn-sound');

const speciesPanel = document.getElementById('species-panel');
const btnCloseSpecies = document.getElementById('btn-close-species');
const speciesListEl = document.getElementById('species-list');
const presetButtons = document.querySelectorAll('[data-preset]');

const inlineDrawer = document.getElementById('inline-jar-drawer');
const inlineIframe = document.getElementById('inline-jar-frame');
const btnCloseDrawer = document.getElementById('btn-close-drawer');

const qrModal = document.getElementById('qr-modal');
const btnCloseQr = document.getElementById('btn-close-qr');
const qrRoomCodeEl = document.getElementById('qr-room-code');
const qrCanvas = document.getElementById('qr-canvas');
const qrUrlText = document.getElementById('qr-url');
const qrHint = document.getElementById('qr-hint');
const btnCopyUrl = document.getElementById('btn-copy-url');
const btnNewRoom = document.getElementById('btn-new-room');
const qrModeToggle = document.getElementById('qr-proto-toggle');

let viewMode = 'full';
let bugTypeIdx = 0;
let roomCode = getOrCreateRoomCode('tank');
let localServerInfo = null;
let qrUseHttps = true;
let currentShareUrl = '';
let toastTimer = null;

function syncRoomUI() {
  roomPill.textContent = `房號 ${roomCode}`;
  qrRoomCodeEl.textContent = roomCode;
}
syncRoomUI();

const audio = new TerrariumAudio();
const habitat = new Habitat();
const bugs = new BugSystem();
const link = new TerrariumLink('tank', { room: roomCode });

const ecosystem = new TerrariumEcosystem(habitat, bugs, {
  onEat(speciesName, method, totalEaten) {
    audio.playTongueSnap();
    link.send(MSG_TYPE.EATEN, { species: speciesName, method, totalEaten }, 'jar');
  },
  onSpook(speciesName, action) {
    audio.playTap();
    showToast(`🦎 ${speciesName} ${action}`);
    link.send(MSG_TYPE.SPOOK, { species: speciesName, action }, 'jar');
  },
  onMutate(speciesName, mutation, label) {
    audio.playMutate();
    showToast(`🧬 ${speciesName} 霓虹蛻皮進化：【${label}】！`);
    link.send(MSG_TYPE.MUTATE, { species: speciesName, mutation, label }, 'jar');
  },
  onHatch(speciesName, mutation) {
    audio.playMutate();
    showToast(`🥚 變異爬蟲孵化了【${speciesName}】！`);
    link.send(MSG_TYPE.HATCH, { species: speciesName, mutation }, 'jar');
  },
  onCroak() {
    audio.playFrogCroak();
  },
});

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2300);
}

// 接收手機 / 內嵌 3D 道具箱指令
link.on(MSG_TYPE.FEED, (data) => {
  const count = Math.max(1, Math.min(10, Number(data.count) || 1));
  const angleDeg = Number(data.angleDeg) || 0;
  const xNorm = data.xNorm != null ? Number(data.xNorm) : angleToDropXNorm(angleDeg);
  const bugType = data.bugType || BUG_TYPE_ORDER[bugTypeIdx];
  bugs.spawn(xNorm * habitat.w, count, bugType, habitat);
  audio.playDrop();
});

link.on(MSG_TYPE.MIST, (data) => {
  habitat.sprayMist(data.xNorm ?? 0.5, data.strength ?? 1.0);
  ecosystem.onMistSprayed();
  audio.playMist();
});

link.on(MSG_TYPE.LAMP, (data) => {
  habitat.setLamp(data.mode || null, data.xNorm != null ? Number(data.xNorm) : null);
  syncLampButton();
});

link.on(MSG_TYPE.TAP, (data) => {
  const x = (data.xNorm ?? 0.5) * habitat.w;
  const y = (data.yNorm ?? 0.5) * habitat.h;
  audio.playTap();
  ecosystem.onGlassTap(x, y, data.strength ?? 1.0);
});

link.on('presence', (p) => {
  const viaTag = p.transport === 'cf-ws' ? 'Cloudflare WS' : (p.transport === 'p2p' ? 'P2P' : '區網');
  if (p.remoteCount > 0) {
    statusDot.className = 'dot online';
    statusText.textContent = `手機道具箱已連線 ×${p.remoteCount} (${viaTag})`;
  } else if (p.hasLocalPeer) {
    statusDot.className = 'dot local';
    statusText.textContent = '3D 內嵌箱已連線';
  } else if (p.wsConnected) {
    statusDot.className = 'dot standby';
    statusText.textContent = 'Cloudflare 房間就緒 · 掃碼即連';
  } else if (p.p2pReady) {
    statusDot.className = 'dot standby';
    statusText.textContent = 'P2P 房間就緒 · 掃碼即連';
  } else if (p.serverConnected) {
    statusDot.className = 'dot standby';
    statusText.textContent = '區網待命 · 掃碼即連';
  } else {
    statusDot.className = 'dot local';
    statusText.textContent = '單機模式（點上方放活餌）';
  }
});

// 顯示模式切換
function setViewMode(mode) {
  viewMode = mode;
  stageEl.dataset.mode = mode;
  modeButtons.forEach((btn) => btn.classList.toggle('active', btn.dataset.viewMode === mode));
  resizeCanvas();
  if (mode === 'm5') showToast('📟 M5Stack CoreS3 320×240 擬真視角');
  else if (mode === 'holo') showToast('🔮 分光稜鏡模式（畫面已水平鏡像，純黑底）');
}
modeButtons.forEach((btn) => btn.addEventListener('click', () => setViewMode(btn.dataset.viewMode)));

// 場景主題切換：雨林 vs 荒漠
btnTheme.addEventListener('click', () => {
  const next = habitat.theme === 'rainforest' ? 'desert' : 'rainforest';
  habitat.setTheme(next);
  btnTheme.textContent = next === 'rainforest' ? '🌴 賽博雨林' : '🏜️ 霓虹荒漠';
  showToast(next === 'rainforest' ? '🌴 已切換：賽博雨林苔蘚生態箱' : '🏜️ 已切換：霓虹荒漠廢土生態箱');
});

// 暖燈 / UV 紫光切換
function syncLampButton() {
  const isUv = habitat.lamp.mode === 'uv';
  btnLamp.textContent = isUv ? '🔮 UV 紫光燈' : '☀️ UVB 暖燈';
  btnLamp.classList.toggle('uv-active', isUv);
}
btnLamp.addEventListener('click', () => {
  const mode = habitat.toggleLampMode();
  syncLampButton();
  showToast(mode === 'uv' ? '🔮 UV 紫光燈開啟！帝王蠍在光下會發毒液青螢光' : '☀️ UVB 曬背暖燈開啟！鬆獅蜥會爬過來曬背');
});

// 噴霧加濕
btnMist.addEventListener('click', () => {
  habitat.sprayMist(0.3 + Math.random() * 0.4, 1.0);
  ecosystem.onMistSprayed();
  audio.playMist();
  showToast('💦 嘶—— 噴霧加濕！樹蛙興奮彈跳了');
});

// 切換點擊投放的活餌種類
btnBugType.addEventListener('click', () => {
  bugTypeIdx = (bugTypeIdx + 1) % BUG_TYPE_ORDER.length;
  const b = BUG_TYPES[BUG_TYPE_ORDER[bugTypeIdx]];
  btnBugType.textContent = b.isGene ? `🧬 ${b.name}` : `🦗 ${b.name}`;
  showToast(b.isGene ? `🧬 煉金活餌：${b.name}（吃了觸發霓虹蛻皮進化！）` : `已切換活餌：${b.name}`);
});

// 敲玻璃
btnTapGlass.addEventListener('click', () => {
  const x = habitat.w * (0.3 + Math.random() * 0.4);
  const y = habitat.h * (0.4 + Math.random() * 0.3);
  audio.playTap();
  ecosystem.onGlassTap(x, y, 1.0);
});

// 音效開關
btnSound.addEventListener('click', () => {
  const on = audio.toggle();
  btnSound.textContent = on ? '🔊 音效：開' : '🔇 音效：關';
  btnSound.classList.toggle('active', on);
});

// 內嵌 3D 活餌道具抽屜
let drawerOpen = false;
function toggleInlineDrawer(force) {
  drawerOpen = force !== undefined ? force : !drawerOpen;
  inlineDrawer.classList.toggle('open', drawerOpen);
  btnInlineJar.classList.toggle('active', drawerOpen);
  if (drawerOpen) {
    const targetSrc = `./jar.html?embedded=1&room=${encodeURIComponent(roomCode)}`;
    if (!inlineIframe.src || !inlineIframe.src.includes(`room=${roomCode}`)) {
      inlineIframe.src = targetSrc;
    }
  }
}
btnInlineJar.addEventListener('click', () => toggleInlineDrawer());
btnCloseDrawer.addEventListener('click', () => toggleInlineDrawer(false));

// ---------- 🦎 爬蟲物種選擇控制台 ----------
const PRESETS = {
  rainforest: {
    label: '🌴 雨林奇觀（變色龍＋青蛇＋樹蛙＋守宮）',
    theme: 'rainforest',
    lamp: 'warm',
    ids: ['chameleon', 'chameleon', 'snake', 'frog', 'frog', 'gecko'],
  },
  desert: {
    label: '🏜️ 霓虹荒漠（鬆獅蜥＋星龜＋帝王蠍＋守宮）',
    theme: 'desert',
    lamp: 'warm',
    ids: ['dragon', 'dragon', 'tortoise', 'scorpion', 'gecko', 'snake'],
  },
  chameleon: {
    label: '🦎 變色龍狙擊隊（撒螢火蟲看齊發彈舌！）',
    theme: 'rainforest',
    lamp: 'warm',
    ids: ['chameleon', 'chameleon', 'chameleon', 'chameleon', 'frog'],
  },
  uv_night: {
    label: '🔮 UV 暗夜蠍子派對（全體毒液螢光！）',
    theme: 'desert',
    lamp: 'uv',
    ids: ['scorpion', 'scorpion', 'scorpion', 'gecko', 'snake', 'chameleon'],
  },
};

const speciesRowRefs = new Map();
let speciesPanelOpen = false;

function buildSpeciesPanel() {
  speciesListEl.innerHTML = '';
  speciesRowRefs.clear();

  for (const s of REPTILE_SPECIES) {
    const row = document.createElement('div');
    row.className = 'species-row';

    const meta = document.createElement('div');
    meta.className = 'species-meta';

    const swatch = document.createElement('span');
    swatch.className = 'species-swatch';
    swatch.style.background = s.palette.core;
    swatch.style.boxShadow = `0 0 8px ${s.palette.core}`;

    const name = document.createElement('span');
    name.className = 'species-name';
    name.textContent = s.name;

    if (s.tag) {
      const tag = document.createElement('span');
      tag.className = 'species-tag';
      tag.textContent = s.tag;
      name.appendChild(tag);
    }
    meta.append(swatch, name);

    const stepper = document.createElement('div');
    stepper.className = 'species-stepper';

    const btnMinus = document.createElement('button');
    btnMinus.className = 'step-btn';
    btnMinus.textContent = '−';

    const countEl = document.createElement('span');
    countEl.className = 'step-count';
    countEl.textContent = '0';

    const btnPlus = document.createElement('button');
    btnPlus.className = 'step-btn';
    btnPlus.textContent = '+';

    btnMinus.addEventListener('click', () => {
      if (ecosystem.removeSpecies(s.id)) refreshSpeciesCounts();
    });

    btnPlus.addEventListener('click', () => {
      const res = ecosystem.addSpecies(s.id);
      if (!res.ok) { showToast(`⚠️ ${res.reason}`); return; }
      showToast(`🦎 放入了一隻 ${s.name}！`);
      refreshSpeciesCounts();
    });

    stepper.append(btnMinus, countEl, btnPlus);
    row.append(meta, stepper);
    speciesListEl.appendChild(row);
    speciesRowRefs.set(s.id, { row, countEl, btnMinus });
  }
  refreshSpeciesCounts();
}

function refreshSpeciesCounts() {
  const counts = ecosystem.getSpeciesCounts();
  for (const [id, ref] of speciesRowRefs.entries()) {
    const n = counts[id] || 0;
    ref.countEl.textContent = String(n);
    ref.row.classList.toggle('present', n > 0);
    ref.btnMinus.disabled = n === 0;
  }
}

function toggleSpeciesPanel(force) {
  speciesPanelOpen = force !== undefined ? force : !speciesPanelOpen;
  speciesPanel.classList.toggle('open', speciesPanelOpen);
  btnSpecies.classList.toggle('active', speciesPanelOpen);
  if (speciesPanelOpen) refreshSpeciesCounts();
}

btnSpecies.addEventListener('click', () => toggleSpeciesPanel());
btnCloseSpecies.addEventListener('click', () => toggleSpeciesPanel(false));

presetButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = PRESETS[btn.dataset.preset];
    if (!p) return;
    habitat.setTheme(p.theme);
    btnTheme.textContent = p.theme === 'rainforest' ? '🌴 賽博雨林' : '🏜️ 霓虹荒漠';
    habitat.setLamp(p.lamp, null);
    syncLampButton();
    ecosystem.applyPreset(p.ids);
    refreshSpeciesCounts();
    showToast(p.label);
  });
});

buildSpeciesPanel();

// ---------- QR Code 手機配對 ----------
function isLocalHostname(host) {
  return host === 'localhost' || host === '127.0.0.1';
}

async function probeLocalServerInfo() {
  if (!isLocalHostname(window.location.hostname)) return null;
  try {
    const res = await fetch('/api/info', { cache: 'no-store' });
    if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
      return await res.json();
    }
  } catch {}
  return null;
}

function buildJarShareUrl() {
  if (localServerInfo && localServerInfo.lanIp && isLocalHostname(window.location.hostname)) {
    const useHttps = qrUseHttps && localServerInfo.httpsEnabled && localServerInfo.httpsPort;
    const proto = useHttps ? 'https' : 'http';
    const port = useHttps ? localServerInfo.httpsPort : localServerInfo.httpPort;
    return `${proto}://${localServerInfo.lanIp}:${port}/jar.html?room=${encodeURIComponent(roomCode)}`;
  }
  const url = new URL('./jar.html', window.location.href);
  url.search = `?room=${encodeURIComponent(roomCode)}`;
  return url.href;
}

function updateQrModal() {
  currentShareUrl = buildJarShareUrl();
  qrUrlText.textContent = currentShareUrl;

  if (localServerInfo && isLocalHostname(window.location.hostname)) {
    const useHttps = qrUseHttps && localServerInfo.httpsEnabled && localServerInfo.httpsPort;
    qrHint.innerHTML = useHttps
      ? '🏠 <strong>本機區網 HTTPS</strong>：確保手機與電腦連同一 Wi-Fi；首次開啟點「進階 → 繼續前往」即可用陀螺儀。'
      : '⚡ <strong>本機區網 HTTP</strong>：免憑證確認，支援手指拖曳傾斜倒蟲。';
    qrModeToggle.textContent = useHttps ? '切換 HTTP' : '切換 HTTPS';
    qrModeToggle.style.display = localServerInfo.httpsEnabled ? '' : 'none';
  } else if (link.transport === 'cf-ws') {
    qrHint.innerHTML = '⚡ <strong>Cloudflare Workers 全球即時連線</strong>：正式 HTTPS，iPhone / Android 掃碼就能歪手機倒活餌、噴霧與移動 UV 燈！';
    qrModeToggle.style.display = 'none';
  } else {
    qrHint.innerHTML = '🌐 <strong>GitHub Pages 純靜態 P2P</strong>：正式 HTTPS，不同 Wi-Fi 的朋友也能掃碼一起養這箱爬蟲！';
    qrModeToggle.style.display = 'none';
  }

  try {
    renderQRToCanvas(qrCanvas, currentShareUrl, { dark: '#041019', light: '#e9fbff', pixelSize: 210 });
  } catch (err) {
    console.error('QR render failed:', err);
  }
}

async function openQrModal() {
  localServerInfo = await probeLocalServerInfo();
  qrUseHttps = Boolean(localServerInfo?.httpsEnabled);
  updateQrModal();
  qrModal.classList.add('open');
}

btnQr.addEventListener('click', openQrModal);
roomPill.addEventListener('click', async () => {
  localServerInfo = await probeLocalServerInfo();
  const url = buildJarShareUrl();
  try {
    await navigator.clipboard.writeText(url);
    showToast(`📋 已複製房號 ${roomCode} 手機連結！`);
  } catch { openQrModal(); }
});
btnCopyUrl.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(currentShareUrl); showToast('📋 已複製手機連結！'); }
  catch { showToast('請手動複製上方網址'); }
});
btnNewRoom.addEventListener('click', () => {
  roomCode = generateRoomCode(4);
  try {
    sessionStorage.setItem('neon-terrarium-room', roomCode);
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomCode);
    window.history.replaceState({}, '', url.toString());
  } catch {}
  syncRoomUI();
  link.setRoom(roomCode);
  if (drawerOpen) inlineIframe.src = `./jar.html?embedded=1&room=${encodeURIComponent(roomCode)}`;
  updateQrModal();
  showToast(`🎲 已切換到新房間：${roomCode}`);
});
qrModeToggle.addEventListener('click', () => { qrUseHttps = !qrUseHttps; updateQrModal(); });
btnCloseQr.addEventListener('click', () => qrModal.classList.remove('open'));
qrModal.addEventListener('click', (e) => { if (e.target === qrModal) qrModal.classList.remove('open'); });

// 畫布滑鼠互動：點上方燈條附近可移動暖燈，左鍵放活餌，右鍵/Shift 敲玻璃
function getWorldCoords(ev) {
  const rect = canvas.getBoundingClientRect();
  let nx = (ev.clientX - rect.left) / rect.width;
  const ny = (ev.clientY - rect.top) / rect.height;
  if (viewMode === 'holo') nx = 1 - nx;
  return { x: nx * habitat.w, y: ny * habitat.h, nx };
}

canvas.addEventListener('pointerdown', (ev) => {
  const { x, y, nx } = getWorldCoords(ev);
  if (ev.button === 2 || ev.shiftKey) {
    audio.playTap();
    ecosystem.onGlassTap(x, y, 1.0);
  } else if (y < TERRARIUM_CONFIG.roofY + 26) {
    habitat.setLamp(null, nx);
  } else {
    bugs.spawn(x, 3, BUG_TYPE_ORDER[bugTypeIdx], habitat);
    audio.playDrop();
  }
});
canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

// 1:1 等比例縮放（寬屏自動展開全景雨林／荒漠，零拉伸！）
let renderScale = 1;
function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (viewMode === 'm5') {
    canvas.width = TERRARIUM_CONFIG.m5Width;
    canvas.height = TERRARIUM_CONFIG.m5Height;
    renderScale = TERRARIUM_CONFIG.m5Width / TERRARIUM_CONFIG.refWidth;
    habitat.resize(TERRARIUM_CONFIG.refWidth, TERRARIUM_CONFIG.refHeight);
  } else {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width * dpr));
    const h = Math.max(240, Math.round(rect.height * dpr));
    canvas.width = w;
    canvas.height = h;
    renderScale = Math.min(h / TERRARIUM_CONFIG.refHeight, w / 460);
    habitat.resize(w / renderScale, h / renderScale);
  }
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

let lastTime = performance.now();
let fpsAcc = 0;
let fpsFrames = 0;
let currentFps = 60;
let statTimer = 0;

function tick(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const timeSec = now / 1000;

  fpsAcc += dt;
  fpsFrames++;
  if (fpsAcc >= 0.5) {
    currentFps = Math.round(fpsFrames / fpsAcc);
    fpsAcc = 0;
    fpsFrames = 0;
  }

  habitat.update(dt, timeSec);
  bugs.update(dt, timeSec, habitat);
  ecosystem.update(dt, timeSec);

  ctx.save();
  if (viewMode === 'holo') {
    ctx.translate(canvas.width, 0);
    ctx.scale(-renderScale, renderScale);
  } else {
    ctx.scale(renderScale, renderScale);
  }

  habitat.drawBack(ctx, timeSec, viewMode === 'holo');
  bugs.draw(ctx, timeSec);
  ecosystem.draw(ctx, timeSec);
  habitat.drawFront(ctx);
  ctx.restore();

  statTimer += dt;
  if (statTimer >= 0.4) {
    statTimer = 0;
    const st = ecosystem.getStats();
    envBadge.textContent = `🌡️ ${st.tempC.toFixed(1)}°C · 💧 ${Math.round(st.humidity)}%`;
    statsLine.textContent = `${currentFps} FPS · 爬蟲 ${st.creatures} · 蛻變 ${st.mutatedCount} · 活餌 ${st.bugCount} · 捕食 ${st.totalEaten}`;
    if (speciesPanelOpen) refreshSpeciesCounts();
  }

  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
