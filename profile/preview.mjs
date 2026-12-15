import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 4415);

function buildHtml(config) {
  const projectPairs = [];
  for (let i = 0; i < config.projects.length; i += 2) {
    projectPairs.push(config.projects.slice(i, i + 2));
  }

  const renderColumn = (theme) => {
    const isDark = theme === 'dark';
    const bg = isDark ? '#0d1117' : '#ffffff';
    const fg = isDark ? '#e6edf3' : '#1f2328';
    const border = isDark ? '#30363d' : '#d0d7de';
    const suffix = `-${theme}.svg`;

    return `
      <section class="gh-col" style="background:${bg};color:${fg};border-color:${border}">
        <div class="gh-bar" style="border-color:${border}">
          <span>${isDark ? 'Dark Mode' : 'Light Mode'} · GitHub README (896px)</span>
          <span>HARISH4415/README.md</span>
        </div>
        <div class="gh-readme">
          <p><img src="/profile/cards/header${suffix}" alt="Header card" style="width:100%"></p>
          <p><img src="/profile/cards/about${suffix}" alt="About card" style="width:100%"></p>
          <p><img src="/profile/cards/stack${suffix}" alt="Tech stack card" style="width:100%"></p>
          <p class="row-pair">
            <img src="/profile/cards/stats${suffix}" alt="Stats card" style="width:49%">
            <img src="/profile/cards/languages${suffix}" alt="Languages card" style="width:49%">
          </p>
          <p><img src="/profile/cards/streak${suffix}" alt="Streak card" style="width:100%"></p>
          <p><img src="/profile/cards/projects-heading${suffix}" alt="Featured Projects heading" style="width:100%"></p>
          ${projectPairs.map((pair) => `
            <p class="row-pair">
              ${pair.map((p) => {
                const slug = p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                return `<a href="${p.url}" target="_blank" rel="noreferrer" style="width:49%"><img src="/profile/cards/project-${slug}${suffix}" alt="${p.name}" style="width:100%"></a>`;
              }).join('')}
            </p>
          `).join('')}
          <p class="row-links">
            ${config.links.map((l) => {
              const slug = l.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
              return `<a href="${l.url}" target="_blank" rel="noreferrer" style="width:23%"><img src="/profile/cards/link-${slug}${suffix}" alt="${l.name}" style="width:100%"></a>`;
            }).join('')}
          </p>
          <p><img src="/profile/cards/footer${suffix}" alt="Footer card" style="width:100%"></p>
        </div>
      </section>
    `;
  };

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${config.username} · SVG Profile Cards Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #1a1b1e;
      color: #f3f4f6;
    }
    header.toolbar {
      max-width: 1840px;
      margin: 0 auto 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .toolbar h1 {
      font-size: 16px;
      margin: 0;
      font-weight: 600;
    }
    .controls {
      display: flex;
      gap: 8px;
    }
    button {
      background: #2b2d31;
      color: #f3f4f6;
      border: 1px solid #3f4147;
      border-radius: 6px;
      padding: 6px 12px;
      font-size: 13px;
      cursor: pointer;
    }
    button.active {
      background: #E1141A;
      border-color: #E1141A;
      color: #ffffff;
    }
    main.grid {
      display: flex;
      gap: 24px;
      justify-content: center;
      align-items: flex-start;
      flex-wrap: wrap;
    }
    .gh-col {
      width: 896px;
      max-width: 100%;
      border: 1px solid;
      border-radius: 8px;
      overflow: hidden;
    }
    .gh-bar {
      padding: 10px 16px;
      font-size: 12px;
      font-weight: 600;
      border-bottom: 1px solid;
      display: flex;
      justify-content: space-between;
    }
    .gh-readme {
      padding: 32px;
    }
    .gh-readme p {
      margin: 0 0 12px;
    }
    .gh-readme p:last-child {
      margin-bottom: 0;
    }
    .gh-readme img {
      display: block;
      height: auto;
    }
    .row-pair {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 2%;
    }
    .row-pair a, .row-links a {
      display: inline-block;
      text-decoration: none;
    }
    .row-links {
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 12px;
    }
    body[data-view="light"] .gh-col:nth-child(2) { display: none; }
    body[data-view="dark"] .gh-col:nth-child(1) { display: none; }
  </style>
</head>
<body data-view="both">
  <header class="toolbar">
    <h1>${config.username} — GitHub README SVG Cards Preview (896px GitHub README width)</h1>
    <div class="controls">
      <button data-mode="both" class="active">Side by Side</button>
      <button data-mode="light">Light Only</button>
      <button data-mode="dark">Dark Only</button>
    </div>
  </header>
  <main class="grid">
    ${renderColumn('light')}
    ${renderColumn('dark')}
  </main>
  <script>
    document.querySelectorAll('button[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.body.dataset.view = btn.dataset.mode;
        document.querySelectorAll('button[data-mode]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const reqPath = (req.url || '/').split('?')[0];
    if (reqPath === '/' || reqPath === '/index.html') {
      const config = JSON.parse(await fs.readFile(path.join(__dirname, 'config.json'), 'utf8'));
      const html = buildHtml(config);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    if (reqPath.startsWith('/profile/cards/') && reqPath.endsWith('.svg')) {
      const safeName = path.basename(reqPath);
      const filePath = path.join(__dirname, 'cards', safeName);
      const svg = await fs.readFile(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(svg);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(err.message);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Preview server running at http://127.0.0.1:${PORT}/`);
});
