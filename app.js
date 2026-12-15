'use strict';
const $ = id => document.getElementById(id);
const STORE = 'https://dpaste.com/';
// The grid on the start page: one real raid without names. Damage or healing per pull from 0 to z, measured within each role.
const COLORS = { D: '#ff7d0a', H: '#abd473', M: '#69ccf0', P: '#f58cba', I: '#ffffff', R: '#fff569', S: '#4f9bff', W: '#a79be0', A: '#c79c6e' };
const RAIDERS = 'DDHHHMMMPPIRRSSSSWAA';
const PULLS = [['Bandalar', 'wv7v-ssyzuwqadzlzuzu zxquzcovywrrogzquwzy*'], ['Ancient of Decay', 'zimtz5twfzqzw8e0khzj v7tvrzerztzzq6poouqr zbowzzjtoziuzcjuiyvv*'],
  ['Time-Lost Battalion', 'z5muxsizrrzztiotozx2 b3nyqzitzzyxvgorqrzt z6ofztf5vupz76zsslxv'], ['Old Gloomlurker', 't6ryzzowztzzx-tstxxy z5ppzrlmurzzpdnkqwxv*'],
  ['Gharalis', 'z4mszu4vxxzzbevpswyx*'],
  ['Kathris the Haunted', 'vmrpuzezzvyynhzvkvyz ztmtvykzqmpsjhzmqyzv zvuuvzixzzzuojwtpwzu zppswylzqxtxtizrsuzn ztktwzloyvwupfzrrvwz zsouzylwwrtxrczqruzz*'],
  ['Time-Lost Battalion', 'z6eryzkrqzuzuezdrrqt z4mzhzihvsszt6zqstx8 z4nlzxivtmnzi6zrpdcy z1jyz6jljpyothzoppxz z4qyztjmoqjyjiztbruz z5nvzyhtsenzsizrttsu']];
let worker, docs = [], raw = [], current = null, links = {}, started = 0, from = .08, source = 'log';

const cells = [];
for (const [boss, rows] of PULLS) rows.split(' ').forEach((row, n) => {
  const label = document.createElement('span');
  label.textContent = n ? '' : boss; if (!n) label.className = 'first';
  $('raid').append(label);
  RAIDERS.split('').forEach((c, i) => {
    const x = document.createElement('i'), v = row[i] === '-' ? 0 : parseInt(row[i], 36) / 35;
    x.style.setProperty('--c', COLORS[c]); x.style.setProperty('--v', Math.round(8 + 92 * v ** 2.4) + '%'); x.style.setProperty('--n', i);
    if (!n) x.className = 'first';
    cells.push([x, i]); $('raid').append(x);
  });
  const end = document.createElement('b');
  end.textContent = row.endsWith('*') ? 'Kill' : ''; if (!n) end.className = 'first';
  $('raid').append(end);
});
// The grid doubles as the progress display: raiders light up from left to right.
function bars(p) { for (const [x, i] of cells) x.classList.toggle('off', p != null && i / RAIDERS.length >= p); }

/* ---------- making sheets ---------- */
function show(id) { for (const x of ['home', 'view']) $(x).hidden = x !== id; }
function busy(text, p) {
  $('drop').hidden = text != null; $('busy').hidden = text == null;
  if (text != null) { $('what').textContent = text; $('fill').style.width = p * 100 + '%'; $('error').hidden = true; $('choose').hidden = true; bars(p); } else bars(null);
}
function fail(text) { busy(null); $('error').textContent = text; $('error').hidden = false; show('home'); }

