// 三環境自適應即時連線層（獨立給 terrarium 使用）：
// 1. BroadcastChannel       -> 同機內嵌 3D 道具箱
// 2. Cloudflare Workers DO  -> 原生 WebSocket (/ws)
// 3. GitHub Pages 純靜態    -> WebRTC P2P (PeerJS)
// 4. 本機 python3 server.py -> 區網 SSE (/api/events)

import { sanitizeRoomCode, tankPeerId } from './protocol.js';

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const HIGH_FREQ_TYPES = new Set(['lure', 'scritch', 'flashlight', 'brush', 'finger', 'perch', 'tilt']);
const THROTTLE_MS = 50;

export class TerrariumLink {
  constructor(role, options = {}) {
    this.role = role; // 'tank' | 'jar'
    this.room = sanitizeRoomCode(options.room || '');
    this.embedded = Boolean(options.embedded);
    this.clientId = `${role}-${Math.random().toString(36).slice(2, 8)}`;

    this.listeners = new Map();
    this.seenIds = new Set();

    this.transport = 'local';
    this.wsConnected = false;
    this.wsPeers = { tanks: 0, jars: 0 };
    this.serverConnected = false;
    this.ssePeers = { tanks: 0, jars: 0 };
    this.localPeers = new Set();
    this.p2pReady = false;
    this.p2pState = 'idle';
    this.p2pError = '';

    this.bc = null;
    this.ws = null;
    this.es = null;
    this.peer = null;
    this.tankConns = new Set();
    this.jarConn = null;
    this._reconnectTimer = null;
    this._wsPingTimer = null;
    this._throttleState = new Map();

    this._initBroadcastChannel();
    if (!this.embedded) {
      this._bootstrapRemoteTransport();
    }
  }

  setRoom(newRoom) {
    const clean = sanitizeRoomCode(newRoom);
    if (!clean || clean === this.room) return;
    this.room = clean;
    this._teardownAllRemote();
    if (this.bc) {
      try { this.bc.close(); } catch {}
      this.bc = null;
    }
    this.localPeers.clear();
    this._initBroadcastChannel();
    if (!this.embedded) this._bootstrapRemoteTransport();
    this._emitPresence();
  }

  on(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
    return () => this.listeners.get(type)?.delete(fn);
  }

