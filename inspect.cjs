const path = require('node:path');
const { Database } = require('@relate/relate');
const { analyze } = require('./graph.cjs');

const store = path.join(__dirname, 'data', 'change-impact.rl');
const graph = Database.open(store, { readOnly: true }).connect();
const report = analyze(graph, process.argv[2] ?? 'identity');
if (report) console.log(JSON.stringify(report, null, 2));
else {
  console.error('Unknown service.');
  process.exitCode = 1;
}
