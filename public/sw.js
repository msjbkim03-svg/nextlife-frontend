// 환승인생 서비스 워커 (12/11 PWA)
// - 화면(HTML): 늘 네트워크 먼저 → 새로 배포하면 바로 새 화면. 인터넷이 끊겼을 때만 저장해 둔 화면을 보여 줌
// - /assets/* (빌드할 때마다 이름이 바뀌는 JS·CSS): 한 번 받으면 저장해 두고 다시 씀
// - 아이콘·글꼴·그림: 저장해 둔 게 있으면 바로 쓰고, 뒤에서 새로 받아 둠
// - API(dev1.nextlife.now 등 다른 주소)·POST 요청은 건드리지 않음 → 인생 진행은 늘 서버 기준
const VERSION = 'v1-20261211';
const SHELL = `hs-shell-${VERSION}`;
const ASSETS = `hs-assets-${VERSION}`;
const SHELL_URLS = ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_URLS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  // 예전 버전 저장소 지우기
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('hs-') && k !== SHELL && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // API · 지도 · 외부 글꼴은 그대로

  // 화면 이동 (/, /play, /result/123 ...) : 네트워크 먼저, 끊기면 저장된 index.html (정상 HTML 응답만 캐시)
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) // 브라우저 캐시도 건너뛰고 서버에 확인 → 배포하면 바로 새 화면
        .then((res) => {
          if (res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
            const copy = res.clone();
            event.waitUntil(caches.open(SHELL).then((c) => c.put('/index.html', copy)));
          }
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // 빌드 결과물: 이름에 해시가 붙어 있어 내용이 바뀌면 이름도 바뀜 → 저장 먼저
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          event.waitUntil(caches.open(ASSETS).then((c) => c.put(req, copy)));
        }
        return res;
      }))
    );
    return;
  }

  // 그 밖의 같은 주소 파일 (아이콘, 그림, 공유 배너) : 저장된 것 먼저, 뒤에서 새로 받아 둠 (미스 시 undefined 반환 방지)
  event.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(req, copy));
        }
        return res;
      });
      if (hit) {
        event.waitUntil(net.catch(() => {}));
        return hit;
      }
      return net;
    })
  );
});
