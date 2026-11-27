import { fetchIncidents, ack } from './api.js';

const REFRESH_MS = 2000; // R4

const loader = document.querySelector('[data-testid="loader"]');
const empty = document.querySelector('[data-testid="empty"]');
const list = document.querySelector('[data-testid="incident-list"]');
const updated = document.getElementById('updated');
const errorBox = document.getElementById('error');

// R5: the viewer's own time zone and the viewer's own date order. Intl picks dd/mm for EU locales
// (en-GB, de-DE, pl-PL, en-NZ…) and mm/dd for en-US; we never hard-code an order.
const timeFmt = new Intl.DateTimeFormat(undefined, {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZoneName: 'short',
});

// One <li> per incident id. Rows are kept and reused across refreshes: an acked row stays acked and
// a row is never removed and rebuilt under the pointer.
const rows = new Map();
const acked = new Map(); // id -> ackedAt
const pending = new Set(); // ids with an ack on the way
const failed = new Map(); // id -> error message of the last try

const panel = document.querySelector('[data-testid="incident-panel"]');
const panelAck = panel.querySelector('[data-testid="panel-ack"]');
const part = (id) => document.getElementById(id);
let open = null; // the incident the panel shows; set only by the viewer, never by a refresh

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text; // textContent: API strings are never parsed as HTML
  return node;
}

function ackedMark(at) {
  return el('span', { 'data-testid': 'acked', class: 'acked', title: at }, '✓ acked');
}

function timeEl(iso) {
  return el('time', { datetime: iso, title: iso }, timeFmt.format(new Date(iso)));
}

// R2: a row only opens its panel. It sends nothing, so a click that lands on the wrong row costs
// nothing: the panel names what was opened before anyone can ack it.
function buildRow(i) {
  const li = el('li', { 'data-testid': 'incident-row', 'data-id': i.id, class: `row ${i.severity}`, tabindex: '0', 'aria-haspopup': 'dialog' });
  li.append(
    el('span', { class: 'id' }, i.id),
    el('span', { class: 'sev' }, i.severity),
    el('span', { class: 'what' }, `${i.service} · ${i.region} · ${i.summary}`),
    timeEl(i.openedAt),
    el('span', { class: 'action' }),
  );
  li.addEventListener('click', () => openPanel(i));
  li.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    openPanel(i);
  });
  return li;
}

function openPanel(incident) {
  open = incident;
  part('panel-id').textContent = incident.id;
  part('panel-what').textContent = `${incident.service} · ${incident.region} · ${incident.summary}`;
  part('panel-meta').replaceChildren(`${incident.severity} · opened `, timeEl(incident.openedAt));
  panel.hidden = false;
  drawPanelAction();
  markSelected();
  panel.focus({ preventScroll: true });
}

function closePanel() {
  open = null;
  panel.hidden = true;
  markSelected();
}

function markSelected() {
  for (const [id, li] of rows) li.classList.toggle('selected', id === open?.id);
}

function drawPanelAction() {
  if (!open) return;
  const done = acked.has(open.id);
  const busy = pending.has(open.id);
  panelAck.hidden = done;
  panelAck.disabled = busy;
  panelAck.textContent = busy ? 'Acking…' : `Ack ${open.id}`;
  part('panel-acked').hidden = !done;
  part('panel-error').textContent = failed.get(open.id) ?? '';
  part('panel-error').hidden = !failed.has(open.id);
}

// The id is read once, at the click: opening another incident while this one is on the way cannot
// move the ack to it.
async function onAck(id) {
  pending.add(id);
  failed.delete(id);
  drawPanelAction();
  try {
    const reply = await ack(id); // R2: api.js sends the latest cursor and keeps the receipt
    acked.set(id, reply.ackedAt);
    rows.get(id)?.querySelector('.action').replaceChildren(ackedMark(reply.ackedAt));
  } catch (err) {
    failed.set(id, `Ack failed for ${id}: ${err.message}`);
  } finally {
    pending.delete(id);
    drawPanelAction();
  }
}

panelAck.addEventListener('click', () => open && onAck(open.id));
part('panel-close').addEventListener('click', closePanel);
addEventListener('keydown', (e) => e.key === 'Escape' && closePanel());

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.hidden = !msg;
}

// R1: newest first. Reuse existing rows, add new ones, drop gone ones, and order the list to match
// the API (which answers newest first).
function render(page) {
  const seen = new Set();
  let prev = null;
  for (const i of page.incidents) {
    seen.add(i.id);
    let li = rows.get(i.id);
    if (!li) {
      li = buildRow(i);
      rows.set(i.id, li);
      if (acked.has(i.id)) li.querySelector('.action').append(ackedMark(acked.get(i.id)));
    }
    const want = prev ? prev.nextSibling : list.firstChild;
    if (li !== want) list.insertBefore(li, want);
    prev = li;
  }
  for (const [id, li] of rows) {
    if (!seen.has(id)) {
      li.remove();
      rows.delete(id);
    }
  }
  empty.hidden = page.incidents.length > 0;
  list.hidden = page.incidents.length === 0;
  updated.textContent = `updated ${new Date(page.updatedAt).toLocaleTimeString()}`;
}

// R3 + R4: loader until the first answer, then refresh every 2 s. setTimeout after each answer
// (not setInterval) so a slow answer never stacks requests.
async function tick() {
  try {
    render(await fetchIncidents());
    loader.remove();
    showError('');
  } catch (err) {
    showError(`Could not load incidents: ${err.message}`);
  } finally {
    setTimeout(tick, REFRESH_MS);
  }
}

tick();
