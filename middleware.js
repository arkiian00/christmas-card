// Link previews of the main address: Korean in Korea, the English line elsewhere.
// (A preview is fetched by the app or its server, so its country decides; the page itself also
// switches by the reader's phone language.) Runs on Vercel only.
export const config = { matcher: ['/'] };

const KO = '엽서를 작성하여 마음을 전하세요';
const EN = 'Write a postcard and send your warmest regards.';

export default async function middleware(request) {
  if (request.headers.get('x-smr-raw')) return;                 // our own fetch below: serve the file as it is
  const country = (request.headers.get('x-vercel-ip-country') || '').toUpperCase();
  if (country === 'KR' || country === '') return;                // Korean page unchanged
  try {
    const res = await fetch(request.url, { headers: { 'x-smr-raw': '1' } });
    if (!res.ok) return;
    const html = (await res.text())
      .split(KO).join(EN)
      .replace('<html lang="ko">', '<html lang="en">')
      .replace('content="ko_KR"', 'content="en_US"');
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
