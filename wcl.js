'use strict';
// Reads reports through the official Warcraft Logs API. People sign in on warcraftlogs.com itself (OAuth with PKCE),
// so this app never sees a password and holds no secret. The client id below is public by design.
const WCL = (() => {
  const CLIENT = '01a278b9-012e-712f-9d23-e8c2c2b35c5b', AUTH = 'https://www.warcraftlogs.com/oauth/', KEY = 'wcl-token';
  // Warcraft Logs always sends people back to Raid Sheets; a sign-in that began on another app here is passed on to it.
  const here = location.pathname.replace(/index\.html$/, ''), home = location.origin + here;
  const landing = location.hostname.endsWith('.github.io') ? location.origin + '/raid-sheets/' : home;
  const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const random = () => b64(crypto.getRandomValues(new Uint8Array(48)));

  function token() {
    try { const t = JSON.parse(localStorage.getItem(KEY)); return t && t.until > Date.now() + 60000 ? t.value : null; } catch { return null; }
  }
  function signOut() { localStorage.removeItem(KEY); }
  async function signIn(then) {
    const verifier = random(), state = random();
    sessionStorage.setItem('wcl-login', JSON.stringify({ verifier, state, then, back: here }));
    const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    location.href = AUTH + 'authorize?' + new URLSearchParams({ client_id: CLIENT, response_type: 'code', redirect_uri: landing, state,
      code_challenge: challenge, code_challenge_method: 'S256' });
  }
  // Called on every page load. Gives back what the person was doing before signing in, or null.
  async function returned() {
    let login; try { login = JSON.parse(sessionStorage.getItem('wcl-login')); } catch {}
    const back = login && login.back !== here && /^\/[\w-]+\/$/.test(login.back) ? login.back : null;
    let then; try { then = await finish(login); } catch (e) { if (!back) throw e; then = null; }
    if (!back || then === undefined) return then ?? null;
    location.replace(back + (then === null ? '#signin=no' : '#report=' + encodeURIComponent(then)));
    return new Promise(() => {});
  }
  async function finish(login) {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return undefined;
    history.replaceState(null, '', home);
    sessionStorage.removeItem('wcl-login');
    if (q.has('error')) throw new Error('Warcraft Logs did not give access. You can try again, or choose a log file instead.');
    if (!login || login.state !== q.get('state')) throw new Error('The sign-in was interrupted. Paste the link again.');
    const r = await fetch(AUTH + 'token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', client_id: CLIENT,
      redirect_uri: landing, code_verifier: login.verifier, code: q.get('code') }) });
    if (!r.ok) throw new Error('Warcraft Logs refused the sign-in (' + r.status + '). Try again.');
    const t = await r.json();
    localStorage.setItem(KEY, JSON.stringify({ value: t.access_token, until: Date.now() + t.expires_in * 1000 }));
    return login.then || '';
  }
  // Asking for the time left costs the person nothing.
  async function limit() {
    let min = 60;
    try {
      const r = await fetch('https://forever.warcraftlogs.com/api/v2/user', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
        body: JSON.stringify({ query: '{ rateLimitData { userPointsResetIn pointsResetIn } }' }) });
      const d = (await r.json()).data.rateLimitData;
      min = Math.max(1, Math.ceil(Math.min(d.userPointsResetIn, d.pointsResetIn) / 60));
    } catch {}
    return new Error(`The Warcraft Logs limit for this hour is used up. Try again in ${min} minute${min === 1 ? '' : 's'}, or use a log file.`);
  }
  async function query(host, text, variables, again = 2) {
    let r;
    try {
      r = await fetch(`https://${host}.warcraftlogs.com/api/v2/user`, { method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() }, body: JSON.stringify({ query: text, variables }) });
    } catch (e) {
      if (again) return query(host, text, variables, again - 1);
      throw new Error('Warcraft Logs could not be reached. Check your connection and try again.');
    }
    if (r.status >= 500 && again) { await new Promise(f => setTimeout(f, 1500)); return query(host, text, variables, again - 1); }
    const body = await r.text(); let j; try { j = JSON.parse(body); } catch {}
    if (r.status === 401 && /opted|rate limit/i.test(body)) throw new Error('Warcraft Logs does not let this app read reports right now. Choose a log file instead.');
    if (r.status === 401) { signOut(); throw new Error('Your Warcraft Logs sign-in has ended. Open the link again to sign in.'); }
    if (r.status === 429) throw await limit();
    if (!r.ok || !j) throw new Error('Warcraft Logs answered with an error (' + r.status + '). Try again later.');
    if (j.errors) {
      const m = String(j.errors[0].message);
      if (/points|rate limit/i.test(m)) throw await limit();
      throw new Error(/permission/i.test(m) ? 'This report is private, and your Warcraft Logs account can\'t open it.' : /does not exist/i.test(m) ? 'Warcraft Logs has no WoW Forever report with this link.' : 'Warcraft Logs: ' + m);
    }
    return j.data;
  }
  return { token, signIn, signOut, returned, query };
})();
