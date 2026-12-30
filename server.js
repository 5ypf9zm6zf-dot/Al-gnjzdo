const http = require("node:http");

const PORT = Number(process.env.PORT || 3000);

const page = `<!doctype html>
<html lang="hr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#111111">
  <title>AI Gnijezdo – EtoMe</title>
  <style>
    *{box-sizing:border-box}body{margin:0;min-height:100vh;background:#111;color:#f7f7f7;font:16px system-ui,sans-serif;display:grid;place-items:center;padding:24px}
    main{width:min(680px,100%);border:1px solid #383838;border-radius:22px;padding:clamp(24px,6vw,48px);background:#191919}
    .egg{font-size:64px}h1{font-size:clamp(32px,7vw,52px);margin:12px 0;color:#ffd600}p{line-height:1.6;color:#d0d0d0}
    .tag{display:inline-block;border:1px solid #ffd600;color:#ffd600;border-radius:999px;padding:7px 12px;font-size:13px}
    footer{margin-top:30px;color:#888;font-size:12px}
  </style>
</head>
<body><main>
  <div class="egg" aria-hidden="true">🥚🐣</div>
  <span class="tag">NOVO, ZASEBNO GNIJEZDO</span>
  <h1>AI Gnijezdo – EtoMe</h1>
  <p>Ćaća AI dobiva svoj novi, samostalni dom. Ova početna instalacija radi odvojeno od EtoMe24 WWW stranice.</p>
  <p><strong>NEMA ČEKANJA. NEMA IZGOVORA.</strong></p>
  <footer>Početna verzija · Bez vanjskih AI/API poziva · Bez spremljenih tajni</footer>
</main></body></html>`;

const server = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, {"content-type":"application/json; charset=utf-8"});
    return res.end(JSON.stringify({ok:true, app:"ai-gnijezdo-etome"}));
  }
  res.writeHead(200, {"content-type":"text/html; charset=utf-8"});
  res.end(page);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`AI Gnijezdo listening on port ${PORT}`);
});
