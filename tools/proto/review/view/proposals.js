// The proposals queue: every proposal of proposals.json, grouped by recipe and confidence, with its status; a row opens
// the place with the proposal shown. Per group: accept every waiting one at once (after opening at least 5, or all if
// fewer), and undo a bulk accept in one step. Server: ../serve.py (/api/proposals).
import { esc } from '/stages/view/util.js';

const $ = s => document.querySelector(s);
const J = async (u, o) => { const r = await fetch(u, o); const d = await r.json(); if (!r.ok) throw new Error(d.error || r.status); return d; };
const post = (u, body = {}) => J(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const CONF = { high: 'high confidence', medium: 'medium confidence', low: 'low confidence' };
const WORD = { waiting: 'waiting', used: 'used', accepted: 'accepted', rejected: 'not right', stale: 'stale' };
const pct = v => v == null ? '–' : `${Math.abs(v).toFixed(1)}%`;
let R = null;
try { const f = JSON.parse(localStorage.getItem('review.pq') || '{}'); for (const [k, v] of Object.entries(f)) if ($(k)) $(k).value = v; } catch (e) {}

async function load() { R = await J('/api/proposals'); draw(); }
function msg(t) { $('#msg').textContent = t; console.info('proposals:', t); }

function draw() {
  const P = R.proposals, by = Object.fromEntries(P.map(p => [p.id, p]));
  const n = st => P.filter(p => p.status === st).length;
  $('#counts').textContent = `${P.length} proposals: ${n('waiting')} waiting, ${n('used')} used, ${n('accepted')} accepted, ${n('rejected')} not right, ${n('stale')} stale`;
  $('#skipped').innerHTML = (R.error ? `<div>${esc(R.error)}</div>` : '') + (R.invalid.length ? `<div>${R.invalid.length} proposal${R.invalid.length === 1 ? ' was skipped because it is' : 's were skipped because they are'} not in the agreed format: ${R.invalid.slice(0, 6).map(b => `${esc(b.id || '#' + b.index)} (${esc(b.why)})`).join('; ')}${R.invalid.length > 6 ? ' …' : ''}</div>` : '');
  const recs = [...new Set(P.map(p => p.recipe))].sort(), cur = $('#fRec').value;
  $('#fRec').innerHTML = '<option value="">every recipe</option>' + recs.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join(''); if (recs.includes(cur)) $('#fRec').value = cur;
  const fs = $('#fSt').value, fc = $('#fConf').value, fr = $('#fRec').value, ft = $('#fText').value.trim().toLowerCase();
  const keep = p => (!fs || p.status === fs) && (!fc || p.confidence === fc) && (!fr || p.recipe === fr) && (!ft || [p.place, p.unit, ...(p.names || [])].join(' ').toLowerCase().includes(ft));
  let html = '';
  for (const G of R.groups) {
    const all = G.ids.map(i => by[i]), rows = all.filter(keep); if (!rows.length && !(G.bulks || []).length) continue;
    if (fc && G.confidence !== fc || fr && G.recipe !== fr) continue;
    const can = G.waiting > 0 && G.opened >= G.need;
    const gate = G.need === 0 ? 'nothing here can be offered' : G.opened >= G.need ? `you have opened ${G.opened} of ${all.filter(p => p.status !== 'stale').length}` : `open ${G.need - G.opened} more of this group (${G.opened} of ${G.need} opened) to accept them all at once`;
    html += `<section class="grp" data-r="${esc(G.recipe)}" data-c="${G.confidence}"><header><h2>${esc(G.recipe)}</h2><span class="pill">${CONF[G.confidence]}</span><span class="hint">${all.length} proposal${all.length === 1 ? '' : 's'}, ${G.waiting} waiting</span><span class="sp"></span>
      <span class="gate">${esc(gate)}</span><button class="ok" data-act="bulk" ${can ? '' : 'disabled'} title="${can ? 'Accept every waiting proposal of this group: their answers are saved as accepted' : esc(gate)}">Accept all waiting in this group (${G.waiting})</button></header>
      ${(G.bulks || []).map(b => `<div class="bulk">Accepted in bulk ${esc(String(b.at).slice(0, 16).replace('T', ' '))}: ${b.proposals.length} proposal${b.proposals.length === 1 ? '' : 's'}, ${b.answers.length} answer${b.answers.length === 1 ? '' : 's'} <button data-act="undo" data-b="${esc(b.id)}">Undo this bulk accept</button></div>`).join('')}
      <table class="pt"><tr><th>place</th><th>steepest before → after</th><th>warnings</th><th>status</th><th>what was done</th><th></th></tr>
      ${rows.map(p => `<tr class="${p.status} ${p.place ? 'open' : ''}" data-id="${esc(p.id)}"><td><b>${esc(p.place || p.unit)}</b> ${esc((p.names || [])[0] || '')}${p.opened ? ' <span class="seen" title="You have opened this one">seen</span>' : ''}</td>
        <td>${pct(p.before.steepest_pct)} → ${pct(p.after.steepest_pct)}</td><td>${p.before.warnings.length} → ${p.after.warnings.length}</td>
        <td><span class="pill ${p.status}">${WORD[p.status]}</span>${p.why ? `<div class="hint">${esc(p.why)}</div>` : ''}</td>
        <td class="reason">${esc(p.reason)}${p.left_open ? `<div class="hint">Still needs you: ${esc(p.left_open)}</div>` : ''}</td>
        <td>${p.status === 'rejected' ? `<button data-act="again" data-id="${esc(p.id)}">Offer it again</button>` : ''}</td></tr>`).join('')}</table></section>`;
  }
  $('#groups').innerHTML = html || '<p class="hint">No proposals match the filter.</p>';
  document.querySelectorAll('tr.open').forEach(tr => tr.onclick = e => { if (e.target.closest('button')) return; const p = by[tr.dataset.id];
    location.href = `/#u=${encodeURIComponent(p.place)}&prop=${encodeURIComponent(p.id)}`; });
  document.querySelectorAll('button[data-act=bulk]').forEach(b => b.onclick = () => bulk(b.closest('section').dataset.r, b.closest('section').dataset.c));
  document.querySelectorAll('button[data-act=undo]').forEach(b => b.onclick = () => undo(b.dataset.b));
  document.querySelectorAll('button[data-act=again]').forEach(b => b.onclick = async () => { try { R = await post(`/api/proposals/${encodeURIComponent(b.dataset.id)}/unreject`); draw(); msg('Offered again.'); } catch (e) { msg('Could not: ' + e.message); } });
}
async function bulk(recipe, confidence) {
  const G = R.groups.find(g => g.recipe === recipe && g.confidence === confidence);
  if (!confirm(`Accept all ${G.waiting} waiting proposals of “${recipe}” (${CONF[confidence]})?\n\nTheir answers are saved as accepted (locked), with the reason “accepted in bulk from proposal ${recipe}”. You can undo this in one step.`)) return;
  try { R = await post('/api/proposals/bulk', { recipe, confidence }); draw(); msg(`Accepted ${R.accepted} proposal${R.accepted === 1 ? '' : 's'} in bulk (${R.bulk}).`); } catch (e) { msg('Bulk accept failed: ' + e.message); }
}
async function undo(bid) {
  if (!confirm('Undo this bulk accept? Its answers are removed from your answers (any you have changed since are kept).')) return;
  try { R = await post(`/api/proposals/bulk/${encodeURIComponent(bid)}/undo`); draw(); msg(`Undone: ${R.removed} answer${R.removed === 1 ? '' : 's'} removed${R.kept.length ? `; kept ${R.kept.length} you changed since (${R.kept.join(', ')})` : ''}.`); } catch (e) { msg('Undo failed: ' + e.message); }
}
for (const id of ['#fSt', '#fConf', '#fRec', '#fText']) $(id).addEventListener(id === '#fText' ? 'input' : 'change', () => {
  try { localStorage.setItem('review.pq', JSON.stringify(Object.fromEntries(['#fSt', '#fConf', '#fRec', '#fText'].map(k => [k, $(k).value])))); } catch (e) {}
  draw(); });
load().catch(e => { console.error(e); $('#groups').innerHTML = `<p class="bad">Failed to load: ${esc(e.message)}</p>`; });
