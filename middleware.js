// Link previews (the title, line and picture a chat app shows for a link). Runs on Vercel only.
// A preview is fetched by the app or its server without running the page's scripts, so the tags are set here:
//   /      the writing page: Korean in Korea, the English line elsewhere
//   /card  a shared postcard: its own title, picture and line (?t=wishes | birthday | newyear), Korean or English
// (The country is the one the preview is fetched from; the page itself also switches by the reader's phone language.)
export const config = { matcher: ['/', '/card'] };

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
  const isCard = url.pathname === '/card';
  const card = isCard ? (CARDS[url.searchParams.get('t')] || CARDS.christmas) : null;

  if (!isCard && korean) return;                                 // Korean writing page: unchanged
  if (isCard && korean && card === CARDS.christmas) return;      // Korean Christmas card: unchanged

  try {
    const res = await fetch(request.url, { headers: { 'x-smr-raw': '1' } });
    if (!res.ok) return;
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
    }
    return new Response(html, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'public, max-age=0, must-revalidate',
        'vary': 'x-vercel-ip-country',
      },
    });
  } catch (_) { return; }                                         // anything odd: the normal page
}
