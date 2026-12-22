// LiveKu — server live YouTube online (jalan di Altare, selalu nyala).
// HP/aplikasi ditutup, live tetap jalan dari server ini.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const crypto = require("crypto");

const PORT = process.env.PORT || 8080;
const DATA = path.join(__dirname, "data");
const VIDEOS = path.join(DATA, "videos");
fs.mkdirSync(VIDEOS, { recursive: true });
const STATE_FILE = path.join(DATA, "state.json");

let state = { live: false, video: "", title: "", startedAt: 0, viewers: 0 };
try { state = { ...state, ...JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) }; } catch {}
let ff = null;
let streamKey = ""; // hanya di memori server, tidak pernah dikirim balik / ditampilkan

function save() { fs.writeFileSync(STATE_FILE, JSON.stringify({ live: state.live, video: state.video, title: state.title, startedAt: state.startedAt })); }
function listVideos() {
  return fs.readdirSync(VIDEOS).filter(f => /\.(mp4|mkv|webm|mov)$/i.test(f))
    .map(f => { const st = fs.statSync(path.join(VIDEOS, f)); return { name: f, size: st.size, mtime: st.mtimeMs }; })
    .sort((a, b) => b.mtime - a.mtime); // unggahan terbaru paling atas
}
function startLive(video, key, title) {
  stopLive(true);
  const file = path.join(VIDEOS, path.basename(video));
  if (!fs.existsSync(file)) throw new Error("Video tidak ditemukan di storage server");
  if (!key) throw new Error("Kunci stream kosong");
  streamKey = key;
  const rtmp = "rtmp://a.rtmp.youtube.com/live2/" + key;
  ff = spawn("ffmpeg", ["-re", "-stream_loop", "-1", "-i", file,
    "-c:v", "libx264", "-preset", "veryfast", "-b:v", "4500k", "-maxrate", "4500k", "-bufsize", "9000k",
    "-pix_fmt", "yuv420p", "-g", "60", "-c:a", "aac", "-b:a", "160k", "-ar", "44100",
    "-f", "flv", rtmp], { stdio: ["ignore", "ignore", "pipe"] });
  let err = "";
  ff.stderr.on("data", d => { err = (err + d).slice(-2000); });
  ff.on("exit", code => {
    const wasLive = state.live;
    ff = null;
    if (wasLive && code !== 0) { // sambung otomatis bila putus
      setTimeout(() => { if (state.live && streamKey) { try { startLive(state.video, streamKey, state.title); } catch {} } }, 5000);
    }
  });
  state = { live: true, video: path.basename(video), title: title || "", startedAt: Date.now(), viewers: 0 };
  save();
}
function stopLive(silent) {
  if (ff) { try { ff.kill("SIGTERM"); } catch {} ff = null; }
  if (!silent) { state.live = false; streamKey = ""; save(); }
}
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".mkv": "video/x-matroska" };
function json(res, code, obj) { res.writeHead(code, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" }); res.end(JSON.stringify(obj)); }

http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (req.method === "OPTIONS") return json(res, 200, {});
  if (u.pathname === "/api/status") return json(res, 200, { live: state.live && !!ff, video: state.video, title: state.title, startedAt: state.startedAt, videos: listVideos() });
  if (u.pathname === "/api/start" && req.method === "POST") {
    let b = ""; req.on("data", d => b += d); req.on("end", () => {
      try { const j = JSON.parse(b); startLive(j.video, j.key, j.title); json(res, 200, { ok: true }); }
      catch (e) { json(res, 400, { ok: false, error: e.message }); }
    }); return;
  }
  if (u.pathname === "/api/stop" && req.method === "POST") { stopLive(false); return json(res, 200, { ok: true }); }
  if (u.pathname === "/api/upload" && req.method === "POST") {
    const name = path.basename(u.searchParams.get("name") || ("video-" + Date.now() + ".mp4")).replace(/[^\w.\- ]/g, "_");
    const out = fs.createWriteStream(path.join(VIDEOS, name));
    req.pipe(out); out.on("finish", () => json(res, 200, { ok: true, name })); return;
  }
  // Pratinjau video: GET/HEAD /videos/<nama> dengan dukungan Range (seek di pemutar)
  if (u.pathname.startsWith("/videos/") && (req.method === "GET" || req.method === "HEAD")) {
    const name = path.basename(decodeURIComponent(u.pathname.slice(8)));
    const fp = path.join(VIDEOS, name);
    if (!fs.existsSync(fp) || !fs.statSync(fp).isFile()) { res.writeHead(404, {"Access-Control-Allow-Origin":"*"}); return res.end("Video tidak ditemukan"); }
    const size = fs.statSync(fp).size;
    const type = MIME[path.extname(fp).toLowerCase()] || "application/octet-stream";
    const head = { "Content-Type": type, "Accept-Ranges": "bytes", "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" };
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
    if (m && (m[1] || m[2])) {
      let start = m[1] ? parseInt(m[1]) : Math.max(0, size - parseInt(m[2]));
      let end = m[1] && m[2] ? Math.min(parseInt(m[2]), size - 1) : size - 1;
      if (start > end || start >= size) { res.writeHead(416, { ...head, "Content-Range": "bytes */" + size }); return res.end(); }
      res.writeHead(206, { ...head, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
      if (req.method === "HEAD") return res.end();
      return fs.createReadStream(fp, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...head, "Content-Length": size });
    if (req.method === "HEAD") return res.end();
    return fs.createReadStream(fp).pipe(res);
  }
  let f = u.pathname === "/" ? "/index.html" : u.pathname;
  const fp = path.join(__dirname, "public", path.normalize(f));
  if (fp.startsWith(path.join(__dirname, "public")) && fs.existsSync(fp) && fs.statSync(fp).isFile()) {
    res.writeHead(200, { "Content-Type": MIME[path.extname(fp)] || "application/octet-stream" });
    return fs.createReadStream(fp).pipe(res);
  }
  res.writeHead(404); res.end("Tidak ditemukan");
}).listen(PORT, "0.0.0.0", () => console.log("LiveKu jalan di port " + PORT));