function getWorker() {
  if (worker) return worker;
  worker = new Worker('worker.js?v=bb6db092');
  worker.onerror = () => { worker = null; fail('The app could not start. Check your connection and reload the page.'); };
  worker.onmessage = ({ data: m }) => {
    if (m.type === 'ready' && started) busy(`Reading the ${source}`, from);
    if (m.type === 'progress') busy(`Reading the ${source}`, from + m.p / 100 * (.8 - from));
    if (m.type === 'stage') busy(`Making the sheets for ${m.zone}` + (m.of > 1 ? ` (${m.n} of ${m.of})` : ''), .8 + .18 * (m.n - .5) / m.of);
    if (m.type === 'error') { started = 0; if (m.text.startsWith('The app')) worker = null; fail(m.text); }
    if (m.type === 'excelerror') message('No Excel file', m.text);
    if (m.type === 'excel') save(m.bytes, m.name);
    if (m.type === 'done') finished(m.docs);
  };
  return worker;
}
function start(file) {
  if (!file || started) return;
  started = 1; links = {}; from = .08; source = 'log';
  busy('Starting up. The first time takes a little longer.', .03);
  getWorker().postMessage({ log: file });
}
function askSignIn(code) {
  message('Sign in to Warcraft Logs', 'Warcraft Logs only gives reports to people who are signed in. You sign in on their own site, press Authorize, and come straight back here. A free account is enough, and this app never sees your password.',
    null, () => WCL.signIn(code).catch(() => message('Sign in to Warcraft Logs', 'The sign-in page could not be opened. Reload this page and try again.')), 'Sign in');
}
async function startReport(code) {
  if (started) return;
  if (!WCL.token()) return askSignIn(code);
  started = 1; links = {}; from = .45; source = 'report';
  getWorker();                                    // starts up while the report loads
  busy('Loading the report from Warcraft Logs', .03);
  try {
    const file = await REPORT.load(code, p => busy('Loading the report from Warcraft Logs', .03 + p * .42));
    if (started) getWorker().postMessage({ log: file });
  } catch (e) { started = 0; fail(e.message); if (!WCL.token()) askSignIn(code); }
  $('signout').hidden = !WCL.token();
}
function finished(texts) {
  started = 0; busy(null);
  raw = texts; docs = texts.map(t => check(JSON.parse(t)));
  if (!docs.length) return fail(source === 'report' ? 'No raid or dungeon with boss fights was found in this report.' : 'No boss fight was found in this log. Choose the log from the raid itself; the biggest file is usually the right one.');
  if (docs.length === 1) return open(0);
  $('choose').replaceChildren('This log has more than one raid. Which one do you want to see?', ...docs.map((d, n) => {
    const b = document.createElement('button'); b.textContent = d.title + ', ' + d.when; b.onclick = () => open(n); return b;
  }));
  $('choose').hidden = false;
}
function open(n) { current = n; render(docs[n]); $('share').hidden = $('excel').hidden = false; $('back').textContent = docs.length > 1 ? 'Back' : 'New raid'; }
function save(bytes, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/* ---------- showing sheets ---------- */
// A shared document comes from the internet: accept only the exact shape, and show every value as plain text.
const hex = x => typeof x === 'string' && /^[0-9A-Fa-f]{6}$/.test(x) ? x : '';
const px = x => Math.min(2000, Math.max(0, Math.round(Number(x)) || 0));
const str = x => String(x ?? '').slice(0, 5000);
function check(d) {
  if (!d || d.app !== 'RaidSheets' || !Array.isArray(d.books) || !Array.isArray(d.styles)) throw new Error('not a raid sheet');
  if (d.version > 1) throw new Error('made with a newer version, reload the page');
  return {
    title: str(d.title).slice(0, 80), when: str(d.when).slice(0, 40),
    styles: d.styles.map(([bg, color, size, flags]) => ({ bg: hex(bg), color: hex(color), size: px(size), flags: str(flags).replace(/[^bircew]/g, '') })),
    books: d.books.slice(0, 6).map(b => ({ name: str(b.name).slice(0, 20), sheets: b.sheets.slice(0, 60).map(s => ({
      name: str(s.name).slice(0, 40), color: hex(s.color) || '888888', freeze: [px(s.freeze[0]), px(s.freeze[1])],
      widths: s.widths.slice(0, 200).map(px), heights: s.heights.slice(0, 20000).map(px), rows: s.rows.slice(0, 20000) })) })),
  };
}
// The sheets are made in light colors, for Excel. On screen they are turned into a dark version of the same colors.
const GROUND = [19, 22, 24], rgb = h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, w) => a.map((x, i) => Math.round(x + (b[i] - x) * w)), css = c => `rgb(${c})`, light = c => (c[0] * 3 + c[1] * 6 + c[2]) / 10;
function dark(st) {
  if (st.css) return st.css;
  const bg = st.bg ? rgb(st.bg) : null, fg = st.color ? rgb(st.color) : null, grey = c => Math.max(...c) - Math.min(...c) < 24;
  let back = '', text = '';
  if (bg && st.color.toUpperCase() === '111111') { back = css(mix(GROUND, bg, .15)); text = css(bg); }        // a raider: name in class color
  else {
    if (bg && light(bg) < 110) back = 'rgb(35,39,43)';   // headers
    else if (bg && grey(bg)) back = css(mix(GROUND, [255, 255, 255], Math.min(.06, (255 - Math.min(...bg)) / 255)));
    else if (bg) back = css(mix(GROUND, bg, Math.min(.45, (255 - Math.min(...bg)) / 255 * 1.05)));            // the stronger the tint, the more of it
    if (fg && !(bg && light(bg) < 110)) text = grey(fg) ? (light(fg) > 80 ? '#9b9d9c' : '') : css(mix(fg, [255, 255, 255], .5));
  }
  return st.css = { back, text };
}
function table(d, s) {
  const t = document.createElement('table'), cg = document.createElement('colgroup'), body = document.createElement('tbody');
  for (const w of s.widths) { const c = document.createElement('col'); c.style.width = w + 'px'; cg.append(c); }
  const [fr, fc] = s.freeze, sum = (a, n) => a.slice(0, n).reduce((x, y) => x + y, 0);
  s.rows.forEach((row, r) => {
    const tr = document.createElement('tr'); tr.style.height = s.heights[r] + 'px';
    const textAt = i => Array.isArray(row[i]) ? str(row[i][1]) : '';
    for (let i = 0; i < s.widths.length; i++) {
      const td = document.createElement('td'), cell = row[i], v = textAt(i);
      const st = d.styles[Array.isArray(cell) ? cell[0] : cell ?? 0] || d.styles[0], cls = [...st.flags];
      const look = dark(st);
      if (look.back) td.style.background = look.back;
      if (look.text) td.style.color = look.text;
      if (st.size) td.style.fontSize = Math.min(st.size, 40) + 'px';
      if (v && !/[wrce]/.test(st.flags) && !textAt(i + 1)) cls.push('o');
      if (r < fr || i < fc) {
        cls.push('s');
        if (r < fr) { cls.push('t'); td.style.top = sum(s.heights, r) + 'px'; }
        if (i < fc) { td.style.left = sum(s.widths, i) + 'px'; if (r < fr) cls.push('k'); }
      }
      td.className = cls.join(' ');
      if (Array.isArray(cell) && cell[2]) td.title = str(cell[2]);
      if (st.flags.includes('r')) { const x = document.createElement('span'); x.textContent = v; td.append(x); } else td.textContent = v;
      tr.append(td);
    }
    body.append(tr);
  });
  t.append(cg, body);
  return t;
}
function pressed(box, b) { for (const x of box.children) x.setAttribute('aria-pressed', x === b); }
function render(d) {
  $('title').textContent = d.title + ', ' + d.when; document.title = d.title + ' ' + d.when;
  const last = {};
  $('books').replaceChildren(...d.books.map(b => {
    const x = document.createElement('button'); x.textContent = b.name;
    x.onclick = () => {
      pressed($('books'), x);
      $('tabs').replaceChildren(...b.sheets.map((s, n) => {
        const y = document.createElement('button'); y.textContent = s.name; y.style.setProperty('--c', '#' + s.color);
        y.onclick = () => { last[b.name] = n; pressed($('tabs'), y); $('sheet').replaceChildren(table(d, s)); $('sheet').scrollTo(0, 0); };
        return y;
      }));
      $('tabs').children[last[b.name] || 0].click();
    };
    return x;
  }));
  show('view'); $('books').firstChild.click();
}

