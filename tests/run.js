// 테스트 실행기: 이 폴더를 작은 서버로 띄우고 Playwright로 테스트 파일을 돌린다.
// node tests/run.js tests/boot.js <출력폴더>
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), [, , testFile, outDir = "/tmp/kaist-test"] = process.argv;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".glb": "model/gltf-binary" };
const srv = http.createServer((q, s) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html"));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(s);
});
srv.listen(0, async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const { chromium } = require("playwright");
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  let code = 0;
  try { await require(path.resolve(testFile))({ browser, base: `http://localhost:${srv.address().port}/`, out: outDir }); console.log("PASS", testFile); }
  catch (e) { console.error("FAIL", testFile, e); code = 1; }
  await browser.close(); srv.close(); process.exit(code);
});
