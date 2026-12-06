#!/usr/bin/env node
// LG webOS TV Fernbedienung – lokaler Bridge-Server.
// Spricht per SSAP-WebSocket mit dem Fernseher und stellt die Web-Oberfläche bereit.

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const dgram = require('dgram');
const os = require('os');
const WebSocket = require('ws');

const PORT = Number(process.env.PORT) || 8080;
const CONFIG_FILE = path.join(__dirname, 'config.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const PAIRING = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'pairing.json'), 'utf8'));

// ---------------------------------------------------------------- Konfiguration
function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch { return {}; }
}
function saveConfig() {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
}
const config = loadConfig();
if (process.env.TV_IP) config.tvIp = process.env.TV_IP;

// ---------------------------------------------------------------- Browser-Clients
const clients = new Set();
function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const c of clients) if (c.readyState === WebSocket.OPEN) c.send(data);
}

// ---------------------------------------------------------------- TV-Verbindung
class LgTv {
  constructor() {
    this.ws = null;
    this.pointer = null;
    this.state = 'disconnected'; // disconnected | connecting | pairing | connected
    this.ip = null;
    this.nextId = 1;
    this.pending = new Map();
    this.reconnectTimer = null;
    this.retryDelay = 2000;
    this.info = { volume: null, muted: null, app: null, apps: [], inputs: [], model: null };
  }

  setState(state, extra = {}) {
    this.state = state;
    broadcast({ type: 'status', state, ip: this.ip, ...extra });
  }

  connect(ip, pairingType) {
    clearTimeout(this.reconnectTimer);
    this.disconnect(false);
    this.ip = ip;
    if (pairingType) this.pairingType = pairingType === 'PROMPT' ? 'PROMPT' : 'PIN';
    this.manualClose = false;
    this.setState('connecting');
    this.tryUrls([`wss://${ip}:3001`, `ws://${ip}:3000`]);
  }

  tryUrls(urls) {
    if (!urls.length) return this.scheduleReconnect('TV nicht erreichbar');
    const url = urls[0];
    const ws = new WebSocket(url, { rejectUnauthorized: false, handshakeTimeout: 4000 });
    let opened = false;
    this.ws = ws;

    ws.on('open', () => {
      opened = true;
      this.retryDelay = 2000;
      const payload = JSON.parse(JSON.stringify(PAIRING));
      if (config.clientKey) payload['client-key'] = config.clientKey;
      payload.pairingType = this.pairingType || 'PIN';
      ws.send(JSON.stringify({ type: 'register', id: 'register_0', payload }));
    });
    ws.on('message', (data) => this.onMessage(data));
    ws.on('error', () => {});
    ws.on('close', () => {
      if (this.ws !== ws) return;
      this.cleanup();
      if (!opened) return this.tryUrls(urls.slice(1));
      if (!this.manualClose) this.scheduleReconnect('Verbindung getrennt');
    });
  }

