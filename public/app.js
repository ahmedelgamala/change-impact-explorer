const element = id => document.getElementById(id);
const select = element('change');
const status = element('status');
const report = element('report');
let changes;
let pending;

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

async function read(url, signal) {
  const response = await fetch(url, { signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function card(app) {
  const section = make('article', 'application');
  const header = make('div', 'application-head');
  const classification = app.hops === 1 ? 'Direct' : 'Indirect';
  header.append(make('h3', '', app.name), make('span', `badge ${classification.toLowerCase()}`, `${classification} · ${app.hops} ${app.hops === 1 ? 'hop' : 'hops'}`));
  const routes = make('ul', 'routes');
  for (const route of app.routes) {
    const item = make('li', 'route');
    route.forEach((name, index) => {
      if (index) {
        const arrow = make('span', 'arrow', '→');
        arrow.setAttribute('aria-hidden', 'true');
        item.append(arrow, make('span', 'sr-only', ' depends on '));
      }
      item.append(make('span', 'node', name));
    });
    routes.append(item);
  }
  section.append(header, routes, make('p', 'verification', `${app.owner} · ${app.check}`));
  return section;
}

function render({ engine, service, applications, evidence }) {
  element('summary-title').textContent = service.name;
  element('owner').textContent = `Rollout owner · ${service.owner ?? 'Unassigned'}`;
  element('check').textContent = service.check ?? '';
  const direct = applications.filter(app => app.hops === 1).length;
  element('direct').textContent = direct;
  element('indirect').textContent = applications.length - direct;
  const results = applications.length ? applications.map(card) : [
    make('p', 'empty', 'No application consumers are recorded for this service. The rollout owner can still run the service check.')
  ];
  element('applications').replaceChildren(...results);
  element('evidence-title').textContent = `${engine} query · ${evidence.rows.length} route ${evidence.rows.length === 1 ? 'row' : 'rows'}`;
  element('query').textContent = evidence.query;
  element('params').textContent = JSON.stringify(evidence.params, null, 2);
  element('rows').textContent = JSON.stringify(evidence.rows, null, 2);
  report.hidden = false;
  status.className = 'sr-only';
  status.textContent = `${applications.length} affected applications. ${direct} direct and ${applications.length - direct} indirect.`;
}

function showError(error) {
  status.className = 'error';
  status.textContent = error.message;
}

async function update() {
  pending?.abort();
  pending = new AbortController();
  element('description').textContent = changes.find(change => change.id === select.value).description;
  report.hidden = true;
  status.className = '';
  status.textContent = 'Tracing dependencies…';
  try {
    render(await read(`/api/impact?service=${encodeURIComponent(select.value)}`, pending.signal));
  } catch (error) {
    if (error.name !== 'AbortError') showError(error);
  }
}

try {
  changes = await read('/api/changes');
  for (const change of changes) {
    const option = make('option', '', change.title);
    option.value = change.id;
    select.append(option);
  }
  select.disabled = false;
  select.addEventListener('change', update);
  await update();
} catch (error) {
  showError(error);
}
