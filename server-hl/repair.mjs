import fs from "fs";
import { execSync } from "child_process";

const assetsDir = "web-dist/assets";
const assetFiles = fs.readdirSync(assetsDir);
const engineFile = assetFiles.find(
  f => f.startsWith("index-") && f.endsWith(".js") && fs.readFileSync(`${assetsDir}/${f}`, "utf8").includes("class Net{")
);
const webrtcFile = assetFiles.find(f => f.startsWith("xash-webrtc") && f.endsWith(".js"));

if (!engineFile || !webrtcFile) {
  throw new Error("No se encontraron index-*.js o xash-webrtc-*.js en web-dist/assets");
}

// 1. Limpiar todos los parches previos en index-*.js y dejar el motor original intacto
for (const f of assetFiles.filter(x => x.startsWith("index-") && x.endsWith(".js"))) {
  const p = `${assetsDir}/${f}`;
  let raw = fs.readFileSync(p, "utf8");

  raw = raw.replace(/^\s*;\(function\(\)\{[\s\S]*?ensureWS\(\);\s*\}\)\(\);\s*/, "");
  raw = raw.replace(
    /function ___syscall_recvfrom\(e,r,t,n,a,_\)\{try\{[\s\S]*?o=l\.sock_ops\.recvmsg\(l,t\);if\(!o\)return 0;/,
    "function ___syscall_recvfrom(e,r,t,n,a,_){try{var l=getSocketFromFD(e),o=l.sock_ops.recvmsg(l,t);if(!o)return 0;"
  );
  raw = raw.replace(
    /function ___syscall_sendto\(e,r,t,n,a,_\)\{try\{[\s\S]*?l\.sock_ops\.sendmsg\(l,HEAP8,r,t,o\.addr,o\.port\)\}/,
    "function ___syscall_sendto(e,r,t,n,a,_){try{var l=getSocketFromFD(e);if(!a)return FS.write(l.stream,HEAP8,r,t);var o=getSocketAddress(a,_);return l.sock_ops.sendmsg(l,HEAP8,r,t,o.addr,o.port)}"
  );
  raw = raw.replace(
    /recvfrom\(h,e,r,t,n,a\)\{[\s\S]*?socket\(h,e,r\)\{const t=this\.lastSocketID;/,
    'recvfrom(h,e,r,t,n,a){const _=this.incoming.pull();if(!_)return this.em.setValue(ErrNoLocation(this.em),73,"i32"),-1;const l=this.em,o=_.data,c=o instanceof Uint8Array?o:new Uint8Array(o.buffer||o),u=Math.min(r,c.length);if(u>0&&l.HEAPU8.set(c.subarray(0,u),e),n){const m=l.HEAP8,g=l.HEAP16,p=n>>1,f=_.port;g[p]=2,m[n+2]=f>>8&255,m[n+3]=f&255,m[n+4]=_.ip[0],m[n+5]=_.ip[1],m[n+6]=_.ip[2],m[n+7]=_.ip[3]}return a&&(l.HEAP32[a>>2]=16),u}sendto(h,e,r,t,n,a){const l=this.em.HEAPU8,[o,c]=this.readSockaddrFast(n),u=l.subarray(e,e+r);return this.sender.sendto({data:u,ip:o,port:c}),r}sendtoBatch(h,e,r,t,n,a,_){const l=this.em,o=l.HEAP32,c=l.HEAPU8;let u=0;const[m,g]=this.readSockaddrFast(a);for(let p=0;p<t;++p){const f=o[(r>>2)+p],d=o[(e>>2)+p],v=c.subarray(d,d+f);this.sender.sendto({data:v,port:g,ip:m}),u+=v.length}return u}socket(h,e,r){const t=this.lastSocketID;'
  );

  fs.writeFileSync(p, raw);
  execSync(`node --input-type=module --check < "${p}"`);
}
console.log("[1/4] Motor restaurado y validado sin errores:", engineFile);

// 2. Escribir Xash3DWebRTC instanciando this.net = new Net(this)
const webrtcCode = `import { Xash3D, Net } from "./${engineFile}";
export class Xash3DWebRTC extends Xash3D {
  constructor(opts) {
    super(opts);
    this.net = new Net(this, { maxPackets: 2048 });
    this.ip = opts?.multiplayerIP;
    this.err = opts?.onError;
    this.serverIp = [127, 0, 0, 1];
    this.serverPort = 27015;
    this._loggedSend = false;
    this._loggedRecv = false;
  }
  async init() {
    await Promise.all([super.init(), this.connect()]);
  }
  connect() {
    return new Promise((resolve) => {
      let resolved = false;
      const raw = (this.ip || location.host || "").trim()
        .replace(/^https?:\\/\\//, "")
        .replace(/^wss?:\\/\\//, "")
        .replace(/\\/.*$/, "");
      const host = (!raw || raw.startsWith("127.") || raw === "localhost") && location.host
        ? location.host
        : raw;
      const proto = location.protocol === "https:" ? "wss://" : "ws://";
      const url = proto + host + "/websocket";

      const openWS = () => {
        const ws = new WebSocket(url);
        ws.binaryType = "arraybuffer";
        this.ws = ws;
        ws.onopen = () => {
          console.log("[XashWS] Conectado al túnel:", url);
          if (!resolved) { resolved = true; resolve(); }
        };
        ws.onerror = () => {
          if (!resolved) { resolved = true; resolve(); }
        };
        ws.onclose = () => {
          setTimeout(openWS, 1000);
        };
        ws.onmessage = (e) => {
          if (e.data instanceof ArrayBuffer && e.data.byteLength > 1) {
            const data = new Uint8Array(e.data);
            if (!this._loggedRecv) {
              this._loggedRecv = true;
              console.log("[XashWS] Respuesta recibida de xash:", data.length, "bytes");
            }
            this.net.incoming.enqueue({
              ip: this.serverIp,
              port: this.serverPort,
              data
            });
          }
        };
      };
      openWS();
      if (this._keepAlive) clearInterval(this._keepAlive);
      this._keepAlive = setInterval(() => {
        if (this.ws?.readyState === 1) this.ws.send(new Uint8Array([0]));
      }, 5000);
    });
  }
  sendto(p) {
    if (!p?.data) return;
    if (p.ip && p.ip[0] === 255 && p.port !== 27015) return;
    if (p.ip && p.ip[0] !== 255) {
      this.serverIp = [p.ip[0], p.ip[1], p.ip[2], p.ip[3]];
      this.serverPort = p.port || 27015;
    }
    if (this.ws?.readyState === 1) {
      const copy = new Uint8Array(p.data);
      if (!this._loggedSend) {
        this._loggedSend = true;
        console.log("[XashWS] Paquete UDP enviado:", copy.length, "bytes a", this.serverIp.join(".") + ":" + this.serverPort);
      }
      this.ws.send(copy);
    }
  }
}
`;

const webrtcPath = `${assetsDir}/${webrtcFile}`;
fs.writeFileSync(webrtcPath, webrtcCode);
execSync(`node --input-type=module --check < "${webrtcPath}"`);
console.log("[2/4] Xash3DWebRTC reparado con this.net = new Net(this):", webrtcFile);
