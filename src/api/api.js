import axios from 'axios';

// 백엔드 주소: 로컬 개발(npm run dev)은 .env.development.local 의 VITE_API_URL, 없으면 배포 서버
const BASE_URL = import.meta.env.VITE_API_URL || `https://dev1.nextlife.now`;

// v3 로그인 방식 (Access + Refresh)
//   Access 토큰  : 30분, localStorage('token') → 요청마다 Authorization 헤더로 보냄
//   Refresh 토큰 : 14일, 서버가 HttpOnly 쿠키(rt)로 심음 → 자바스크립트는 읽을 수도 없음
//   Access 가 만료되면 /api/auth/refresh 로 쿠키를 보내 새 Access 를 받고, 원래 요청을 한 번 다시 보냄
// withCredentials: 다른 도메인(백엔드)에 쿠키를 주고받으려면 필요 (서버 CORS 도 allowCredentials)
const client = axios.create({ baseURL: BASE_URL, withCredentials: true });

// 토큰을 새로 받는 요청 전용 (아래 인터셉터를 거치지 않게 따로 만듦)
const authClient = axios.create({ baseURL: BASE_URL, withCredentials: true });

// ---------- 저장 · 지우기 ----------

// 로그인 성공 · 토큰 새로 받기 성공 → 저장 (헤더에 보여 줄 닉네임, 관리자 메뉴용 권한, 로그인 최종 만료 시각)
export const saveLogin = (data) => {
  localStorage.setItem('token', data.token);
  if (data.nickname != null) localStorage.setItem('nickname', data.nickname);
  if (data.memberRole != null) localStorage.setItem('memberRole', data.memberRole);
  if (data.loginExpiresAt) localStorage.setItem('loginExp', String(data.loginExpiresAt));
};

export const clearLogin = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('nickname');
  localStorage.removeItem('memberRole');
  localStorage.removeItem('loginExp');
};

// 토큰 안의 만료 시각(exp)이 지났는지 확인 (형식이 깨졌거나 exp가 없어도 만료로 처리)
// skewMs: 서버에 도착하기 전에 끝나지 않게 30초 여유를 둠
export const isExpired = (token, skewMs = 30000) => {
  try {
    if (typeof token !== 'string') return true;
    const parts = token.split('.');
    if (parts.length !== 3) return true;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded));
    if (typeof payload.exp !== 'number') return true;
    return payload.exp * 1000 - skewMs < Date.now();
  } catch {
    return true;
  }
};

// 로그인 최종 만료(14일)가 지났는지 (예전 방식 토큰이라 loginExp 가 없으면 토큰 자체 만료로 판단)
const loginOver = () => {
  const exp = Number(localStorage.getItem('loginExp'));
  if (exp) return exp <= Date.now();
  const token = localStorage.getItem('token');
  return !token || isExpired(token, 0);
};

// 처음 화면을 열었을 때 로그인이 이미 끝났으면 바로 정리 (/login · /join 에서 튕기지 않게)
// ※ Access 만 만료된 건 괜찮음 (첫 요청 때 Refresh 로 새로 받음)
if (localStorage.getItem('token') && loginOver()) {
  clearLogin();
}

// ---------- Access 토큰 새로 받기 ----------

let refreshing = null; // 같은 탭에서 여러 요청이 동시에 만료돼도 새로 받기는 한 번만

const doRefresh = async () => {
  const before = localStorage.getItem('token');
  const run = async () => {
    const now = localStorage.getItem('token');
    if (!now) throw new Error('로그아웃됨');
    // 다른 탭이 방금 새로 받아 두었으면 그걸 씀 (같은 쿠키로 두 번 받지 않게)
    if (now !== before && !isExpired(now)) return now;
    let resp;
    try {
      resp = await authClient.post('/api/auth/refresh');
    } catch (e) {
      // 409 = 다른 탭이 방금 새로 받음 (12/21) → 그 탭이 저장한 토큰을 씀
      const other = localStorage.getItem('token');
      if (e.response?.status === 409 && other && other !== before && !isExpired(other)) return other;
      throw e;
    }
    // 기다리는 사이 로그아웃했으면 되살리지 않음
    if (!localStorage.getItem('token')) throw new Error('로그아웃됨');
    saveLogin(resp.data);
    return resp.data.token;
  };
  // 여러 탭이 동시에 새로 받으려 할 때 차례대로 (지원하는 브라우저에서만, 아니면 그냥 실행)
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request('lifeproject-token-refresh', run);
  }
  return run();
};

