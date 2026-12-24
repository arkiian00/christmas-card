// Link previews (the title, line and picture a chat app shows for a link). Runs on Vercel only.
// A preview is fetched by the app or its server without running the page's scripts, so the tags are set here:
//   /      the writing page: Korean in Korea, the English line elsewhere
//   /card  a shared postcard: its own title, picture and line (?t=wishes | birthday | newyear), Korean or English
// (The country is the one the preview is fetched from; the page itself also switches by the reader's phone language.)
//   /api/card  keeps a new postcard and answers with its short link; /c-XXXXXXXXXX opens it
export const config = { matcher: ['/', '/card', '/api/card', '/(c-[A-Za-z0-9]+)'] };

// ---------- Short links ----------
// The letter is kept in the Redis store connected to this project in Vercel (its address and key are set there,
// never in this file; a new connection takes effect at the next deployment). Each card is deleted by itself after a year.
const KEEP_SECONDS = 365 * 24 * 60 * 60;
const ID = /^[A-Za-z0-9]{10}$/;
const THEME_KEYS = ['wishes', 'birthday', 'newyear'], SIZE_KEYS = ['m', 'l', 'xl'];   // m: cards sent before the sizes changed

// Vercel may put a prefix before the names of the store's address and key (STORAGE_KV_REST_API_URL, …)
function store() {
  const env = process.env;
  const names = new Set(['', 'STORAGE_', 'UPSTASH_REDIS_REST_', 'UPSTASH_REDIS_', 'REDIS_', 'KV_']
    .flatMap(p => [p + 'KV_REST_API_URL', p + 'UPSTASH_REDIS_REST_URL']).concat(Object.keys(env)));
  for (const n of names) {
    if (!/(KV_REST_API|REDIS_REST)_URL$/.test(n)) continue;
    const base = env[n], token = env[n.replace(/URL$/, 'TOKEN')];
    if (base && token && base.startsWith('http')) return { base, token };
  }
  throw new Error(env.REDIS_URL || env.STORAGE_REDIS_URL ? 'setup-other-redis' : 'setup-not-connected');
}

