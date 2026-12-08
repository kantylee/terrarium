// Cloudflare Worker + Durable Object (WebSocket Hibernation API) — Terrarium
// 每個爬蟲箱房間對應獨立的 TerrariumRoom Durable Object，支援多支手機即時倒活餌、噴霧、調 UV 燈與雙向回饋

import { DurableObject } from "cloudflare:workers";

const MAX_SOCKETS_PER_ROOM = 16;
const MAX_MESSAGE_BYTES = 4096;
const HIGH_FREQ_TYPES = new Set(["lure", "scritch", "flashlight", "brush", "finger", "perch", "tilt"]);
const HIGH_FREQ_MIN_INTERVAL_MS = 45;
const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const ALARM_INTERVAL_MS = 15 * 60 * 1000;

function sanitizeRoom(raw) {
  const clean = String(raw || "DEFAULT").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  return clean || "DEFAULT";
}

export class TerrariumRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this._lastHighFreqAt = new WeakMap();
    if (typeof WebSocketRequestResponsePair === "function" && typeof this.ctx.setWebSocketAutoResponse === "function") {
      this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    }
  }

  async _ensureCleanupAlarm() {
    if (!this.ctx.storage?.getAlarm || !this.ctx.storage?.setAlarm) return;
    const existing = await this.ctx.storage.getAlarm();
    if (existing == null) {
      await this.ctx.storage.setAlarm(Date.now() + ALARM_INTERVAL_MS);
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    const upgradeHeader = request.headers.get("Upgrade");
    if (!upgradeHeader || upgradeHeader.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    if (this.ctx.getWebSockets().length >= MAX_SOCKETS_PER_ROOM) {
      return new Response("Room full", { status: 503 });
    }

    const role = url.searchParams.get("role") === "jar" ? "jar" : "tank";
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server, [role]);
    if (typeof server.serializeAttachment === "function") {
      server.serializeAttachment({ role, lastActive: Date.now() });
    }
    await this._ensureCleanupAlarm();
    this._broadcastPresence();

    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, message) {
    if (typeof message !== "string" || message.length > MAX_MESSAGE_BYTES) return;

    if (message === "ping") {
      try { ws.send("pong"); } catch {}
      return;
    }

    let msg;
    try { msg = JSON.parse(message); } catch { return; }

    if (msg.type === "_ping") {
      try { ws.send(JSON.stringify({ type: "_pong" })); } catch {}
      return;
    }

    const now = Date.now();
    const tags = this.ctx.getTags(ws);
    const senderRole = tags.includes("jar") ? "jar" : "tank";

    if (typeof ws.deserializeAttachment === "function" && typeof ws.serializeAttachment === "function") {
      const att = ws.deserializeAttachment() || {};
      if (!att.lastActive || now - att.lastActive > 60_000) {
        ws.serializeAttachment({ role: senderRole, lastActive: now });
      }
    }

    if (HIGH_FREQ_TYPES.has(msg.type) && msg.payload?.active !== false) {
      const lastAt = this._lastHighFreqAt.get(ws) || 0;
      if (now - lastAt < HIGH_FREQ_MIN_INTERVAL_MS) {
        return;
      }
      this._lastHighFreqAt.set(ws, now);
    }

    const target = msg.to === "all" ? "all" : (msg.to || (senderRole === "jar" ? "tank" : "jar"));
    const serialized = JSON.stringify({
      id: msg.id,
      from: senderRole,
      type: msg.type,
      payload: msg.payload || {},
      ts: now,
    });

    const targets = target === "all"
      ? this.ctx.getWebSockets()
      : this.ctx.getWebSockets(target);

    for (const sock of targets) {
      if (sock === ws) continue;
      try { sock.send(serialized); } catch {}
    }
  }

  webSocketClose(ws, code, reason) {
    try { ws.close(code, reason); } catch {}
    this._broadcastPresence();
  }

  webSocketError(ws) {
    try { ws.close(1011, "WebSocket error"); } catch {}
    this._broadcastPresence();
  }

  async alarm() {
    const now = Date.now();
    let closedAny = false;
    for (const sock of this.ctx.getWebSockets()) {
      const att = typeof sock.deserializeAttachment === "function" ? sock.deserializeAttachment() : null;
      if (att?.lastActive && now - att.lastActive > IDLE_TIMEOUT_MS) {
        try { sock.close(1000, "Idle timeout"); } catch {}
        closedAny = true;
      }
    }
    if (closedAny) {
      this._broadcastPresence();
    }
    if (this.ctx.getWebSockets().length > 0 && this.ctx.storage?.setAlarm) {
      await this.ctx.storage.setAlarm(now + ALARM_INTERVAL_MS);
    }
  }

  _broadcastPresence() {
    const tanks = this.ctx.getWebSockets("tank").length;
    const jars = this.ctx.getWebSockets("jar").length;
    const payload = JSON.stringify({
      type: "presence",
      payload: { tanks, jars },
      ts: Date.now(),
    });

    for (const sock of this.ctx.getWebSockets()) {
      try { sock.send(payload); } catch {}
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/cf-info") {
      return Response.json({
        mode: "cloudflare-ws",
        roomRelay: true,
        autoPing: "ping",
        autoPong: "pong",
        maxHz: 20,
      }, { headers: { "Cache-Control": "no-store" } });
    }

    if (url.pathname === "/ws") {
      const room = sanitizeRoom(url.searchParams.get("room"));
      const stub = env.TERRARIUM_ROOM.getByName(room);
      return stub.fetch(request);
    }

    return env.ASSETS.fetch(request);
  },
};
