// 中英文雙語切換引擎（Terrarium）— 支援自動翻譯動態 DOM、3D 罐標籤與跨 iframe 即時同步

const STORAGE_KEY = 'pet-ecosystem-lang';
const origTextMap = new WeakMap();
const origAttrMap = new WeakMap();
const appliedTextMap = new WeakMap();

const EXACT_MAP = {
  '爬蟲生態箱 · Terrarium': 'Reptile Terrarium',
  '3D 微光活餌道具箱 · 3D Bug Jar': '3D Bug Jar · Terrarium',
  '全景爬蟲箱': 'Widescreen',
  '迷你畫框 (4:3)': 'Mini Frame (4:3)',
  '分光稜鏡鏡像': 'Holo Mirror',
  '初始化中…': 'Connecting…',
  '單機模式（點上方放活餌）': 'Solo Mode (Click inside to feed)',
  'Cloudflare 房間就緒 · 掃碼即連': 'CF Room Ready · Scan QR',
  'P2P 房間就緒 · 掃碼即連': 'P2P Room Ready · Scan QR',
  '區網待命 · 掃碼即連': 'LAN Standby · Scan QR',
  '3D 內嵌箱已連線': 'Inline 3D Box Connected',
  '🪲 內嵌 3D 道具箱': '🪲 3D Toolbox',
  '📱 手機掃碼': '📱 Phone QR',
  '🦎 爬蟲選擇': '🦎 Species',
  '🌴 賽博雨林': '🌴 Rainforest',
  '🏜️ 星光荒漠': '🏜️ Desert',
  '☀️ UVB 暖燈': '☀️ UVB Lamp',
  '🔮 UV 紫光燈': '🔮 UV Light',
  '💦 噴霧加濕': '💦 Mist Spray',
  '🪲 杜比亞蟑螂': '🪲 Dubia Roach',
  '🔇 音效：關': '🔇 Sound: Off',
  '🔊 音效：開': '🔊 Sound: On',
  '60 FPS · 準備就緒': '60 FPS · Ready',
  '點頂部移動燈具 · 點箱內投放活餌': 'Click top to move lamp · Click inside to drop feeders',
  '🦎 自訂爬蟲陣容（最多 12 隻）': '🦎 Customize Reptiles (Max 12)',
  '🌴 雨林奇觀': '🌴 Rainforest',
  '🏜️ 星光荒漠': '🏜️ Desert',
  '🦎 變色龍軍團': '🦎 Chameleons',
  '🔮 UV 暗夜蠍派對': '🔮 UV Scorpions',
  '🦗 3D 活餌罐／噴霧／UV 燈（免手機試玩）': '🪲 3D Bug Jar / Mist / UV Lamp',
  '掃描 QR Code 把手機變成 3D 活餌蟲罐、噴霧瓶與 UV 紫光燈，支援多支手機同樂！': 'Scan the QR code to turn your phone into a 3D Bug Jar, Mist Sprayer & UV Lamp!',
  '📋 複製手機連結': '📋 Copy Phone Link',
  '🎲 換新房號': '🎲 New Room',
  '切換模式': 'Switch Mode',
  '切換 HTTPS': 'Switch HTTPS',
  '切換 HTTP': 'Switch HTTP',
  '載入中…': 'Loading…',
  '🧭 啟用陀螺儀': '🧭 Enable Gyro',
  '🧭 陀螺儀運作中': '🧭 Gyro Active',
  '輸入爬蟲箱 4 碼房號': 'Enter 4-char Room Code',
  '連線': 'Join',
  '開爬蟲箱 →': 'Open Terrarium →',
  '按壓噴出微光水霧': 'Press to Spray Mist',
  '提升濕度，讓樹蛙興奮鳴叫彈跳！': 'Boosts humidity and excites tree frogs!',
  '☀️ 目前：UVB 曬背暖燈': '☀️ Active: UVB Basking Lamp',
  '🔮 目前：UV 紫光（照蠍子發螢光！）': '🔮 Active: UV Blacklight (Glows Scorpions!)',
  '👈 左右滑動移動燈光位置 👉': '👈 Slide left / right to move lamp 👉',
  '暖燈吸引鬆獅蜥曬背 · 紫光讓帝王蠍發螢光': 'UVB attracts bearded dragons · UV makes scorpions glow',
  '歪斜手機或左右拖曳罐子倒活餌（立起自動補滿）': 'Tilt phone or drag jar to pour feeders (upright to refill)',
  '◀ 左倒': '◀ Left',
  '右倒 ▶': 'Right ▶',
  '🪲 杜比亞': '🪲 Dubia',
  '🦗 草蜢': '🦗 Locust',
  '🦋 夜蛾': '🦋 Moth',
  '🍯 琥珀蜜': '🍯 Amber',
  '☢️ 輻射蟲': '☢️ Rad Bug',
  '🪲 活餌罐': '🪲 Bug Jar',
  '💦 噴霧瓶': '💦 Mister',
  '🔦 暖/UV燈': '🔦 Lamp/UV',
  '連線中…': 'Connecting…',
  '歪斜手機把活餌倒進箱裡': 'Tilt phone to pour feeders',
  '拖曳或拉滑桿倒活餌': 'Drag or slide to pour feeders',
  '歪手機把活餌倒進去': 'Tilt phone to drop feeders',
  '歪斜或拖曳測試物理': 'Tilt or drag to test physics',
  '○ 尚未配對房號': '○ No Room Paired',
  '請在上方輸入 4 碼房號': 'Enter 4-char room code above',
  '○ 離線試玩': '○ Offline Demo',
  '請確認電腦已開爬蟲箱': 'Make sure terrarium is open on PC',
  '請確認電腦已開啟同房號爬蟲箱': 'Ensure PC terrarium uses same room code',
  '杜比亞蟑螂': 'Dubia Roach',
  '跳躍草蜢': 'Jumping Locust',
  '趨光夜蛾': 'Light Moth',
  '琥珀蜜露': 'Amber Jelly',
  '輻射甲蟲': 'Rad Beetle',
  '杜比亞': 'Dubia',
  '草蜢': 'Locust',
  '夜蛾': 'Moth',
  '琥珀蜜': 'Amber',
  '輻射蟲': 'Rad Bug',
  '賽博變色龍': 'Chameleon',
  '流光青蛇': 'Green Snake',
  '豹紋守宮': 'Leopard Gecko',
  '賽博鬆獅蜥': 'Bearded Dragon',
  '螢光紅眼樹蛙': 'Red-Eyed Frog',
  '星紋陸龜': 'Star Tortoise',
  '賽博帝王蠍': 'Emperor Scorpion',
  '樹棲·彈舌': 'Arboreal',
  '大型·蜿蜒': 'Slither',
  '爬壁·微笑': 'Wall Climb',
  '曬背·炸鬍': 'Basking',
  '喜濕·彈跳': 'Humidity',
  '慢活·縮殼': 'Shell Tuck',
  'UV發螢光': 'UV Glow',
  '關閉': 'Close',
  '點擊複製手機道具箱連結': 'Click to copy phone link',
  '活餌存量': 'Feeder level',
  '傾斜角度': 'Tilt angle',
  'Cloudflare Workers 全球即時連線': 'Cloudflare Workers Live Relay',
  'GitHub Pages 純靜態 P2P': 'GitHub Pages Static P2P',
  '本機區網 HTTPS': 'Local LAN HTTPS',
  '本機區網 HTTP': 'Local LAN HTTP',
  '：正式 HTTPS，iPhone / Android 掃碼就能歪手機倒活餌、噴霧與移動 UV 燈！': ': Trusted HTTPS — scan to tilt & drop feeders, mist, and move the UV lamp!',
  '：正式 HTTPS，不同 Wi-Fi 的朋友也能掃碼一起養這箱爬蟲！': ': Trusted HTTPS — friends on any network can scan and care for this terrarium together!',
  '：確保手機與電腦連同一 Wi-Fi；首次開啟點「進階 → 繼續前往」即可用陀螺儀。': ': Connect phone & PC to same Wi-Fi; tap Advanced → Proceed on first open to enable gyro.',
  '：免憑證確認，支援手指拖曳傾斜倒蟲。': ': No cert prompt; supports touch-drag pouring.',
};