async function redis(commands) {
  const { base, token } = store();
  const res = await fetch(base.replace(/\/$/, '') + '/pipeline', {
    method: 'POST', headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify(commands), signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error('store ' + res.status);
  return (await res.json()).map(r => { if (r.error) throw new Error(r.error); return r.result; });
}

function newId() {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  while (id.length < 10) for (const b of crypto.getRandomValues(new Uint8Array(16)))
    if (b < 248 && id.length < 10) id += abc[b % 62];              // 248 = 4 × 62: every letter equally likely
  return id;
}

const answer = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function keepCard(request, url) {
  if (request.method !== 'POST') return answer(405, { error: 'method' });
  const origin = request.headers.get('origin');
  if (!origin || origin !== url.origin) return answer(403, { error: 'origin' });   // only from our own writing page
  let card;
  try {
    const raw = await request.text();
    if (raw.length > 3000) return answer(413, { error: 'size' });
    const { m, t, s } = JSON.parse(raw);
    if (typeof m !== 'string' || !/^[A-Za-z0-9_-]{1,2200}$/.test(m)) return answer(400, { error: 'letter' });
    card = { m };
    if (THEME_KEYS.includes(t)) card.t = t;
    if (SIZE_KEYS.includes(s)) card.s = s;
  } catch (_) { return answer(400, { error: 'body' }); }
  try {
    // at most 120 cards in 10 minutes from one address, so nobody can fill the store
    const ip = (request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('smr' + ip)));
    const who = 'rate:' + [...hash.slice(0, 10)].map(b => b.toString(16).padStart(2, '0')).join('');
    const [, count] = await redis([['SET', who, '0', 'EX', '600', 'NX'], ['INCR', who]]);
    if (count > 120) return answer(429, { error: 'busy' });
    for (let i = 0; i < 3; i++) {
      const id = newId();
      const [ok] = await redis([['SET', 'card:' + id, JSON.stringify(card), 'EX', String(KEEP_SECONDS), 'NX']]);
      if (ok === 'OK') return answer(200, { path: '/c-' + id });
    }
    return answer(503, { error: 'store' });
  } catch (e) { return answer(503, { error: /^setup-/.test(e.message) ? e.message : 'store' }); }           // the page then shares the long link instead
}

function sorryPage(status, korean) {
  const gone = status === 404;
  const line = korean ? (gone ? '이 엽서는 찾을 수 없어요' : '엽서를 잠시 불러오지 못했어요')
                      : (gone ? "This postcard can't be found" : "The postcard couldn't be loaded");
  const sub = korean ? (gone ? '링크가 잘렸거나 보관 기간이 지났을 수 있어요' : '잠시 후 다시 열어주세요')
                     : (gone ? 'The link may be cut off, or the card has expired' : 'Please open it again in a moment');
  const link = gone ? `<a href="/">${korean ? '엽서 쓰러 가기' : 'Write a postcard'}</a>`
                    : `<a href="">${korean ? '다시 열기' : 'Try again'}</a>`;
  return new Response(`<!DOCTYPE html><html lang="${korean ? 'ko' : 'en'}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#000000">
<title>Send My Regards</title><style>
body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;box-sizing:border-box;
background:#000;color:#fff;text-align:center;word-break:keep-all;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif}
p{margin:0}.s{color:#a5a5a5;font-size:14px}a{margin-top:18px;padding:12px 22px;border:1px solid #fff;border-radius:10px;color:#fff;text-decoration:none}
</style></head><body><p>${line}</p><p class="s">${sub}</p>${link}</body></html>`, {
    status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}

const SITE_KO = '엽서를 작성하여 마음을 전하세요';
const SITE_EN = 'Write a postcard and send your warmest regards.';

// the Christmas card is the one written into card.html; the others replace its title, line and picture
const CARD_KO_DEFAULT = '크리스마스 엽서가 도착했어요 🎄 봉투를 눌러 열어보세요';
const CARDS = {
  christmas: { title: 'Merry Christmas', image: 'og-envelope.jpg',
    ko: CARD_KO_DEFAULT,
    en: 'A Christmas postcard has arrived 🎄 Tap the envelope to open it.' },
  wishes:    { title: 'Best Wishes', image: 'og-wishes.jpg?v=2',
    ko: '따뜻한 마음을 담은 엽서가 도착했어요 💌 봉투를 눌러 열어보세요',
    en: 'A postcard of best wishes has arrived 💌 Tap the envelope to open it.' },
  birthday:  { title: 'Happy Birthday', image: 'og-birthday.jpg?v=2',
    ko: '생일 축하 엽서가 도착했어요 🎂 봉투를 눌러 열어보세요',
    en: 'A birthday postcard has arrived 🎂 Tap the envelope to open it.' },
  newyear:   { title: 'Happy New Year', image: 'og-newyear.jpg?v=2',
    ko: '새해 인사 엽서가 도착했어요 🎉 봉투를 눌러 열어보세요',
    en: "A New Year's postcard has arrived 🎉 Tap the envelope to open it." },
};

const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export default async function middleware(request) {
  if (request.headers.get('x-smr-raw')) return;                 // our own fetch below: serve the file as it is
  const url = new URL(request.url);
  const country = (request.headers.get('x-vercel-ip-country') || '').toUpperCase();
  const korean = country === 'KR' || country === '';
  if (url.pathname === '/api/card') return keepCard(request, url);

  // a short link: fetch its letter, then send the card page with the letter in it
  let kept = null;
  if (url.pathname.startsWith('/c-')) {
    const id = url.pathname.slice(3);
    if (!ID.test(id)) return sorryPage(404, korean);
    try {
      const [found] = await redis([['GET', 'card:' + id]]);
      if (!found) return sorryPage(404, korean);
      kept = new URLSearchParams(JSON.parse(found)).toString();     // m, t, s: only letters, digits, - and _ (checked when kept)
    } catch (_) { return sorryPage(503, korean); }
  }
  const isCard = kept !== null || url.pathname === '/card';
  const theme = kept !== null ? new URLSearchParams(kept).get('t') : url.searchParams.get('t');
  const card = isCard ? (CARDS[theme] || CARDS.christmas) : null;

  if (!isCard && korean) return;                                 // Korean writing page: unchanged
  if (kept === null && isCard && korean && card === CARDS.christmas) return;      // Korean Christmas card: unchanged

  try {
    const res = await fetch(kept !== null ? url.origin + '/card' : request.url, { headers: { 'x-smr-raw': '1' } });
    if (!res.ok) return kept !== null ? sorryPage(503, korean) : undefined;
    let html = await res.text();
    if (!isCard){
      html = html.split(SITE_KO).join(SITE_EN)
        .replace('<html lang="ko">', '<html lang="en">')
        .replace('content="ko_KR"', 'content="en_US"');
    } else {
      const line = esc(korean ? card.ko : card.en), title = esc(card.title);
      html = html.split(CARD_KO_DEFAULT).join(line)
        .replace('<title>Merry Christmas</title>', `<title>${title}</title>`)
        .replace('<meta property="og:title" content="Merry Christmas">', `<meta property="og:title" content="${title}">`)
        .replace('/og-envelope.jpg"', `/${card.image}"`);
      if (!korean) html = html.replace('<html lang="ko">', '<html lang="en">');
      if (kept !== null) html = html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<script>window.CARD_QUERY = '${kept}';</script>`);
    }
    return new Response(html, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': kept !== null ? 'private, no-store' : 'public, max-age=0, must-revalidate',
        'vary': 'x-vercel-ip-country',
        ...(kept !== null ? { 'x-robots-tag': 'noindex' } : {}),
      },
    });
  } catch (_) { return kept !== null ? sorryPage(503, korean) : undefined; }                                         // anything odd: the normal page
}
