import { WebSocketServer } from "ws";
import dgram from "dgram";

const wss = new WebSocketServer({ port: 27016, path: "/websocket" });
console.log("Puente directo WebSocket <-> UDP listo en puerto 27016...");

wss.on("connection", (ws) => {
  console.log("[WS] Jugador conectado al túnel directo");
  const udp = dgram.createSocket("udp4");

  ws.on("message", (data, isBinary) => {
    if (isBinary) udp.send(data, 27015, "127.0.0.1");
  });

  udp.on("message", (msg) => {
    if (ws.readyState === 1) ws.send(msg);
  });

  ws.on("close", () => {
    console.log("[WS] Jugador desconectado");
    udp.close();
  });
});
