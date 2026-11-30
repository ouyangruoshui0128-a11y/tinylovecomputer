// love.exe gift site: Cloudflare Pages advanced-mode worker.
// Bindings required in the Pages project settings:
//   KV namespace  GIFTS
//   Secrets       ADMIN_KEY   (password for /admin)
//                 ACCESS_CODE (code printed on the buyer's PDF, needed to publish)

const MAX_BODY = 12 * 1024 * 1024;
const MAX_IMG = 3 * 1024 * 1024;          // per photo, as base64 text
const DAILY_LIMIT = 12;                    // publishes per IP per day
const EDIT_DAYS = 7;
const IMG_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const str = (v, n) => (typeof v === 'string' ? v : '').replace(/\r/g, '').slice(0, n);
const safe = o => JSON.stringify(o).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16));
const rand = n => { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; const b = crypto.getRandomValues(new Uint8Array(n)); return [...b].map(x => a[x % a.length]).join(''); };
function same(a, b) { a = String(a || ''); b = String(b || ''); if (!a || !b || a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }

function img(v) { const s = typeof v === 'string' ? v : ''; return s.length <= MAX_IMG && IMG_RE.test(s) ? s : ''; }

// Whitelist and trim everything the buyer sends.
function clean(d) {
  if (!d || typeof d !== 'object') throw new Error('Missing gift details.');
  const theme = d.theme === 'xmas' ? 'xmas' : 'love';
  const to = str(d.to, 40).trim(), from = str(d.from, 40).trim();
  if (!to || !from) throw new Error('Add both names.');
  const since = new Date(str(d.since, 30));
  if (isNaN(since)) throw new Error('Add the date you got together.');
  const dd = String(since.getUTCDate()).padStart(2, '0'), mm = String(since.getUTCMonth() + 1).padStart(2, '0');
  const photos = (Array.isArray(d.photos) ? d.photos : []).slice(0, 3)
    .map(p => ({ title: str(p && p.title, 60), note: str(p && p.note, 120), src: img(p && p.src) }))
    .filter(p => p.src);
  if (!photos.length) throw new Error('Add at least one photo.');
  const s = d.secret || {};
  const secret = { title: str(s.title, 60) || 'Our secret', note: str(s.note, 120), src: img(s.src), kind: 'night' };
  const quiz = (Array.isArray(d.quiz) ? d.quiz : []).slice(0, 3).map(q => {
    const o = (Array.isArray(q && q.o) ? q.o : []).slice(0, 3).map(x => str(x, 50).trim());
    return { q: str(q && q.q, 90).trim(), o, a: Math.max(0, Math.min(2, Number(q && q.a) || 0)) };
  }).filter(q => q.q && q.o.length === 3 && q.o.every(Boolean));
  const out = {
    theme, to, from, since: since.toISOString(), code: dd + mm,
    codeHint: str(d.codeHint, 60) || 'The day we got together, DDMM',
    photos, secret,
    letter: str(d.letter, 1500).trim() || `Hi ${to},\n\nI made you a tiny computer.\n\n${from}`,
    question: str(d.question, 80).trim() || (theme === 'xmas' ? 'will you spend Christmas with me?' : 'will you be my Valentine?'),
    yes: str(d.yes, 160).trim() || 'Best answer.',
    final: str(d.final, 300).trim() || 'Every app on this computer was made for one person.\nThanks for opening all of them.',
    sign: str(d.sign, 40).trim() || `Love, ${from}`,
    petName: str(d.petName, 16).trim() || 'Mochi',
    music: ''
  };
  if (quiz.length) out.quiz = quiz;
  return out;
}

async function publish(req, env, url) {
  if (+(req.headers.get('content-length') || 0) > MAX_BODY) return json({ error: 'That is too large. Use fewer or smaller photos.' }, 413);
  let body; try { body = await req.json(); } catch { return json({ error: 'Could not read the gift details.' }, 400); }
  if (!env.ACCESS_CODE || String(body.access || '').trim().toUpperCase() !== String(env.ACCESS_CODE).trim().toUpperCase())
    return json({ error: 'The access code is not right. It is printed on the PDF you downloaded from Etsy.' }, 403);

  const ip = req.headers.get('cf-connecting-ip') || 'x';
  const day = new Date().toISOString().slice(0, 10);
  const rk = `rl:${ip}:${day}`;
  const used = +(await env.GIFTS.get(rk) || 0);
  if (used >= DAILY_LIMIT) return json({ error: 'Too many gifts published today from this connection. Try again tomorrow.' }, 429);

  let data; try { data = clean(body.data); } catch (e) { return json({ error: e.message }, 400); }

  let code = String(body.code || '').toLowerCase(), meta = null;
  if (code) {
    meta = await env.GIFTS.get('m:' + code, 'json');
    const fresh = meta && (Date.now() - meta.created) < EDIT_DAYS * 864e5;
    if (!meta || !same(meta.edit, body.edit) || !fresh) return json({ error: 'This gift can no longer be edited here. Message the shop and we will help.' }, 403);
  } else {
    do { code = rand(8); } while (await env.GIFTS.get('m:' + code));
    meta = { created: Date.now(), edit: rand(16) };
  }
  meta = { ...meta, updated: Date.now(), order: String(body.order || '').slice(0, 30), to: data.to, from: data.from, theme: data.theme };
  await env.GIFTS.put('g:' + code, JSON.stringify(data));
  await env.GIFTS.put('m:' + code, JSON.stringify(meta), { metadata: { order: meta.order, to: meta.to, from: meta.from, theme: meta.theme, created: meta.created } });
  await env.GIFTS.put(rk, String(used + 1), { expirationTtl: 172800 });
  return json({ code, edit: meta.edit, url: `${url.origin}/g/${code}/` });
}

async function admin(req, env, url) {
  if (!env.ADMIN_KEY || !same(req.headers.get('x-admin'), env.ADMIN_KEY)) return json({ error: 'Wrong password.' }, 401);
  if (url.pathname === '/api/list') {
    const out = []; let cursor;
    do { const r = await env.GIFTS.list({ prefix: 'm:', cursor }); r.keys.forEach(k => out.push({ code: k.name.slice(2), ...(k.metadata || {}) })); cursor = r.list_complete ? null : r.cursor; } while (cursor);
    out.sort((a, b) => (b.created || 0) - (a.created || 0));
    return json({ gifts: out });
  }
  if (url.pathname === '/api/delete' && req.method === 'POST') {
    const { code } = await req.json().catch(() => ({}));
    if (!/^[a-z0-9]{6,12}$/.test(code || '')) return json({ error: 'Bad code.' }, 400);
    await env.GIFTS.delete('g:' + code); await env.GIFTS.delete('m:' + code);
    return json({ ok: true });
  }
  return json({ error: 'Not found.' }, 404);
}

async function gift(code, env, url) {
  const data = await env.GIFTS.get('g:' + code);
  if (!data) return env.ASSETS.fetch(new Request(new URL('/404', url)));
  const tpl = await (await env.ASSETS.fetch(new Request(new URL('/template', url)))).text();
  const html = tpl.replace('/*__DATA__*/null', () => safe(JSON.parse(data)));
  return new Response(html, { headers: {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'private, max-age=60',
    'x-robots-tag': 'noindex',
    'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data: blob:; media-src data: blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
  } });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname;
    try {
      if (p === '/api/publish' && req.method === 'POST') return await publish(req, env, url);
      if (p.startsWith('/api/')) return await admin(req, env, url);
      const m = p.match(/^\/g\/([a-z0-9]{6,12})\/?$/);
      if (m) return await gift(m[1], env, url);
      if ((p === '/template' || p === '/template.html') && !url.searchParams.has('preview')) return new Response('Not found', { status: 404 });
      return env.ASSETS.fetch(req);
    } catch (e) {
      return json({ error: 'Something went wrong on our side. Please try again.' }, 500);
    }
  }
};
