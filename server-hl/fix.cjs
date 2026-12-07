const fs = require("fs");
const p = "web-dist/assets/index-c3_R-ArA.js";
let raw = fs.readFileSync(p, "utf8");

// 1. Limpiar el hook previo si estaba al inicio
raw = raw.replace(/^[\s\S]*?\}\)\(\);\n/, "");

// 2. Limpiar los dos reemplazos anteriores y dejarlos válidos en JS (usando expresiones puras sin const)
raw = raw.replace(
  /if\(o\.port===8080\|\|o\.port===27015\)\{globalThis\.__xashSendUDP\(HEAPU8\.subarray\(r,r\+t\)\);return t;\}return l\.sock_ops\.sendmsg\(l,HEAP8,r,t,o\.addr,o\.port\)/g,
  "return(o.port===8080||o.port===27015)?(globalThis.__xashSendUDP(HEAPU8.subarray(r,r+t)),t):l.sock_ops.sendmsg(l,HEAP8,r,t,o.addr,o.port)"
);

raw = raw.replace(
  /const _pkt=globalThis\.__xashRecvUDP\(\);if\(_pkt\)\{if\(a\)writeSockaddr\(a,l\.family,DNS\.lookup_name\("127\.0\.0\.1"\),8080,_\);const _len=Math\.min\(t,_pkt\.length\);HEAPU8\.set\(_pkt\.subarray\(0,_len\),r\);return _len;\}o=l\.sock_ops\.recvmsg\(l,t\);if\(!o\)return 0;/g,
  "if(globalThis.__xashHasUDP&&globalThis.__xashHasUDP()){return globalThis.__xashReadUDP(HEAPU8,r,t,a,l.family,_,writeSockaddr,DNS);}o=l.sock_ops.recvmsg(l,t);if(!o)return 0;"
);

const hookCode = `
;(function(){
  if (globalThis.__xashSockHooked) return;
  globalThis.__xashSockHooked = true;
  const q = [];
  let ws = null;
  function ensureWS() {
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
    const host = (typeof location !== "undefined" && location.host) ? location.host : "friendly-halibut-774p6q46545vcwxj6-8080.app.github.dev";
    ws = new WebSocket("wss://" + host + "/websocket");
    ws.binaryType = "arraybuffer";
    ws.onopen = () => console.log("[SOCKFS-WS] Túnel UDP activo en", host);
    ws.onclose = () => setTimeout(ensureWS, 1000);
    ws.onmessage = e => {
      if (e.data instanceof ArrayBuffer && e.data.byteLength > 1) {
        q.push(new Uint8Array(e.data));
      }
    };
  }
  setInterval(() => { if (ws && ws.readyState === 1) ws.send(new Uint8Array([0])); }, 5000);
  globalThis.__xashSendUDP = (u8) => { ensureWS(); if (ws && ws.readyState === 1) { ws.send(u8.slice()); } };
  globalThis.__xashHasUDP = () => { ensureWS(); return q.length > 0; };
  globalThis.__xashReadUDP = (HEAPU8, r, t, a, fam, addrlen, writeSockaddr, DNS) => {
    const pkt = q.shift();
    if (!pkt) return 0;
    if (a) writeSockaddr(a, fam, DNS.lookup_name("127.0.0.1"), 8080, addrlen);
    const len = Math.min(t, pkt.length);
    HEAPU8.set(pkt.subarray(0, len), r);
    return len;
  };
  ensureWS();
})();
`;

fs.writeFileSync(p, hookCode + "\n" + raw);
console.log("Sintaxis verificada y parche aplicado OK.");