  scheduleReconnect(reason) {
    this.ws = null;
    this.setState('disconnected', { reason });
    if (this.manualClose || !this.ip) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this.connect(this.ip), this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, 30000);
  }

  cleanup() {
    for (const { reject } of this.pending.values()) reject(new Error('Verbindung getrennt'));
    this.pending.clear();
    if (this.pointer) { try { this.pointer.close(); } catch {} this.pointer = null; }
  }

  disconnect(manual = true) {
    this.manualClose = manual;
    if (manual) clearTimeout(this.reconnectTimer);
    const ws = this.ws;
    this.ws = null;
    this.cleanup();
    if (ws) { try { ws.terminate(); } catch {} }
    if (manual) this.setState('disconnected');
  }

  onMessage(raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.id === 'register_0') {
      if (msg.type === 'response' && msg.payload && msg.payload.pairingType) {
        this.setState('pairing', { pairingType: msg.payload.pairingType });
      } else if (msg.type === 'registered') {
        const key = msg.payload && msg.payload['client-key'];
        if (key && key !== config.clientKey) { config.clientKey = key; }
        config.tvIp = this.ip;
        saveConfig();
        this.setState('connected');
        this.onConnected();
      } else if (msg.type === 'error') {
        // Gespeicherter Schlüssel ungültig -> neu koppeln
        if (config.clientKey) { delete config.clientKey; saveConfig(); }
        const hint = this.pairingType === 'PIN' && !config.clientKey ? ' – evtl. falscher Code oder Kopplung per Code nicht unterstützt' : '';
        this.setState('disconnected', { reason: 'Kopplung fehlgeschlagen: ' + (msg.error || '') + hint });
        this.manualClose = true;
        try { this.ws.close(); } catch {}
      }
      return;
    }

    const p = this.pending.get(msg.id);
    if (p) {
      if (msg.type === 'error' || (msg.payload && msg.payload.returnValue === false)) {
        if (!p.subscribe) this.pending.delete(msg.id);
        p.reject(new Error(msg.error || (msg.payload && msg.payload.errorText) || 'Fehler'));
      } else {
        if (!p.subscribe) this.pending.delete(msg.id);
        p.resolve(msg.payload || {});
      }
    }
  }

  // Kopplungscode senden (vor der Registrierung, daher ohne "connected"-Prüfung)
  sendPin(pin) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.state !== 'pairing') return reject(new Error('Keine Kopplung aktiv'));
      const id = 'pin' + this.nextId++;
      const entry = { resolve, reject };
      this.pending.set(id, entry);
      this.ws.send(JSON.stringify({ type: 'request', id, uri: 'ssap://pairing/setPin', payload: { pin } }));
      setTimeout(() => { if (this.pending.get(id) === entry) { this.pending.delete(id); resolve({}); } }, 8000);
    });
  }

  request(uri, payload = {}, { subscribe = false, onData } = {}) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.state !== 'connected') return reject(new Error('Nicht verbunden'));
      const id = 'r' + this.nextId++;
      const entry = subscribe
        ? { subscribe: true, resolve: (d) => onData(d), reject: () => {} }
        : { resolve, reject };
      this.pending.set(id, entry);
      this.ws.send(JSON.stringify({ type: subscribe ? 'subscribe' : 'request', id, uri, payload }));
      if (subscribe) resolve();
      else setTimeout(() => {
        if (this.pending.get(id) === entry) { this.pending.delete(id); reject(new Error('Zeitüberschreitung')); }
      }, 8000);
    });
  }

  async onConnected() {
    const safe = (pr) => pr.catch(() => null);

    this.request('ssap://audio/getVolume', {}, {
      subscribe: true,
      onData: (d) => {
        const vol = d.volumeStatus ? d.volumeStatus.volume : d.volume;
        const muted = d.volumeStatus ? d.volumeStatus.muteStatus : d.muted;
        if (vol !== undefined) this.info.volume = vol;
        if (muted !== undefined) this.info.muted = muted;
        broadcast({ type: 'volume', volume: this.info.volume, muted: this.info.muted });
      },
    }).catch(() => {});

    this.request('ssap://com.webos.applicationManager/getForegroundAppInfo', {}, {
      subscribe: true,
      onData: (d) => { this.info.app = d.appId || null; broadcast({ type: 'app', appId: this.info.app }); },
    }).catch(() => {});

    // Als Fernbedienungs-Tastatur anmelden: nötig, damit insertText auf neueren webOS-Versionen
    // ankommt, und liefert Ereignisse, wenn am TV ein Textfeld den Fokus bekommt/verliert.
    this.request('ssap://com.webos.service.ime/registerRemoteKeyboard', {}, {
      subscribe: true,
      onData: (d) => {
        const w = d.currentWidget;
        if (!w) return;
        this.info.keyboard = { focus: !!w.focus, value: typeof w.value === 'string' ? w.value : null };
        broadcast({ type: 'keyboard', ...this.info.keyboard });
      },
    }).catch(() => {});

    const sys = await safe(this.request('ssap://system/getSystemInfo'));
    if (sys) { this.info.model = sys.modelName; broadcast({ type: 'info', model: sys.modelName }); }

    // MAC-Adresse für Wake-on-LAN merken
    const net = await safe(this.request('ssap://com.webos.service.connectionmanager/getinfo'));
    const mac = net && ((net.wiredInfo && net.wiredInfo.macAddress) || (net.wifiInfo && net.wifiInfo.macAddress));
    if (mac && mac !== config.mac) { config.mac = mac; saveConfig(); }

    await this.loadLists();
  }

  async loadLists() {
    const lp = await this.request('ssap://com.webos.applicationManager/listLaunchPoints').catch(() => null);
    if (lp && lp.launchPoints) {
      this.info.apps = lp.launchPoints
        .filter((a) => !a.hidden)
        .map((a) => ({ id: a.id, title: a.title, icon: a.icon || a.largeIcon || null, bg: a.bgColor || null }));
    }
    const inp = await this.request('ssap://tv/getExternalInputList').catch(() => null);
    if (inp && inp.devices) {
      this.info.inputs = inp.devices.map((d) => ({ id: d.id, label: d.label || d.id, icon: d.icon || null, connected: d.connected }));
    }
    broadcast({ type: 'lists', apps: this.info.apps, inputs: this.info.inputs });
  }

  async getPointer() {
    if (this.pointer && this.pointer.readyState === WebSocket.OPEN) return this.pointer;
    if (this.pointerPromise) return this.pointerPromise;
    this.pointerPromise = (async () => {
      const r = await this.request('ssap://com.webos.service.networkinput/getPointerInputSocket');
      return await new Promise((resolve, reject) => {
        const sock = new WebSocket(r.socketPath, { rejectUnauthorized: false });
        sock.on('open', () => { this.pointer = sock; resolve(sock); });
        sock.on('error', (e) => reject(e));
        sock.on('close', () => { if (this.pointer === sock) this.pointer = null; });
      });
    })();
    try { return await this.pointerPromise; } finally { this.pointerPromise = null; }
  }

  async pointerSend(text) {
    const sock = await this.getPointer();
    sock.send(text);
  }

  button(name) { return this.pointerSend(`type:button\nname:${name}\n\n`); }
  move(dx, dy) { return this.pointerSend(`type:move\ndx:${Math.round(dx)}\ndy:${Math.round(dy)}\ndown:0\n\n`); }
  scroll(dx, dy) { return this.pointerSend(`type:scroll\ndx:${Math.round(dx)}\ndy:${Math.round(dy)}\n\n`); }
  click() { return this.pointerSend('type:click\n\n'); }
}

