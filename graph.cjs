const { Database } = require('@relate/relate');
const { version } = require('@relate/relate/package.json');

const changes = [
  { id: 'identity', title: 'Rotate signing keys', description: 'Move token signing to a new key and verify that consumers accept tokens from both keys during rollout.' },
  { id: 'gateway', title: 'Update the API Gateway', description: 'Deploy new request routing and verify the applications that depend on the gateway.' },
  { id: 'archive', title: 'Upgrade the Archive Worker', description: 'Update an internal worker with no registered application consumers.' },
];

const seed = `
CREATE
  (trust:Team {name:'Identity Platform'}),
  (edge:Team {name:'Edge Platform'}),
  (retail:Team {name:'Commerce'}),
  (care:Team {name:'Customer Operations'}),
  (delivery:Team {name:'Fulfillment'}),
  (data:Team {name:'Data Operations'}),
  (identity:Service {id:'identity', name:'Identity Service', check:'Confirm that tokens signed with both keys validate.'}),
  (gateway:Service {id:'gateway', name:'API Gateway', check:'Canary the new routing and inspect error rates.'}),
  (policy:Service {id:'policy', name:'Policy Service'}),
  (audit:Service {id:'audit', name:'Audit Bridge'}),
  (archive:Service {id:'archive', name:'Archive Worker', check:'Run one archive job and verify its output.'}),
  (store:Application {id:'store', name:'Storefront', check:'Sign in and complete a test checkout.'}),
  (desk:Application {id:'desk', name:'Support Console', check:'Open a customer profile with a newly signed token.'}),
  (dispatch:Application {id:'dispatch', name:'Dispatch Portal', check:'Confirm operator login and dispatch a test order.'}),
  (report:Application {id:'report', name:'Reporting Studio', check:'Open a saved report and verify access controls.'}),
  (identity)-[:OWNED_BY]->(trust), (gateway)-[:OWNED_BY]->(edge),
  (archive)-[:OWNED_BY]->(data), (store)-[:OWNED_BY]->(retail),
  (desk)-[:OWNED_BY]->(care), (dispatch)-[:OWNED_BY]->(delivery),
  (report)-[:OWNED_BY]->(data),
  (store)-[:DEPENDS_ON]->(identity), (store)-[:DEPENDS_ON]->(gateway),
  (desk)-[:DEPENDS_ON]->(identity), (desk)-[:DEPENDS_ON]->(identity),
  (dispatch)-[:DEPENDS_ON]->(gateway), (dispatch)-[:DEPENDS_ON]->(policy),
  (report)-[:DEPENDS_ON]->(audit), (audit)-[:DEPENDS_ON]->(policy),
  (gateway)-[:DEPENDS_ON]->(identity), (policy)-[:DEPENDS_ON]->(identity),
  (policy)-[:DEPENDS_ON]->(audit)
`;

const serviceQuery = `
MATCH (service:Service {id: $serviceId})
OPTIONAL MATCH (service)-[:OWNED_BY]->(owner:Team)
RETURN service.name AS name, service.check AS check, owner.name AS owner
`.trim();

const impactQuery = `
MATCH path = (app:Application)-[:DEPENDS_ON*1..5]->(service:Service {id: $serviceId})
WHERE all(node IN nodes(path) WHERE single(other IN nodes(path) WHERE other = node))
MATCH (app)-[:OWNED_BY]->(owner:Team)
RETURN DISTINCT app.id AS id, app.name AS name, owner.name AS owner, app.check AS check,
       length(path) AS hops, [node IN nodes(path) | node.name] AS route
ORDER BY hops, name, route
`.trim();

function openGraph(location) {
  const db = Database.open(location);
  const conn = db.connect();
  if (Number(conn.query('MATCH (n) RETURN count(n) AS count').single().count) === 0) {
    conn.query(seed);
    if (location !== ':memory:') db.checkpoint();
  }
  return conn;
}

function analyze(conn, id) {
  const params = { serviceId: id };
  const [service] = conn.query(serviceQuery, params).rows;
  if (!service) return null;
  const routes = conn.query(impactQuery, params).rows.map(row => ({ ...row, hops: Number(row.hops) }));
  const applications = new Map();
  for (const { id, name, owner, check, hops, route } of routes) {
    if (!applications.has(id)) applications.set(id, { id, name, owner, check, hops, routes: [] });
    applications.get(id).routes.push(route);
  }
  return {
    engine: `Relate ${version}`, service, applications: [...applications.values()],
    evidence: { query: impactQuery, params, rows: routes }
  };
}

module.exports = { openGraph, analyze, changes };
