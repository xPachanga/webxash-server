import http from "http";
import fs from "fs";
import path from "path";
import { WebSocketServer } from "ws";
import dgram from "dgram";
const m={".html":"text/html",".js":"application/javascript",".css":"text/css",".wasm":"application/wasm",".svg":"image/svg+xml",".png":"image/png",".json":"application/json"};
const srv=http.createServer((req,res)=>{
  let u=req.url.split("?")[0].replace(/^\/webXash/,"");
  if(!u||u==="/")u="/index.html";
  const p="web-dist"+u;
  if(!fs.existsSync(p)||fs.statSync(p).isDirectory()){res.writeHead(404);return res.end("Not found");}
  const ext=path.extname(p);
  res.writeHead(200,{"Content-Type":m[ext]||"application/octet-stream","Cache-Control":(ext===".js"||ext===".html")?"no-store":"public, max-age=3600"});
  fs.createReadStream(p).pipe(res);
});
srv.on("connection",s=>s.setNoDelay(true));
const wss=new WebSocketServer({server:srv,path:"/websocket",perMessageDeflate:false});
wss.on("connection",(ws,req)=>{
  req.socket.setNoDelay(true);
  ws._socket?.setNoDelay?.(true);
  const udp=dgram.createSocket("udp4");
  ws.on("message",d=>{const b=Buffer.isBuffer(d)?d:Buffer.from(d);if(b.length>1)udp.send(b,27015,"127.0.0.1");});
  udp.on("message",msg=>{if(ws.readyState===1)ws.send(msg,{binary:true,compress:false});});
  ws.on("close",()=>udp.close());
});
srv.listen(8080,()=>console.log("OK: Web + Tunel Low-Latency activo en puerto 8080"));