const PHRASE_RULES = [
  [/^房號\s+(.+)$/, 'Room $1'],
  [/^📱 手機掃碼養爬 · 房號\s*/, '📱 Scan QR · Room '],
  [/^● 已連線\s+房號\s+(.+)$/, '● Connected Room $1'],
  [/^● 已連線\s+(.+)$/, '● Connected $1'],
  [/^○ 尋找\s+房號\s+(.+)…$/, '○ Finding Room $1…'],
  [/^○ 連線房號\s+(.+)…$/, '○ Joining Room $1…'],
  [/手機道具箱已連線 ×(\d+) \((.+)\)/, 'Phone Box Connected ×$1 ($2)'],
  [/CF 全球即時/, 'CF Live'],
  [/區網/, 'LAN'],
  [/爬蟲 (\d+) · 蛻變 (\d+) · 活餌 (\d+) · 捕食 (\d+)/, 'Reptiles $1 · Molts $2 · Feeders $3 · Eaten $4'],
  [/已切換活餌：/, 'Feeder: '],
  [/特製補劑：/, 'Supplement: '],
  [/（吃了觸發蛻皮進化！）/, ' (triggers molt evolution!)'],
  [/放入了一隻 (.+)！/, 'Added $1!'],
  [/已切換到新房間：/, 'Switched to room: '],
  [/已複製手機連結！/, 'Phone link copied!'],
  [/已複製房號 (\S+) 手機連結！/, 'Room $1 link copied!'],
  [/已切換：賽博雨林苔蘚生態箱/, 'Theme: Rainforest Moss Habitat'],
  [/已切換：星光荒漠廢土生態箱/, 'Theme: Starlight Desert Habitat'],
  [/UVB 曬背暖燈開啟！鬆獅蜥會爬過來曬背/, 'UVB Lamp On! Bearded dragons come to bask'],
  [/UV 紫光燈開啟！帝王蠍在光下會發毒液青螢光/, 'UV Light On! Scorpions glow cyan under UV'],
  [/嘶—— 噴霧加濕！樹蛙興奮彈跳了/, 'Pssht— Misting! Tree frogs hop excitedly'],
  [/噴出微光水霧！濕度上升中/, 'Misting! Humidity rising'],
  [/已切換 UV 紫光燈！/, 'Switched to UV Blacklight!'],
  [/已切換 UVB 暖燈！/, 'Switched to UVB Lamp!'],
  [/翠玉蛻皮/, 'Jade Molt'],
  [/生物螢光/, 'Bioluminescent'],
  [/蛻皮進化：/, ' Molt Evolution: '],
  [/蛻變爬蟲孵化了【(.+)】！/, 'Hatched baby reptile: [$1]!'],
  [/孵化變異寶寶：/, 'Hatched baby: '],
  [/彈舌秒殺/, ' tongue-snapped'],
  [/飛撲捕食/, ' pounced'],
  [/咬住獵物/, ' chomped'],
  [/捕食/, ' ate'],
  [/杜比亞蟑螂/g, 'Dubia Roach'],
  [/跳躍草蜢/g, 'Jumping Locust'],
  [/趨光夜蛾/g, 'Light Moth'],
  [/琥珀蜜露/g, 'Amber Jelly'],
  [/輻射甲蟲/g, 'Rad Beetle'],
  [/賽博變色龍/g, 'Chameleon'],
  [/流光青蛇/g, 'Green Snake'],
  [/豹紋守宮/g, 'Leopard Gecko'],
  [/賽博鬆獅蜥/g, 'Bearded Dragon'],
  [/螢光紅眼樹蛙/g, 'Red-Eyed Frog'],
  [/星紋陸龜/g, 'Star Tortoise'],
  [/賽博帝王蠍/g, 'Emperor Scorpion'],
  [/寶寶/g, ' Baby'],
];