/* ---------- links ---------- */
function message(title, text, link, ask, yes) {
  $('dtitle').textContent = title; $('dtext').textContent = text;
  $('drow').hidden = !link; $('dlink').value = link || ''; $('dcopy').textContent = 'Copy';
  $('dok').hidden = !ask; $('dok').onclick = ask || null; $('dok').textContent = yes || 'Create link'; $('dclose').textContent = ask ? 'Cancel' : 'Close';
  if (!$('dialog').open) $('dialog').showModal();
}
async function copy(text, button) {
  try { await navigator.clipboard.writeText(text); button.textContent = 'Copied'; } catch { button.textContent = 'Press Ctrl+C'; }
}
const DONE = 'Anyone with this link can open the sheets, without an account. It works for one year.';
function share() {
  if (links[current]) return message('Your link', DONE, links[current]);
  message('Share this raid?', 'Anyone with the link can see every raider\'s name and numbers. The sheets are stored on dpaste.com for one year and you can\'t delete them earlier. Your combat log is not uploaded.', null, upload);
}
async function upload() {
  const n = current;
  message('Creating the link', 'This takes a few seconds.');
  try {
    if (new Blob([raw[n]]).size > 1000000) throw new Error('These sheets are too big to share this way. Use the Excel button and share that file.');
    const r = await fetch(STORE + 'api/v2/', { method: 'POST', body: new URLSearchParams({ content: raw[n], syntax: 'json', title: docs[n].title + ' ' + docs[n].when, expiry_days: 365 }) });
    if (r.status === 429) throw new Error('Too many links were made in a short time. Wait a minute and try again.');
    const id = ((await r.text()).trim().match(/^https:\/\/dpaste\.com\/([A-Za-z0-9]+)$/) || [])[1];
    if (!r.ok || !id) throw new Error('dpaste.com did not accept the sheets (' + r.status + '). Try again later, or use the Excel button.');
    links[n] = location.origin + location.pathname + '#' + id;
    message('Your link is ready', DONE, links[n]);
  } catch (e) {
    message('No link was made', e instanceof TypeError ? 'dpaste.com could not be reached. Check your connection and try again.' : e.message);
  }
}
// '#ABC123' is a shared raid, '#raid=name' one that is stored with the app.
function parse(text) {
  const t = text.trim(), h = t.includes('#') ? t.slice(t.indexOf('#') + 1) : t, own = h.match(/^raid=([a-z0-9-]{1,80})$/);
  if (own) return { hash: h, url: `raids/${own[1]}.json` };
  return /^[A-Za-z0-9]{6,16}$/.test(h) ? { hash: h, url: `${STORE}${h}.txt` } : null;
}
async function route() {
  const x = parse(location.hash);
  if (!x) { show('home'); document.title = 'Raid Sheets for WoW Forever'; return; }
  show('home'); busy('Opening the shared raid', .5);
  try {
    const r = await fetch(x.url);
    if (!r.ok) throw new Error(r.status === 404 ? 'This link does not exist or has expired.' : 'The raid could not be loaded (' + r.status + '). Try again later.');
    const text = await r.text();
    let d; try { d = check(JSON.parse(text)); } catch (e) { throw new Error('This link is not a raid sheet. (' + e.message + ')'); }
    busy(null); $('share').hidden = $('excel').hidden = true; $('back').textContent = 'Make your own'; current = null; render(d);
  } catch (e) { fail(e instanceof TypeError ? 'The raid could not be loaded. Check your connection and try again.' : e.message); }
}