const tv = new LgTv();

// ---------------------------------------------------------------- Wake-on-LAN
function wakeOnLan(mac) {
  return new Promise((resolve, reject) => {
    const hex = String(mac || '').replace(/[^0-9a-fA-F]/g, '');
    if (hex.length !== 12) return reject(new Error('Keine gültige MAC-Adresse bekannt'));
    const macBuf = Buffer.from(hex, 'hex');
    const packet = Buffer.alloc(6 + 16 * 6, 0xff);
    for (let i = 0; i < 16; i++) macBuf.copy(packet, 6 + i * 6);
    const sock = dgram.createSocket('udp4');
    sock.once('error', reject);
    sock.bind(() => {
      sock.setBroadcast(true);
      const targets = ['255.255.255.255', ...broadcastAddresses()];
      let left = targets.length * 3;
      const done = () => { if (--left === 0) { sock.close(); resolve(); } };
      for (let n = 0; n < 3; n++) for (const t of targets) sock.send(packet, 9, t, done);
    });
  });
}

function broadcastAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      const ip = a.address.split('.').map(Number);
      const mask = a.netmask.split('.').map(Number);
      out.push(ip.map((b, i) => (b | (~mask[i] & 255))).join('.'));
    }
  }
  return out;
}

// ---------------------------------------------------------------- SSDP-Suche
function discover(timeout = 3000) {
  return new Promise((resolve) => {
    const found = new Map();
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const msg = Buffer.from(
      'M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\n' +
      'ST: urn:lge-com:service:webos-second-screen:1\r\n\r\n'
    );
    sock.on('message', (data, rinfo) => {
      const text = data.toString();
      if (!/webos|lge/i.test(text)) return;
      const name = (text.match(/^DLNADeviceName\.lge\.com:\s*(.+)$/im) || [])[1];
      found.set(rinfo.address, { ip: rinfo.address, name: name ? decodeURIComponent(name.trim()) : 'LG webOS TV' });
    });
    sock.on('error', () => {});
    sock.bind(() => {
      try {
        sock.send(msg, 1900, '239.255.255.250');
        setTimeout(() => { try { sock.send(msg, 1900, '239.255.255.250'); } catch {} }, 800);
      } catch {}
    });
    setTimeout(() => { try { sock.close(); } catch {} resolve([...found.values()]); }, timeout);
  });
}

