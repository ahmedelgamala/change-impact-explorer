const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { execFileSync } = require('node:child_process');
const { openGraph } = require('./graph.cjs');
const { createServer } = require('./server.cjs');

let server, origin;
before(async () => {
  server = createServer(openGraph(':memory:')).listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function impact(id) {
  const response = await fetch(`${origin}/api/impact?service=${encodeURIComponent(id)}`);
  assert.equal(response.status, 200);
  return response.json();
}

test('serves the interface, assets, and planned changes', async () => {
  for (const [route, type] of [['/', 'text/html'], ['/app.js', 'text/javascript'], ['/style.css', 'text/css']]) {
    const response = await fetch(origin + route);
    assert.equal(response.status, 200);
    assert.ok(response.headers.get('content-type').startsWith(type));
  }
  const changes = await (await fetch(origin + '/api/changes')).json();
  assert.deepEqual(changes.map(change => change.id), ['identity', 'gateway', 'archive']);
});

test('classifies impact by shortest directed route and resolves owners', async () => {
  const report = await impact('identity');
  assert.equal(report.engine, 'Relate 1.2.0');
  assert.equal(report.service.owner, 'Identity Platform');
  assert.deepEqual(report.applications.map(app => [app.id, app.hops, app.owner]), [
    ['store', 1, 'Commerce'], ['desk', 1, 'Customer Operations'],
    ['dispatch', 2, 'Fulfillment'], ['report', 3, 'Data Operations']
  ]);
  assert.deepEqual(report.applications.at(-1).routes, [
    ['Reporting Studio', 'Audit Bridge', 'Policy Service', 'Identity Service']
  ]);
});

test('keeps alternate routes, deduplicates parallel edges, and excludes cycle walks', async () => {
  const { applications, evidence } = await impact('identity');
  assert.equal(evidence.params.serviceId, 'identity');
  assert.match(evidence.query, /DEPENDS_ON/);
  assert.equal(evidence.rows.length, 6);
  assert.deepEqual(applications.find(app => app.id === 'dispatch').routes, [
    ['Dispatch Portal', 'API Gateway', 'Identity Service'],
    ['Dispatch Portal', 'Policy Service', 'Identity Service']
  ]);
  assert.equal(applications.find(app => app.id === 'desk').routes.length, 1);
  for (const { route } of evidence.rows) assert.equal(new Set(route).size, route.length);
});

test('gateway changes do not affect identity-only consumers', async () => {
  const { applications } = await impact('gateway');
  assert.deepEqual(applications.map(app => [app.id, app.hops]), [['dispatch', 1], ['store', 1]]);
});

test('isolated services still show the rollout owner and check', async () => {
  const report = await impact('archive');
  assert.deepEqual(report.applications, []);
  assert.deepEqual(report.evidence.rows, []);
  assert.equal(report.service.owner, 'Data Operations');
  assert.match(report.service.check, /archive job/);
});

test('rejects unknown service identifiers, including Cypher-like text', async () => {
  for (const id of ['unknown', "identity'}) RETURN 1 //"]) {
    const response = await fetch(`${origin}/api/impact?service=${encodeURIComponent(id)}`);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'Unknown service.' });
  }
});

test('reopens the generated single-file graph read-only in a fresh process', () => {
  const directory = mkdtempSync(join(tmpdir(), 'change-impact-test-'));
  try {
    const store = join(directory, 'graph.rl');
    const seedScript = 'require("./graph.cjs").openGraph(process.argv[1])';
    const inspectScript = `
      const { Database } = require('@relate/relate');
      const { analyze } = require('./graph.cjs');
      const conn = Database.open(process.argv[1], { readOnly: true }).connect();
      console.log(JSON.stringify(analyze(conn, "identity").applications.map(app => app.id)));
    `;
    const run = script => execFileSync(process.execPath, ['-e', script, store], {
      cwd: __dirname, encoding: 'utf8'
    });
    run(seedScript);
    assert.deepEqual(JSON.parse(run(inspectScript)), ['store', 'desk', 'dispatch', 'report']);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
