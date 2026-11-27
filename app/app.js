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

// One <li> per incident id. Rows are kept and reused across refreshes, so an acked row stays acked
// and a button the user is about to press is not destroyed and rebuilt under the pointer.
const rows = new Map();
const acked = new Map(); // id -> ackedAt

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text; // textContent: API strings are never parsed as HTML
  return node;
}

function ackedMark(at) {
  return el('span', { 'data-testid': 'acked', class: 'acked', title: at }, '✓ acked');
}

function buildRow(i) {
  const li = el('li', { 'data-testid': 'incident-row', 'data-id': i.id, class: `row ${i.severity}` });
  li.append(
    el('span', { class: 'id' }, i.id),
    el('span', { class: 'sev' }, i.severity),
    el('span', { class: 'what' }, `${i.service} · ${i.region} · ${i.summary}`),
    el('time', { datetime: i.openedAt, title: i.openedAt }, timeFmt.format(new Date(i.openedAt))),
  );
  const slot = el('span', { class: 'action' });
  if (acked.has(i.id)) slot.append(ackedMark(acked.get(i.id)));
  else {
    const btn = el('button', { type: 'button', 'data-testid': 'ack', class: 'ack' }, 'Ack');
    btn.addEventListener('click', () => onAck(i.id, btn, slot));
    slot.append(btn);
  }
  li.append(slot);
  return li;
}

async function onAck(id, btn, slot) {
  btn.disabled = true;
  btn.textContent = 'Acking…';
  try {
    const reply = await ack(id); // R2: api.js sends the latest cursor and keeps the receipt
    acked.set(id, reply.ackedAt);
    slot.replaceChildren(ackedMark(reply.ackedAt));
    showError('');
  } catch (err) {
    btn.disabled = false;
    btn.textContent = 'Ack';
    showError(`Ack failed for ${id}: ${err.message}`);
  }
}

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
    if (!errorBox.textContent.startsWith('Ack')) showError('');
  } catch (err) {
    showError(`Could not load incidents: ${err.message}`);
  } finally {
    setTimeout(tick, REFRESH_MS);
  }
}

tick();