  _emit(type, payload, meta = {}) {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const fn of set) {
      try { fn(payload, meta); } catch (err) { console.error('[TerrariumLink]', err); }
    }
  }

  _markSeen(id) {
    if (!id) return false;
    if (this.seenIds.has(id)) return true;
    this.seenIds.add(id);
    if (this.seenIds.size > 400) {
      this.seenIds.delete(this.seenIds.values().next().value);
    }
    return false;
  }

  async _bootstrapRemoteTransport() {
    if (window.location.protocol === 'file:') return;

    try {
      const cfRes = await fetch('/api/cf-info', { cache: 'no-store' });
      if (cfRes.ok && (cfRes.headers.get('content-type') || '').includes('application/json')) {
        const data = await cfRes.json();
        if (data?.mode === 'cloudflare-ws') {
          this.transport = 'cf-ws';
          if (this.room) this._initCloudflareWS();
          this._emitPresence();
          return;
        }
      }
    } catch {}

    const host = window.location.hostname;
    const isLikelyLocal =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      /^192\.168\./.test(host) ||
      /^10\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host);

    if (isLikelyLocal) {
      try {
        const res = await fetch('/api/info', { cache: 'no-store' });
        if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          this.transport = 'sse';
          this._initSSE();
          if (this.room) this._initPeerP2P();
          return;
        }
      } catch {}
    }

    this.transport = 'p2p';
    if (this.room) this._initPeerP2P();
    this._emitPresence();
  }

  _initBroadcastChannel() {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      const chName = this.room ? `terrarium-${this.room}` : 'terrarium-default';
      this.bc = new BroadcastChannel(chName);
      this.bc.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.senderId === this.clientId) return;
        if (msg.type === '_bc_hello') {
          if (msg.fromRole !== this.role) {
            this.localPeers.add(msg.senderId);
            this._emitPresence();
            if (!msg.isReply) {
              this.bc.postMessage({ type: '_bc_hello', senderId: this.clientId, fromRole: this.role, isReply: true });
            }
          }
          return;
        }
        if (msg.type === '_bc_bye') {
          this.localPeers.delete(msg.senderId);
          this._emitPresence();
          return;
        }
        if (msg.to !== this.role && msg.to !== 'all') return;
        if (this._markSeen(msg.id)) return;
        this._emit(msg.type, msg.payload, { via: 'local', from: msg.from });
      };
      this.bc.postMessage({ type: '_bc_hello', senderId: this.clientId, fromRole: this.role, isReply: false });
      window.addEventListener('beforeunload', () => {
        try { this.bc?.postMessage({ type: '_bc_bye', senderId: this.clientId }); } catch {}
      });
    } catch {
      this.bc = null;
    }
  }

  _initCloudflareWS() {
    this._teardownWS();
    if (!this.room) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws?room=${encodeURIComponent(this.room)}&role=${encodeURIComponent(this.role)}`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.wsConnected = true;
      this._emitPresence();
      clearInterval(this._wsPingTimer);
      this._wsPingTimer = setInterval(() => {
        if (this.ws === ws && ws.readyState === WebSocket.OPEN) {
          try { ws.send('ping'); } catch {}
        }
      }, 25000);
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      if (ev.data === 'pong') return;
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.type === '_pong') return;
      if (msg.type === 'presence') {
        this.wsPeers = msg.payload || { tanks: 0, jars: 0 };
        this._emitPresence();
        return;
      }
      if (msg.payload?.senderId === this.clientId) return;
      if (this._markSeen(msg.id || msg.payload?._msgId)) return;
      this._emit(msg.type, msg.payload || {}, { via: 'cf-ws', from: msg.from });
    };

    const onClose = () => {
      if (this.ws !== ws) return;
      this.wsConnected = false;
      this.wsPeers = { tanks: 0, jars: 0 };
      clearInterval(this._wsPingTimer);
      this._emitPresence();
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = setTimeout(() => {
        if (this.transport === 'cf-ws' && this.room) this._initCloudflareWS();
      }, 2000);
    };
    ws.onclose = onClose;
    ws.onerror = () => { try { ws.close(); } catch {} };
  }

  _teardownWS() {
    clearInterval(this._wsPingTimer);
    clearTimeout(this._reconnectTimer);
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      try { old.close(); } catch {}
    }
    this.wsConnected = false;
    this.wsPeers = { tanks: 0, jars: 0 };
  }

  _initPeerP2P() {
    if (typeof window.Peer !== 'function' || !this.room) {
      this.p2pState = 'idle';
      this._emitPresence();
      return;
    }
    this._teardownPeer();
    this.p2pState = 'connecting';
    this.p2pError = '';
    this._emitPresence();

    const peerOpts = { debug: 0, config: { iceServers: ICE_SERVERS } };
    const peerId = this.role === 'tank' ? tankPeerId(this.room) : undefined;
    const peer = peerId ? new window.Peer(peerId, peerOpts) : new window.Peer(peerOpts);
    this.peer = peer;

    peer.on('open', () => {
      if (this.peer !== peer) return;
      this.p2pReady = true;
      this.p2pState = 'ready';
      this._emitPresence();
      if (this.role === 'jar') this._connectJarToTank();
    });

    if (this.role === 'tank') {
      peer.on('connection', (conn) => {
        if (this.peer !== peer) return;
        this._attachTankConn(conn);
      });
    }

    peer.on('disconnected', () => {
      if (this.peer !== peer) return;
      this.p2pReady = false;
      this._emitPresence();
      setTimeout(() => {
        if (this.peer === peer && !peer.destroyed) { try { peer.reconnect(); } catch {} }
      }, 2000);
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      this.p2pError = err?.type || 'error';
      if (err?.type === 'peer-unavailable' && this.role === 'jar') {
        this.p2pState = 'connecting';
        this._scheduleJarReconnect();
      } else {
        this.p2pState = 'error';
        if (this.role === 'jar') this._scheduleJarReconnect();
      }
      this._emitPresence();
    });
  }

  _attachTankConn(conn) {
    const onOpen = () => {
      this.tankConns.add(conn);
      this.p2pState = 'connected';
      this._emitPresence();
      try { conn.send({ type: '_p2p_welcome', room: this.room, jars: this.tankConns.size }); } catch {}
    };
    if (conn.open) onOpen();
    else conn.on('open', onOpen);

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (this._markSeen(msg.id)) return;
      this._emit(msg.type, msg.payload || {}, { via: 'p2p', from: msg.from || 'jar' });
    });

    const onClose = () => {
      this.tankConns.delete(conn);
      this.p2pState = this.tankConns.size > 0 ? 'connected' : 'ready';
      this._emitPresence();
    };
    conn.on('close', onClose);
    conn.on('error', onClose);
  }

  _connectJarToTank() {
    if (!this.peer || this.peer.destroyed || !this.room) return;
    clearTimeout(this._reconnectTimer);
    if (this.jarConn) { try { this.jarConn.close(); } catch {} this.jarConn = null; }

    const conn = this.peer.connect(tankPeerId(this.room), { reliable: true });
    this.jarConn = conn;
    this.p2pState = 'connecting';
    this._emitPresence();

    const openTimeout = setTimeout(() => {
      if (this.jarConn === conn && !conn.open) {
        try { conn.close(); } catch {}
        this._scheduleJarReconnect();
      }
    }, 6000);

    conn.on('open', () => {
      clearTimeout(openTimeout);
      if (this.jarConn !== conn) return;
      this.p2pState = 'connected';
      this._emitPresence();
    });

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === '_p2p_welcome') { this.p2pState = 'connected'; this._emitPresence(); return; }
      if (this._markSeen(msg.id)) return;
      this._emit(msg.type, msg.payload || {}, { via: 'p2p', from: msg.from || 'tank' });
    });

    const onClose = () => {
      clearTimeout(openTimeout);
      if (this.jarConn !== conn) return;
      this.jarConn = null;
      this.p2pState = 'connecting';
      this._emitPresence();
      this._scheduleJarReconnect();
    };
    conn.on('close', onClose);
    conn.on('error', onClose);
  }

  _scheduleJarReconnect() {
    clearTimeout(this._reconnectTimer);
    this._reconnectTimer = setTimeout(() => {
      if (this.role === 'jar' && this.peer && !this.peer.destroyed && !this.jarConn?.open) {
        this._connectJarToTank();
      }
    }, 2500);
  }

  _teardownPeer() {
    clearTimeout(this._reconnectTimer);
    if (this.jarConn) { try { this.jarConn.close(); } catch {} this.jarConn = null; }
    for (const c of this.tankConns) { try { c.close(); } catch {} }
    this.tankConns.clear();
    if (this.peer) { try { this.peer.destroy(); } catch {} this.peer = null; }
    this.p2pReady = false;
    this.p2pState = 'idle';
  }

  _initSSE() {
    const url = `/api/events?role=${encodeURIComponent(this.role)}&room=${encodeURIComponent(this.room || 'default')}`;
    try {
      const es = new EventSource(url);
      this.es = es;
      es.onopen = () => { this.serverConnected = true; this._emitPresence(); };
      es.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (msg.type === 'presence') { this.ssePeers = msg.payload || { tanks: 0, jars: 0 }; this._emitPresence(); return; }
        if (msg.payload?.senderId === this.clientId) return;
        if (this._markSeen(msg.payload?._msgId)) return;
        this._emit(msg.type, msg.payload, { via: 'sse', from: msg.from });
      };
      es.onerror = () => { this.serverConnected = false; this._emitPresence(); };
    } catch { this.serverConnected = false; }
  }

  _teardownSSE() {
    if (this.es) { try { this.es.close(); } catch {} this.es = null; }
    this.serverConnected = false;
    this.ssePeers = { tanks: 0, jars: 0 };
  }

  _clearThrottleTimers() {
    for (const state of this._throttleState.values()) {
      if (state.timer) clearTimeout(state.timer);
      state.timer = null;
      state.pending = null;
    }
  }

  _teardownAllRemote() {
    this._clearThrottleTimers();
    this._teardownWS();
    this._teardownPeer();
    this._teardownSSE();
  }

  _emitPresence() {
    const wsOther = this.role === 'tank' ? this.wsPeers.jars : this.wsPeers.tanks;
    const p2pOther = this.role === 'tank' ? this.tankConns.size : (this.jarConn?.open ? 1 : 0);
    const sseOther = this.role === 'tank' ? this.ssePeers.jars : this.ssePeers.tanks;
    const remoteCount = Math.max(wsOther, p2pOther, sseOther);
    const totalOther = Math.max(remoteCount, this.localPeers.size);

    this._emit('presence', {
      room: this.room,
      transport: this.transport,
      wsConnected: this.wsConnected,
      serverConnected: this.serverConnected,
      p2pReady: this.p2pReady,
      p2pState: this.p2pState,
      remoteCount,
      hasRemotePeer: totalOther > 0,
      hasLocalPeer: this.localPeers.size > 0,
    });
  }

  send(type, payload = {}, to = null) {
    const target = to || (this.role === 'jar' ? 'tank' : 'jar');
    if (HIGH_FREQ_TYPES.has(type)) {
      const key = `${type}:${target}`;
      let state = this._throttleState.get(key);
      if (!state) {
        state = { lastSent: 0, timer: null, pending: null };
        this._throttleState.set(key, state);
      }

      if (payload?.active === false) {
        if (state.timer) {
          clearTimeout(state.timer);
          state.timer = null;
        }
        state.pending = null;
        state.lastSent = Date.now();
        this._sendNow(type, payload, target);
        return;
      }

      const now = Date.now();
      const elapsed = now - state.lastSent;
      if (elapsed >= THROTTLE_MS) {
        if (state.timer) {
          clearTimeout(state.timer);
          state.timer = null;
        }
        state.pending = null;
        state.lastSent = now;
        this._sendNow(type, payload, target);
      } else {
        state.pending = { type, payload, target };
        if (!state.timer) {
          state.timer = setTimeout(() => {
            state.timer = null;
            const p = state.pending;
            state.pending = null;
            if (p) {
              state.lastSent = Date.now();
              this._sendNow(p.type, p.payload, p.target);
            }
          }, THROTTLE_MS - elapsed);
        }
      }
      return;
    }

    this._sendNow(type, payload, target);
  }

  _sendNow(type, payload = {}, target) {
    const msgId = `${this.clientId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const enrichedPayload = { ...payload, senderId: this.clientId, _msgId: msgId };
    const envelope = { id: msgId, from: this.role, senderId: this.clientId, to: target, type, payload: enrichedPayload };

    if (this.bc) { try { this.bc.postMessage(envelope); } catch {} }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try { this.ws.send(JSON.stringify(envelope)); } catch {}
    }
    if (this.role === 'jar' && this.jarConn?.open) {
      try { this.jarConn.send(envelope); } catch {}
    } else if (this.role === 'tank' && this.tankConns.size > 0) {
      for (const conn of this.tankConns) {
        if (conn.open) { try { conn.send(envelope); } catch {} }
      }
    }
    if (this.serverConnected) {
      fetch('/api/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ room: this.room || 'default', from: this.role, to: target, type, payload: enrichedPayload }),
        keepalive: true,
      }).catch(() => {});
    }
  }
}
