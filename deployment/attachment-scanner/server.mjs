import http from "node:http";
import net from "node:net";
import { timingSafeEqual } from "node:crypto";

const PORT = Number(process.env.PORT || 8080);
const CLAMD_HOST = process.env.CLAMD_HOST || "clamav";
const CLAMD_PORT = Number(process.env.CLAMD_PORT || 3310);
const TOKEN = process.env.ATTACHMENT_SCANNER_TOKEN || "";
const MAX_BYTES = 10 * 1024 * 1024;

if (TOKEN.length < 32) throw new Error("ATTACHMENT_SCANNER_TOKEN must contain at least 32 characters.");

function authorized(value) {
  if (typeof value !== "string" || !value.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(value.slice(7));
  const expected = Buffer.from(TOKEN);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

async function scanWithClamAV(bytes) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: CLAMD_HOST, port: CLAMD_PORT });
    const chunks = [];
    let settled = false;
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      error ? reject(error) : resolve(result);
    };
    socket.setTimeout(45_000, () => finish(new Error("ClamAV scan timed out.")));
    socket.on("error", (error) => finish(error));
    socket.on("close", () => finish(new Error("ClamAV closed the scan connection without a result.")));
    socket.on("data", (chunk) => {
      chunks.push(chunk);
      const response = Buffer.concat(chunks).toString("utf8");
      if (response.includes("\0")) {
        const line = response.split("\0")[0].trim();
        if (line.endsWith(": OK")) finish(null, "clean");
        else if (line.includes(" FOUND")) finish(null, "infected");
        else finish(new Error("ClamAV returned an unrecognized scan result."));
      }
    });
    socket.on("connect", () => {
      socket.write(Buffer.from("zINSTREAM\0"));
      const header = Buffer.alloc(4);
      header.writeUInt32BE(bytes.length, 0);
      socket.write(header);
      socket.write(bytes);
      socket.write(Buffer.alloc(4));
    });
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200).end(JSON.stringify({ status: "ok" }));
    return;
  }
  if (req.method !== "POST" || req.url !== "/scan") {
    res.writeHead(404).end(JSON.stringify({ error: "Not found" }));
    return;
  }
  if (!authorized(req.headers.authorization)) {
    res.writeHead(401).end(JSON.stringify({ error: "Unauthorized" }));
    return;
  }

  const parts = [];
  let size = 0;
  let tooLarge = false;
  req.on("data", (part) => {
    size += part.length;
    if (size > MAX_BYTES) {
      tooLarge = true;
      parts.length = 0;
      return;
    }
    parts.push(part);
  });
  req.on("end", async () => {
    if (tooLarge) {
      res.writeHead(413).end(JSON.stringify({ error: "File exceeds the 10 MiB scanner limit" }));
      return;
    }
    try {
      const status = await scanWithClamAV(Buffer.concat(parts));
      res.writeHead(200).end(JSON.stringify({ status }));
    } catch {
      res.writeHead(503).end(JSON.stringify({ error: "Malware scanner unavailable" }));
    }
  });
});

server.listen(PORT, "0.0.0.0");
