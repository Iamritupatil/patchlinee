// Admin: a small page at /admin to see access requests, approve them (sends the invite) and test email,
// plus the JSON endpoints it calls. Every data route needs `Authorization: Bearer <ADMIN_TOKEN>`.
// The page is served by the backend (same origin), so the token never touches the public site.
import { Hono, type Context, type Next } from 'hono'
import { config } from './config.js'
import { safeEqual } from './crypto.js'
import { log } from './log.js'
import { approveRequest, listPlanRequests, sendTestEmail } from './planRequests.js'
import { allow, clientIp } from './ratelimit.js'

export const admin = new Hono()

// Locked-down headers for every admin response: no inline script, no framing, nothing cached.
admin.use('*', async (c, next) => {
  await next()
  c.header(
    'content-security-policy',
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  )
  c.header('x-frame-options', 'DENY')
  c.header('x-content-type-options', 'nosniff')
  c.header('referrer-policy', 'no-referrer')
  c.header('cache-control', 'no-store')
  c.header('x-robots-tag', 'noindex')
})

/** Token check. Wrong guesses are limited per IP (30 per 15 minutes). */
async function requireAdmin(c: Context, next: Next) {
  const token = c.req.header('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  if (config.ADMIN_TOKEN && safeEqual(token, config.ADMIN_TOKEN)) return next()
  if (!allow(`admin:${clientIp((n) => c.req.header(n))}`, 30, 15 * 60 * 1000)) return c.json({ error: 'rate_limited' }, 429)
  return c.json({ error: 'unauthorized' }, 401)
}

// Page and its assets (public: they hold no data).
admin.get('/', (c) => c.html(PAGE))
admin.get('/admin.css', (c) => c.body(CSS, 200, { 'content-type': 'text/css; charset=utf-8' }))
admin.get('/admin.js', (c) => c.body(JS, 200, { 'content-type': 'text/javascript; charset=utf-8' }))

admin.get('/plan-requests', requireAdmin, async (c) => c.json({ requests: await listPlanRequests() }))

// Approve once the plan is set up: emails the requester a single-use connect link and returns it.
admin.post('/plan-requests/:id/approve', requireAdmin, async (c) => {
  const result = await approveRequest(c.req.param('id') ?? '')
  return result ? c.json(result) : c.json({ error: 'not_found' }, 404)
})

admin.post('/test-email', requireAdmin, async (c) => c.json(await sendTestEmail()))

// Spike: does Maritime keep the process running after the HTTP response? Watch `maritime logs -f`.
admin.post('/spike/background', requireAdmin, (c) => {
  const seconds = Math.min(Number(c.req.query('seconds') ?? 180), 600)
  const started = Date.now()
  const timer = setInterval(() => {
    const elapsed = Math.round((Date.now() - started) / 1000)
    log.info('spike heartbeat', { elapsed })
    if (elapsed >= seconds) clearInterval(timer)
  }, 15_000)
  return c.json({ ok: true, seconds })
})

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Patchlinee admin</title>
<link rel="stylesheet" href="/admin/admin.css">
</head>
<body>
<main class="wrap">
  <header class="top">
    <p class="brand">Patchlinee admin</p>
    <h1>Access requests</h1>
  </header>

  <section id="login" class="card" hidden>
    <form id="loginForm">
      <label for="token">Admin token</label>
      <p class="muted">The ADMIN_TOKEN value from your .env file. Kept in this tab only.</p>
      <input id="token" type="password" autocomplete="off" required>
      <button type="submit" class="primary">Sign in</button>
      <p id="loginError" class="error" role="alert" hidden></p>
    </form>
  </section>

  <section id="main" hidden>
    <div class="toolbar">
      <button id="refresh">Refresh</button>
      <button id="testEmail">Send test email</button>
      <span class="spacer"></span>
      <button id="signout" class="ghost">Sign out</button>
    </div>
    <p id="emailResult" class="notice" role="status" hidden></p>
    <p id="summary" class="muted"></p>
    <div id="rows" class="rows"></div>
    <p id="empty" class="muted" hidden>No requests yet.</p>
  </section>
</main>
<script src="/admin/admin.js"></script>
</body>
</html>`

const CSS = `
:root { --bg:#f6f7f9; --card:#fff; --text:#0b0d12; --muted:#5b6170; --line:#e3e6ec; --primary:#1f4bff; --primary-dark:#1238d4;
  --ok:#0f7a3d; --ok-bg:#e5f6ec; --info:#1f4bff; --info-bg:#e8edff; --new:#8a5a00; --new-bg:#fff3d6; --err:#b42318; --err-bg:#fdecea; }
@media (prefers-color-scheme: dark) {
  :root { --bg:#0b0d12; --card:#141821; --text:#eef0f4; --muted:#9aa1b2; --line:#262c38; --primary:#5b7bff; --primary-dark:#4a68e6;
    --ok:#5fd394; --ok-bg:#12301f; --info:#8fa6ff; --info-bg:#1a2347; --new:#f2c463; --new-bg:#33280f; --err:#ff8a80; --err-bg:#3a1714; }
}
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--text); font:15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
.wrap { max-width:880px; margin:0 auto; padding:32px 16px 64px; }
.brand { margin:0; color:var(--muted); font-size:13px; font-weight:600; letter-spacing:.04em; text-transform:uppercase; }
h1 { margin:4px 0 24px; font-size:28px; }
.card { background:var(--card); border:1px solid var(--line); border-radius:16px; padding:20px; }
form { display:flex; flex-direction:column; gap:10px; max-width:420px; }
label { font-weight:600; }
input { padding:10px 12px; border:1px solid var(--line); border-radius:10px; background:var(--bg); color:var(--text); font:inherit; }
button { padding:8px 14px; border:1px solid var(--line); border-radius:999px; background:var(--card); color:var(--text); font:inherit; font-weight:600; cursor:pointer; }
button:hover:not(:disabled) { border-color:var(--muted); }
button:disabled { opacity:.6; cursor:default; }
button.primary { background:var(--primary); border-color:var(--primary); color:#fff; }
button.primary:hover:not(:disabled) { background:var(--primary-dark); }
button.ghost { border-color:transparent; color:var(--muted); }
.toolbar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:16px; }
.spacer { flex:1; }
.muted { color:var(--muted); margin:0 0 12px; }
.error { color:var(--err); margin:0; }
.notice { padding:10px 14px; border-radius:10px; margin:0 0 16px; overflow-wrap:anywhere; }
.notice.ok { background:var(--ok-bg); color:var(--ok); }
.notice.bad { background:var(--err-bg); color:var(--err); }
.rows { display:flex; flex-direction:column; gap:12px; }
.req { background:var(--card); border:1px solid var(--line); border-radius:16px; padding:16px 18px; display:flex; flex-direction:column; gap:8px; }
.head { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.email { font-weight:700; overflow-wrap:anywhere; margin-right:auto; }
.badge { font-size:12px; font-weight:700; padding:2px 10px; border-radius:999px; background:var(--bg); border:1px solid var(--line); }
.badge.ok { background:var(--ok-bg); color:var(--ok); border-color:transparent; }
.badge.info { background:var(--info-bg); color:var(--info); border-color:transparent; }
.badge.new { background:var(--new-bg); color:var(--new); border-color:transparent; }
.meta { color:var(--muted); font-size:13px; margin:0; overflow-wrap:anywhere; }
.note { margin:0; white-space:pre-wrap; overflow-wrap:anywhere; }
.actions { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.link { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
.link code { flex:1; min-width:0; padding:8px 10px; border-radius:8px; background:var(--bg); border:1px solid var(--line); font-size:12px; overflow-wrap:anywhere; }
`

// Plain browser JS. Every value from the database is set with textContent (requests come from the public form).
const JS = String.raw`
(function () {
  var KEY = 'patchline.admin.token';
  var PLAN = { payg: 'Pay as you go', indie: 'Indie', team: 'Team', custom: 'Custom' };
  var $ = function (id) { return document.getElementById(id); };

  function getToken() { try { return sessionStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function setToken(t) { try { if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY); } catch (e) {} }
  function show(view) { $('login').hidden = view !== 'login'; $('main').hidden = view !== 'main'; }

  function api(path, method) {
    return fetch('/admin' + path, { method: method || 'GET', headers: { authorization: 'Bearer ' + getToken() } })
      .then(function (r) {
        if (r.status === 401) { setToken(''); show('login'); throw new Error('That token is not right.'); }
        if (r.status === 429) throw new Error('Too many wrong tokens. Wait 15 minutes.');
        return r.json().then(function (b) { if (!r.ok) throw new Error(b.error || 'Error ' + r.status); return b; });
      });
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function when(ms) { return ms ? new Date(ms).toLocaleString() : ''; }
  function notice(node, ok, text) { node.hidden = false; node.className = 'notice ' + (ok ? 'ok' : 'bad'); node.textContent = text; }

  function status(r) {
    if (r.invite_used_at) return ['Connected', 'ok'];
    if (r.approved_at) return ['Invite sent', 'info'];
    return ['New', 'new'];
  }

  function card(r) {
    var box = el('article', 'req');
    var head = el('div', 'head');
    head.appendChild(el('span', 'email', r.email));
    head.appendChild(el('span', 'badge', PLAN[r.plan] || r.plan));
    var s = status(r);
    head.appendChild(el('span', 'badge ' + s[1], s[0]));
    box.appendChild(head);

    var meta = 'Requested ' + when(r.created_at);
    if (r.app) meta += ' · ' + r.app;
    if (r.approved_at) meta += ' · approved ' + when(r.approved_at);
    if (r.invite_used_at) meta += ' · connected ' + when(r.invite_used_at) + (r.tenant_id ? ' (app ' + r.tenant_id + ')' : '');
    else if (r.invite_expires && r.invite_expires < Date.now()) meta += ' · invite expired';
    box.appendChild(el('p', 'meta', meta));
    if (r.note) box.appendChild(el('p', 'note', r.note));

    if (!r.invite_used_at) {
      var actions = el('div', 'actions');
      var btn = el('button', r.approved_at ? '' : 'primary', r.approved_at ? 'Send a new invite' : 'Approve and send invite');
      var out = el('div', 'link');
      btn.addEventListener('click', function () {
        if (r.approved_at && !confirm('Send a new invite link? The old link stops working.')) return;
        btn.disabled = true;
        api('/plan-requests/' + encodeURIComponent(r.id) + '/approve', 'POST')
          .then(function (res) {
            out.textContent = '';
            out.appendChild(el('code', '', res.link));
            var copy = el('button', '', 'Copy link');
            copy.addEventListener('click', function () {
              navigator.clipboard.writeText(res.link).then(function () { copy.textContent = 'Copied'; });
            });
            out.appendChild(copy);
            out.appendChild(el('span', 'meta', res.emailed ? 'Emailed to them.' : 'Not emailed. Send them this link yourself.'));
            btn.textContent = 'Send a new invite';
            btn.className = '';
            r.approved_at = Date.now();
          })
          .catch(function (e) { out.textContent = ''; out.appendChild(el('span', 'error', e.message)); })
          .then(function () { btn.disabled = false; });
      });
      actions.appendChild(btn);
      box.appendChild(actions);
      box.appendChild(out);
    }
    return box;
  }

  function load() {
    return api('/plan-requests').then(function (b) {
      show('main');
      var rows = $('rows');
      rows.textContent = '';
      var list = b.requests || [];
      list.forEach(function (r) { rows.appendChild(card(r)); });
      $('empty').hidden = list.length > 0;
      var fresh = list.filter(function (r) { return !r.approved_at; }).length;
      $('summary').textContent = list.length + ' requests · ' + fresh + ' waiting for approval';
    });
  }

  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    $('loginError').hidden = true;
    setToken($('token').value.trim());
    load().catch(function (err) { $('loginError').hidden = false; $('loginError').textContent = err.message; });
  });
  $('refresh').addEventListener('click', function () { load().catch(function (e) { alert(e.message); }); });
  $('signout').addEventListener('click', function () { setToken(''); $('token').value = ''; show('login'); });
  $('testEmail').addEventListener('click', function () {
    var b = $('testEmail');
    b.disabled = true;
    api('/test-email', 'POST')
      .then(function (r) {
        if (r.ok) notice($('emailResult'), true, 'Test email sent. Check the inbox for PLAN_REQUEST_TO.');
        else notice($('emailResult'), false, 'Email failed: ' + r.error);
      })
      .catch(function (e) { notice($('emailResult'), false, e.message); })
      .then(function () { b.disabled = false; });
  });

  if (getToken()) load().catch(function () { show('login'); });
  else show('login');
})();
`