// 새로 받기 실패가 "로그인이 진짜 끝남"인지 (12/21)
//   401 = 14일 지남·비밀번호 변경·탈퇴 → 로그아웃
//   503(서버 Redis 잠깐 장애)·409·네트워크 오류 → 로그인은 그대로 두고 이번 요청만 실패
const loginEnded = (e) => e?.response?.status === 401;

// 새 Access 토큰 받기 (실패하면 Promise 가 reject)
export const refreshAccessToken = () => {
  if (!refreshing) {
    refreshing = doRefresh().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
};

// 회원 전용 요청인지 확인 (백엔드 WebConfig 의 LoginValidator 와 같은 기준)
// → 비회원도 쓰는 주소(메인·추모관 보기·로그인·가입·중복확인·찾기 등)는 로그인이 끝났어도 요청을 그대로 보냄
const isMemberOnly = (url = '') => {
  if (url.startsWith('/api/quests') || url.startsWith('/api/admin')) return true;
  if (url.startsWith('/api/members/')
      && !url.startsWith('/api/members/login')
      && !url.startsWith('/api/members/google')
      && !url.startsWith('/api/members/check')
      && !url.startsWith('/api/members/find')) {
    return true;
  }
  if (url.startsWith('/api/memorials/')
      && (url.includes('/open') || url.includes('/candle') || url.includes('/comments'))) {
    return true;
  }
  return false;
};

// 로그인 · 찾기 · 토큰 주소는 토큰 처리를 하지 않음
const isAuthFree = (url = '') => url.includes('/api/members/login')
  || url.includes('/api/members/google')
  || url.includes('/api/members/find')
  || url.includes('/api/auth/');

// 로그인이 끝남 → 정리하고 로그인 화면으로 ("로그인이 만료됐어요" 안내)
const goLoginExpired = () => {
  clearLogin();
  if (window.location.pathname !== '/login') {
    window.location.href = '/login?expired=1';
  }
};

// 지금 쓸 수 있는 Access 토큰 (만료됐으면 새로 받아서 줌, 로그인 안 했거나 로그인이 끝났으면 null)
// → 채팅(WebSocket)처럼 axios 를 안 거치는 곳에서 씀
export const getFreshToken = async () => {
  const token = localStorage.getItem('token');
  if (!token) return null;
  if (!isExpired(token)) return token;
  try {
    return await refreshAccessToken();
  } catch (e) {
    if (loginEnded(e) && localStorage.getItem('token')) clearLogin();
    return null;
  }
};

// 로그아웃: 서버의 Refresh 토큰을 지우고(쿠키도 지움) 브라우저 로그인 정보도 지움
// (12/21) 지금 Access 토큰도 같이 보내서 서버가 로그아웃 명단에 올림 → 남은 30분 동안도 못 씀
export const logout = async () => {
  const token = localStorage.getItem('token');
  try {
    await authClient.post('/api/auth/logout', null,
      token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
  } catch { /* 서버가 안 돼도 화면은 로그아웃 */ }
  clearLogin();
};

// ---------- 요청 · 응답 인터셉터 ----------

// 요청을 보내기 직전에 실행됨
// → Access 토큰이 있으면 Authorization 헤더에 붙여 줌
// → 이미 만료됐으면 먼저 Refresh 로 새로 받아서 붙임 (만료된 토큰을 보내면 서버가 비회원으로 보기 때문)
// → 새로 받기도 실패하면(14일 지남·비밀번호 변경·탈퇴) 로그인 정보를 지우고, 회원 전용 요청이면 로그인 화면으로
client.interceptors.request.use(async (config) => {
  // guestToken(비회원 인생 열쇠)은 주소 뒤(?guestToken=)에 붙이지 않고 X-Guest-Token 헤더로 보냄 (12/18)
  // → 서버 접속 기록·브라우저 방문 기록에 열쇠가 남지 않음 (서버의 GuestTokenHeaderFilter 가 다시 꺼내 씀)
  const guestToken = config.params?.guestToken;
  if (typeof guestToken === 'string' && guestToken) {
    config.params = { ...config.params };
    delete config.params.guestToken;
    config.headers['X-Guest-Token'] = guestToken;
  }
  if (isAuthFree(config.url)) return config;
  let token = localStorage.getItem('token');
  if (token && isExpired(token)) {
    try {
      token = await refreshAccessToken();
    } catch (e) {
      if (!localStorage.getItem('token')) {
        // 그사이 로그아웃함
      } else if (!loginEnded(e)) {
        // 서버·네트워크가 잠깐 안 됨 → 로그인은 그대로, 이번 요청만 실패
        return Promise.reject(e);
      } else if (isMemberOnly(config.url)) {
        goLoginExpired();
        return Promise.reject(new Error('로그인이 만료됐어요.'));
      } else {
        clearLogin();
      }
      token = null;
    }
  }
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// 응답을 받은 직후 실행됨
// → 서버가 401(토큰이 만료됐거나 무효)을 주면 Refresh 로 새로 받아 원래 요청을 한 번만 다시 보냄
// → 그래도 안 되면(비밀번호가 바뀌었거나 탈퇴 처리됨) 로그인 정보를 지우고 로그인 화면으로
client.interceptors.response.use(
  (resp) => resp,
  async (err) => {
    const config = err.config;
    const url = config?.url || '';
    if (err.response?.status !== 401 || !config || isAuthFree(url) || !localStorage.getItem('token')) {
      return Promise.reject(err);
    }
    if (!config._retried) {
      config._retried = true;
      try {
        const token = await refreshAccessToken();
        config.headers.Authorization = `Bearer ${token}`;
        return client(config);
      } catch (e) {
        if (!loginEnded(e)) return Promise.reject(err); // 잠깐 문제 → 로그인 유지
        // 진짜 끝남 → 아래에서 로그인 화면으로
      }
    }
    if (localStorage.getItem('token')) goLoginExpired();
    return Promise.reject(err);
  }
);

// ---------- 접속 표시 (관리자 회원 관리의 온라인·오프라인) ----------
// 로그인 중이고 이 화면을 보고 있으면 30초마다 서버에 "있어요"를 보냄 → 서버는 90초 동안 온라인으로 표시
// 다른 탭으로 가거나 창을 내리면 안 보냄 → 90초 뒤 저절로 오프라인
// 창을 닫거나 새로고침하면(pagehide) sendBeacon 으로 "나가요"를 보냄 → 바로 오프라인
//   sendBeacon: 페이지가 닫혀도 브라우저가 끝까지 보내 줌 (헤더는 못 붙여서 토큰을 본문 글자로 보냄)
// ※ axios(client) 대신 fetch 를 씀 → 실패해도 로그인 화면으로 튕기지 않게
const sendPing = async () => {
  if (document.visibilityState !== 'visible' || !localStorage.getItem('token')) return;
  const token = await getFreshToken();
  if (!token) return;
  fetch(`${BASE_URL}/api/presence/ping`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => {});
};

sendPing();
setInterval(sendPing, 30000);
document.addEventListener('visibilitychange', sendPing);
window.addEventListener('pageshow', (e) => {
  if (e.persisted) sendPing(); // 뒤로 가기로 다시 열린 화면
});
window.addEventListener('pagehide', () => {
  const token = localStorage.getItem('token');
  if (token && navigator.sendBeacon) {
    navigator.sendBeacon(`${BASE_URL}/api/presence/offline`, token);
  }
});

export default client;
