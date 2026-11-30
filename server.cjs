const http = require('node:http');
const path = require('node:path');
const { readFileSync, mkdirSync } = require('node:fs');
const { openGraph, analyze, changes } = require('./graph.cjs');

const staticFiles = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css']
};

function createServer(conn) {
  return http.createServer((request, response) => {
    function send(status, type, body) {
      response.writeHead(status, {
        'Content-Type': `${type}; charset=utf-8`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; object-src 'none'; frame-ancestors 'none'"
      });
      response.end(body);
    }
    function json(status, data) { send(status, 'application/json', JSON.stringify(data)); }
    if (request.method !== 'GET') return json(405, { error: 'Only GET is supported.' });
    const url = new URL(request.url, 'http://127.0.0.1');
    try {
      if (url.pathname === '/api/changes') return json(200, changes);
      if (url.pathname === '/api/impact') {
        const impact = analyze(conn, url.searchParams.get('service') ?? '');
        return impact ? json(200, impact) : json(404, { error: 'Unknown service.' });
      }
      if (Object.hasOwn(staticFiles, url.pathname)) {
        const [file, type] = staticFiles[url.pathname];
        return send(200, type, readFileSync(path.join(__dirname, 'public', file)));
      }
      return json(404, { error: 'Page not found.' });
    } catch (error) {
      console.error(error);
      return json(500, { error: 'Relate analysis failed. Check the local server log.' });
    }
  });
}

if (require.main === module) {
  const store = path.join(__dirname, 'data', 'change-impact.rl');
  mkdirSync(path.dirname(store), { recursive: true });
  const port = Number(process.env.IMPACT_PORT ?? 8742);
  createServer(openGraph(store)).listen(port, '127.0.0.1', function () {
    console.log(`Change Impact Explorer: http://127.0.0.1:${this.address().port}`);
  });
}

module.exports = { createServer };