/* ---------- controls ---------- */
$('pick').onclick = () => { getWorker(); $('file').click(); };
$('file').onchange = e => { start(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); $('drop').classList.add('over'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').classList.remove('over'); });
addEventListener('drop', e => { e.preventDefault(); $('drop').classList.remove('over'); if ($('view').hidden) start(e.dataTransfer.files[0]); });
$('copypath').onclick = e => copy($('path').textContent, e.target);
$('openform').onsubmit = e => {
  e.preventDefault(); const text = $('link').value, report = REPORT.parse(text), x = parse(text);
  if (report) { if (location.hash) history.replaceState(null, '', location.pathname); return startReport(report.code); }
  if (!text.trim()) return $('link').focus();
  if (!x) return fail('That is not a link to a Warcraft Logs report or to raid sheets. Copy the whole address and try again.');
  if (location.hash.slice(1) === x.hash) route(); else location.hash = x.hash;
};
$('back').onclick = () => { if (location.hash) location.hash = ''; else { show('home'); document.title = 'Raid Sheets for WoW Forever'; $('choose').hidden = docs.length < 2; } };
$('share').onclick = share;
$('excel').onclick = () => {
  const d = docs[current], name = `${d.title} ${d.when.replace(':', '')}.xlsx`;
  d.books.forEach(b => worker.postMessage({ excel: [current, b.name], name: b.name + ' ' + name }));
};
$('dcopy').onclick = e => { $('dlink').select(); copy($('dlink').value, e.target); };
$('dclose').onclick = () => $('dialog').close();
addEventListener('hashchange', route);
$('signout').onclick = () => { WCL.signOut(); $('signout').hidden = true; };
$('signout').hidden = !WCL.token();
WCL.returned().then(code => { $('signout').hidden = !WCL.token(); if (code) startReport(code); else route(); }, e => fail(e.message));
