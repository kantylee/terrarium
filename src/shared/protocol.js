// 霓虹爬蟲箱跨裝置通訊協議 + 房間碼管理（獨立於魚缸命名空間）

export const MSG_TYPE = {
  FEED: 'feed',         // 手機 -> 箱：倒出活餌／基因蟲 { count, angleDeg, bugType }
  MIST: 'mist',         // 手機 -> 箱：噴霧加濕 { xNorm, strength }
  LAMP: 'lamp',         // 手機 -> 箱：移動曬背燈或切換 UV 紫光 { active, xNorm, mode: 'warm' | 'uv' }
  TAP: 'tap',           // 手機 -> 箱：敲擊玻璃 { xNorm, yNorm, strength }
  EATEN: 'eaten',       // 箱 -> 手機：爬蟲捕食成功 { species, method, totalEaten }
  SPOOK: 'spook',       // 箱 -> 手機：鬆獅蜥炸鬍鬚／星龜縮殼 { species, action }
  MUTATE: 'mutate',     // 箱 -> 手機：霓虹蛻皮進化 { species, mutation, label }
  HATCH: 'hatch',       // 箱 -> 手機：孵化變異小爬蟲寶寶 { species, mutation }
  PRESENCE: 'presence', // 雙端在線狀態同步
};

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function sanitizeRoomCode(raw) {
  if (!raw) return '';
  return String(raw).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function generateRoomCode(len = 4) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return out;
}

export function getOrCreateRoomCode(role) {
  const url = new URL(window.location.href);
  let room = sanitizeRoomCode(url.searchParams.get('room'));

  if (!room && role === 'tank') {
    try {
      room = sanitizeRoomCode(sessionStorage.getItem('neon-terrarium-room'));
    } catch {}
    if (!room) room = generateRoomCode(4);
    try {
      sessionStorage.setItem('neon-terrarium-room', room);
    } catch {}
    url.searchParams.set('room', room);
    try {
      window.history.replaceState({}, '', url.toString());
    } catch {}
  }

  return room;
}

export function tankPeerId(room) {
  return `neon-terrarium-v1-tank-${sanitizeRoomCode(room).toLowerCase()}`;
}

export function angleToDropXNorm(angleDeg) {
  const rad = (Math.max(-85, Math.min(85, angleDeg)) * Math.PI) / 180;
  return Math.max(0.10, Math.min(0.90, 0.5 + Math.sin(rad) * 0.36));
}