// ---------------------------------------------------------------- Aktionen vom Browser
const TEXT_HINT = 'Kein Textfeld am TV aktiv – öffne zuerst z. B. die YouTube-Suche';

const SIMPLE = {
  volumeUp: 'ssap://audio/volumeUp',
  volumeDown: 'ssap://audio/volumeDown',
  channelUp: 'ssap://tv/channelUp',
  channelDown: 'ssap://tv/channelDown',
  play: 'ssap://media.controls/play',
  pause: 'ssap://media.controls/pause',
  stop: 'ssap://media.controls/stop',
  rewind: 'ssap://media.controls/rewind',
  fastForward: 'ssap://media.controls/fastForward',
  powerOff: 'ssap://system/turnOff',
  enter: 'ssap://com.webos.service.ime/sendEnterKey',
};

async function handle(msg) {
  switch (msg.action) {
    case 'discover': return { devices: await discover() };
    case 'connect': {
      const ip = String(msg.ip || '').trim();
      if (!/^[\w.:-]+$/.test(ip)) throw new Error('Ungültige IP-Adresse');
      tv.connect(ip, msg.pairing);
      return {};
    }
    case 'disconnect': tv.disconnect(); return {};
    case 'pin': {
      const pin = String(msg.pin || '').replace(/\s/g, '');
      if (!/^[0-9A-Za-z]{1,16}$/.test(pin)) throw new Error('Ungültiger Code');
      return tv.sendPin(pin);
    }
    case 'forget':
      tv.disconnect();
      delete config.clientKey; delete config.tvIp; delete config.mac;
      saveConfig();
      return {};
    case 'powerOn': {
      if (tv.state === 'connected') return {};
      await wakeOnLan(msg.mac || config.mac);
      if (tv.ip || config.tvIp) setTimeout(() => tv.connect(tv.ip || config.tvIp), 4000);
      return {};
    }
    case 'button': return tv.button(String(msg.name).toUpperCase().replace(/[^A-Z0-9_]/g, ''));
    case 'move': return tv.move(Number(msg.dx) || 0, Number(msg.dy) || 0);
    case 'scroll': return tv.scroll(Number(msg.dx) || 0, Number(msg.dy) || 0);
    case 'click': return tv.click();
    case 'mute': return tv.request('ssap://audio/setMute', { mute: msg.mute !== undefined ? !!msg.mute : !tv.info.muted });
    case 'setVolume': return tv.request('ssap://audio/setVolume', { volume: Math.max(0, Math.min(100, Number(msg.volume) || 0)) });
    case 'launch': return tv.request('ssap://system.launcher/launch', { id: String(msg.id) });
    case 'input': return tv.request('ssap://tv/switchInput', { inputId: String(msg.id) });
    case 'text':
      return tv.request('ssap://com.webos.service.ime/insertText', { text: String(msg.text || ''), replace: 0 })
        .catch((e) => { throw new Error(TEXT_HINT + ' (' + e.message + ')'); });
    case 'deleteChars': return tv.request('ssap://com.webos.service.ime/deleteCharacters', { count: Number(msg.count) || 1 });
    case 'toast': return tv.request('ssap://system.notifications/createToast', { message: String(msg.message || '') });
    case 'openUrl': return tv.request('ssap://system.launcher/open', { target: String(msg.url || '') });
    case 'refresh': await tv.loadLists(); return {};
    default:
      if (SIMPLE[msg.action]) return tv.request(SIMPLE[msg.action]);
      throw new Error('Unbekannte Aktion: ' + msg.action);
  }
}

