const fs = require("fs");
const idx = fs.readdirSync("web-dist/assets").find(f => f.startsWith("index-") && f.endsWith(".js"));
const webrtc = fs.readdirSync("web-dist/assets").find(f => f.startsWith("xash-webrtc") && f.endsWith(".js"));

const code = `import{Xash3D as X}from"./${idx}";
export class Xash3DWebRTC extends X {
  constructor(o) {
    super(o);
    this.ip = o?.multiplayerIP;
    this.err = o?.onError;
  }
  async init() {
    await Promise.all([super.init(), this.connect()]);
  }
  connect() {
    return new Promise(r => {
      if (!this.ip) return r();
      window._xashQ = [];
      let resolved = false;
      const openWS = () => {
        const ws = new WebSocket("wss://" + this.ip + "/websocket");
        ws.binaryType = "arraybuffer";
        window._xashWS = ws;
        ws.onopen = () => {
          console.log("[WS-OK] Túnel activo y protegido contra cierre");
          if (!resolved) { resolved = true; r(); }
        };
        ws.onerror = () => {
          if (!resolved) { resolved = true; this.err?.(); r(); }
        };
        ws.onclose = () => {
          console.warn("[WS] Reconectando túnel...");
          setTimeout(openWS, 1000);
        };
        ws.onmessage = e => {
          if (e.data instanceof ArrayBuffer && e.data.byteLength > 1) {
            window._xashQ.push({ ip: [127, 0, 0, 1], port: 8080, data: new Uint8Array(e.data) });
          }
        };
      };
      openWS();
      setInterval(() => {
        if (window._xashWS?.readyState === 1) window._xashWS.send(new Uint8Array([0]));
      }, 5000);
      window._xashSend = (buf) => {
        if (window._xashWS?.readyState === 1) window._xashWS.send(buf);
      };
    });
  }
}`;

fs.writeFileSync("web-dist/assets/" + webrtc, code);
console.log("xash-webrtc actualizado con keep-alive y auto-reconexión OK");