let currentLang = detectInitialLang();
let isApplying = false;
let observer = null;

function detectInitialLang() {
  try {
    const p = new URLSearchParams(window.location.search).get('lang');
    if (p === 'en' || p === 'zh') {
      localStorage.setItem(STORAGE_KEY, p);
      return p;
    }
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'zh') return saved;
  } catch {}
  return 'zh';
}

export function getLang() {
  return currentLang;
}

export function translateText(raw) {
  if (currentLang === 'zh' || !raw) return raw;
  const trimmed = raw.trim();
  if (!trimmed) return raw;
  if (EXACT_MAP[trimmed]) return raw.replace(trimmed, EXACT_MAP[trimmed]);
  let out = raw;
  for (const [re, rep] of PHRASE_RULES) {
    out = out.replace(re, rep);
  }
  return out;
}

function isInsideSkipped(node) {
  let el = node.nodeType === 1 ? node : node.parentElement;
  while (el) {
    if (el.dataset?.noI18n === '1' || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return true;
    el = el.parentElement;
  }
  return false;
}

function applyNode(node) {
  if (isInsideSkipped(node)) return;
  if (node.nodeType === 3) {
    const val = node.nodeValue;
    if (!val || !val.trim()) return;
    if (!origTextMap.has(node)) origTextMap.set(node, val);
    const base = origTextMap.get(node);
    const target = currentLang === 'en' ? translateText(base) : base;
    if (node.nodeValue !== target) {
      node.nodeValue = target;
      appliedTextMap.set(node, target);
    }
  } else if (node.nodeType === 1) {
    for (const attr of ['placeholder', 'title']) {
      if (node.hasAttribute(attr)) {
        let store = origAttrMap.get(node);
        if (!store) { store = {}; origAttrMap.set(node, store); }
        if (!(attr in store)) store[attr] = node.getAttribute(attr);
        const base = store[attr];
        const target = currentLang === 'en' ? translateText(base) : base;
        if (node.getAttribute(attr) !== target) node.setAttribute(attr, target);
      }
    }
    for (const child of node.childNodes) applyNode(child);
  }
}

let origDocTitle = '';
function applyAll() {
  isApplying = true;
  try {
    if (!origDocTitle) origDocTitle = document.title;
    document.title = currentLang === 'en' ? translateText(origDocTitle) : origDocTitle;
    document.documentElement.lang = currentLang === 'en' ? 'en' : 'zh-Hant';
    if (document.body) applyNode(document.body);
    const btn = document.getElementById('btn-lang');
    if (btn) btn.textContent = currentLang === 'zh' ? '🌐 EN' : '🌐 中文';
  } finally {
    // 清除本次翻譯自己觸發的 Mutation 記錄，避免異步回呼覆寫原本的中文快取！
    if (observer) observer.takeRecords();
    isApplying = false;
  }
}

export function setLang(lang, broadcast = true) {
  const next = lang === 'en' ? 'en' : 'zh';
  currentLang = next;
  try { localStorage.setItem(STORAGE_KEY, next); } catch {}
  applyAll();
  window.dispatchEvent(new CustomEvent('i18n:change', { detail: { lang: next } }));
  if (broadcast) {
    document.querySelectorAll('iframe').forEach((f) => {
      try { f.contentWindow?.postMessage({ type: 'set-lang', lang: next }, '*'); } catch {}
    });
  }
}

export function toggleLang() {
  setLang(currentLang === 'zh' ? 'en' : 'zh');
}

export function initI18n() {
  const btn = document.getElementById('btn-lang');
  if (btn) {
    btn.dataset.noI18n = '1';
    btn.addEventListener('click', () => toggleLang());
  }

  applyAll();

  if (!observer && document.body) {
    observer = new MutationObserver((mutations) => {
      if (isApplying) return;
      isApplying = true;
      try {
        for (const m of mutations) {
          if (m.type === 'characterData') {
            if (!isInsideSkipped(m.target)) {
              const cur = m.target.nodeValue;
              // 忽略由本模組寫入的翻譯字串，只在應用程式寫入新中文時更新原文快取
              if (appliedTextMap.get(m.target) === cur) continue;
              origTextMap.set(m.target, cur);
              if (currentLang === 'en') applyNode(m.target);
            }
          } else if (m.type === 'childList') {
            for (const n of m.addedNodes) {
              if (!isInsideSkipped(n)) {
                if (n.nodeType === 3) {
                  if (appliedTextMap.get(n) !== n.nodeValue) origTextMap.set(n, n.nodeValue);
                }
                if (currentLang === 'en') applyNode(n);
              }
            }
          }
        }
      } finally {
        observer.takeRecords();
        isApplying = false;
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  window.addEventListener('message', (ev) => {
    if (ev.data?.type === 'set-lang' && (ev.data.lang === 'en' || ev.data.lang === 'zh')) {
      if (ev.data.lang !== currentLang) setLang(ev.data.lang, false);
    }
  });

  window.addEventListener('storage', (ev) => {
    if (ev.key === STORAGE_KEY && (ev.newValue === 'en' || ev.newValue === 'zh')) {
      if (ev.newValue !== currentLang) setLang(ev.newValue, false);
    }
  });
}