// ---------------------------------------------------------------- HTTP + WebSocket
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);

  // App-Icons des Fernsehers durchreichen (der TV liefert sie per HTTP auf Port 3000)
  if (urlPath === '/icon') {
    const target = new URL(req.url, 'http://x').searchParams.get('u') || '';
    let u;
    try { u = new URL(target); } catch { res.writeHead(400); return res.end(); }
    if (!tv.ip || u.hostname !== tv.ip || !/^https?:$/.test(u.protocol)) { res.writeHead(403); return res.end(); }
    const lib = u.protocol === 'https:' ? require('https') : http;
    const r = lib.get(u, { rejectUnauthorized: false, timeout: 5000 }, (up) => {
      res.writeHead(up.statusCode || 502, { 'Content-Type': up.headers['content-type'] || 'image/png', 'Cache-Control': 'max-age=86400' });
      up.pipe(res);
    });
    r.on('error', () => { res.writeHead(502); res.end(); });
    return;
  }

  const file = path.normalize(path.join(PUBLIC_DIR, urlPath === '/' ? 'index.html' : urlPath));
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Nicht gefunden'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

const wss = new WebSocket.Server({ server, path: '/ws' });
wss.on('connection', (client) => {
  clients.add(client);
  client.send(JSON.stringify({ type: 'status', state: tv.state, ip: tv.ip || config.tvIp || null, hasMac: !!config.mac }));
  if (tv.state === 'connected') {
    client.send(JSON.stringify({ type: 'volume', volume: tv.info.volume, muted: tv.info.muted }));
    client.send(JSON.stringify({ type: 'app', appId: tv.info.app }));
    client.send(JSON.stringify({ type: 'info', model: tv.info.model }));
    client.send(JSON.stringify({ type: 'lists', apps: tv.info.apps, inputs: tv.info.inputs }));
    if (tv.info.keyboard) client.send(JSON.stringify({ type: 'keyboard', ...tv.info.keyboard }));
  }
  client.on('message', async (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    try {
      const result = await handle(msg);
      if (msg.id) client.send(JSON.stringify({ type: 'result', id: msg.id, ok: true, result: result || {} }));
    } catch (e) {
      if (msg.id) client.send(JSON.stringify({ type: 'result', id: msg.id, ok: false, error: e.message }));
    }
  });
  client.on('close', () => clients.delete(client));
});

server.listen(PORT, '0.0.0.0', () => {
  const addrs = broadcastAddresses().length
    ? Object.values(os.networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address)
    : [];
  console.log('LG Fernbedienung läuft:');
  console.log(`  Lokal:    http://localhost:${PORT}`);
  for (const a of addrs) console.log(`  Netzwerk: http://${a}:${PORT}   (auf dem Handy öffnen)`);
  if (config.tvIp) {
    console.log(`Verbinde mit gespeichertem TV ${config.tvIp} ...`);
    tv.connect(config.tvIp);
  }
});
