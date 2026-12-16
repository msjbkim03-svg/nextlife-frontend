// C03 인생 진행 화면 (주소: /play) — 게임 HUD 스타일 (12/16 동현님)
//   맨 위: 슬림 게임 HUD 바 (캐릭터 · 나이 · 연도 · 1년 진행 게이지 · 속도 · 음악 · 삶 정리 · 나가기)
//   중앙 무대: 왼쪽 컴팩트 컨디션 링 HUD | 중앙 메인 픽셀 마을 맵(ChatVillage) | 오른쪽 자산·상점 퀵 HUD
//   하단 콘솔: 왼쪽 올해의 생활 리듬(행동 커맨드) | 오른쪽 살아온 이야기(게임 로그)
//   화면 아래 플로팅 게임 도크: [내 정보 · 가족 · 동시대 · 살림 · 목표 · 특성 · 세상] → 누르면 오버레이 시트로 열림
// - 엔진 흐름 동일: 한 해 = 3600 ÷ 기대수명 초 (12~120초), 막대 30% 즈음 POST /api/engine/next,
//   그해 일은 남은 막대 동안 하나씩, 막대가 다 차면 나이가 올라감 / 결정 창(C09·C10·C06)이 뜨면 멈춤 / ENDED면 /result/:lifeId
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import client from '../../api/api';
import { Client } from '@stomp/stompjs';
import EventChoiceModal from '../../common/ui/EventChoiceModal';
import { autoWaitSec, autoPickOf } from '../../common/ui/autoPick';
import DecisionModal from '../../common/ui/DecisionModal';
import EffectChips from '../../common/ui/EffectChips';
import Button from '../../common/ui/Button';
import Modal from '../../common/ui/Modal';
import Spoon from '../../common/ui/Spoon.jsx';
import { SPOONS } from '../../common/ui/spoon.js';
import ChatVillage from '../../pages/chat/ChatVillage';
import Figure from '../village/Figure';
import { lookOf } from '../village/costumeData';
import { placeOf, THEMES, COUNTRIES, houseOf, vehicleOf, homeFamily, petOf } from '../village/villageData';
import { survivalCurve } from './lifeCurve';
import useBgm from './useBgm';
import ShopSheet from './ShopSheet';
import CostumeSheet from '../../pages/costume/CostumeSheet';
import { won, ppp, PPP_TIP, rankStr, splitMoney, feedKind, belongings, commute, traitLine, ro, eul, countryWithHist } from './lifeText';
import { TRAIT_VIEW } from '../../utils/traits';
import { formatErrorMsg } from '../../utils/bannedMsg';
import './play.css';

// ───────── 시간 ─────────
const PACE_MIN = 60;                         // 기대수명까지 약 60분
// 진행 속도: 느리게 1× · 보통 4× · 빠르게 16×
const RUNS = [[1, '느리게'], [4, '보통'], [16, '빠르게']];
const runOf = (s) => (s >= 10 ? 16 : s >= 3 ? 4 : 1);
const FF_SEC = 0.6;                          // 선택지까지 건너뛸 때 한 해 길이 (초)
const yearSecOf = (le) => Math.min(120, Math.max(12, (PACE_MIN * 60) / Math.max(le || 70, 60)));
const fetchAtOf = (ys) => Math.min(0.3, Math.max(0, 1 - 4 / ys));
const secText = (v) => (v >= 10 ? String(Math.round(v)) : (Math.round(v * 10) / 10).toFixed(1));
const RESULT_DELAY = 3500;                   // 죽은 뒤 엔딩 크레딧(/result, C22)까지
const MAX_FEED = 1200;
// C11 비동기 (윤아 12/16): AI 문장 알림을 받을 STOMP 주소 (API 주소의 http → ws, 로컬은 .env.development.local 의 VITE_API_URL)
const WS_URL = (import.meta.env.VITE_API_URL || 'https://dev1.nextlife.now').replace(/^http/, 'ws') + '/ws';

// 올해의 생활 리듬 (엔진 FOCUS 코드 매핑, 화면 이름은 환승인생 자체 표현)
const FOCUS = {
  STUDY: { label: '학업 집중', desc: '역량↑ 기분↓' },
  PLAY: { label: '어울려 놀기', desc: '인연↑ 기분↑' },
  HOUSE: { label: '집안일 거들기', desc: '인연↑' },
  SPORT: { label: '땀 흘리기', desc: '체력↑ 기분↑' },
  HOBBY: { label: '좋아하는 일', desc: '기분↑' },
  PARTTIME: { label: '용돈 벌기', desc: '수입↑' },
  JOB_PREP: { label: '이직·취업 준비', desc: '좋은 일자리↑' },
  WORK: { label: '일터에 올인', desc: '수입↑ 체력↓' },
  BALANCE: { label: '일과 쉼 반반', desc: '고르게' },
  FAMILY: { label: '곁에 머물기', desc: '인연↑ 기분↑' },
  HEALTH: { label: '몸 챙기기', desc: '체력↑' },
  SELF_DEV: { label: '실력 키우기', desc: '역량↑' },
  REST: { label: '숨 고르기', desc: '기분↑' },
  BRAIN: { label: '머리 쓰기', desc: '역량 유지' },
  LOVE: { label: '인연 찾기', desc: '인연↑ 기분↑' },
  FAITH: { label: '나눔·마음 수양', desc: '인연↑ 기분↑' },
};
// 학생 15세부터는 '앞길 준비'로 표시
const focusLabel = (f, life) => (f === 'JOB_PREP' && life.stageCode === 'STUDENT' ? '앞길 준비' : FOCUS[f]?.label || f);

// 나이대별 고를 수 있는 집중 (EngineService.focusOptions 와 같은 규칙, 서버가 focusOptions 를 주면 그걸 씀)
const focusList = (life) => {
  if (life.focusOptions?.length) return life.focusOptions;
  const age = life.currentAge;
  const love = age >= 18 && age < 40 && life.marriedYn !== 'Y' ? ['LOVE'] : [];
  switch (life.stageCode) {
    case 'STUDENT': return ['STUDY', 'PLAY', 'HOUSE', 'SPORT', 'HOBBY', ...(age >= 15 ? ['JOB_PREP'] : [])];
    case 'YOUTH': return ['HOUSE', 'PLAY', 'SPORT', 'HOBBY'];
    case 'UNIV': return ['STUDY', 'PLAY', 'PARTTIME', 'JOB_PREP', 'SPORT', 'HOBBY', ...love];
    case 'WORKER': return ['WORK', 'BALANCE', 'FAMILY', 'HEALTH', 'SELF_DEV', 'HOBBY', ...love];
    case 'JOBLESS': return ['FAMILY', 'HEALTH', 'SELF_DEV', 'HOBBY', 'REST', ...(age < 40 ? ['JOB_PREP'] : []), ...love];
    case 'SENIOR': return [...(life.jobStatus === 'EMPLOYED' ? ['WORK'] : []), 'FAMILY', 'HEALTH', 'BRAIN', 'HOBBY', 'REST', 'FAITH'];
    default: return [];
  }
};

// 여유 자금 굴리기 이름 (ShopSheet 와 같은 코드)
const INV_NAME = { CASH: '집에 둔 현금', DEPOSIT: '예금', BOND: '채권', MIX: '반반 펀드', STOCK: '주식', WORLD: '해외 지수', PROPERTY: '부동산 펀드', TRADE: '종목 사고팔기' };

const STAGE = {
  STUDENT: '학창 시절', YOUTH: '어린 시절', UNIV: '대학 시절', WORKER: '직장 생활',
  JOBLESS: '일을 찾는 시기', SENIOR: '노년',
};
const SCHOOL = { ELEM: '초등학교', MIDDLE: '중학교', HIGH: '고등학교', UNI: '대학교', GRAD: '대학원' };
const EDU = { NONE: '학력 없음', ELEM: '초졸', MIDDLE: '중졸', HIGH: '고졸', UNI: '대졸', GRAD: '대학원졸' };
const EDU_REQ = { NONE: '학력 무관', ELEM: '초졸 이상', MIDDLE: '중졸 이상', HIGH: '고졸 이상', UNI: '대졸 이상', GRAD: '대학원졸 이상' };
const INDUSTRY = { AGRI: '농림어업', INDUSTRY: '제조·건설', SERVICE: '서비스' };

// 컨디션 링 4지표: [엔진 키, 이름, 색, 짧은 설명]
const STATS = [
  ['health', '체력', 'var(--stat-health)', '몸 기운 · 낮으면 아플 가능성이 커져요'],
  ['happiness', '기분', 'var(--stat-happiness)', '마음 상태 · 일과 가족에 따라 움직여요'],
  ['knowledge', '역량', 'var(--stat-knowledge)', '배움과 실력 · 진학과 일자리에 보탬이 돼요'],
  ['relation', '인연', 'var(--stat-relation)', '사람 사이 · 만남과 결혼으로 이어져요'],
];

// 돈 표시 ($, 큰 수는 천 단위 쉼표)
const money = (v) => {
  if (v == null) return '—';
  const n = Math.round(v);
  return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString();
};

// 큰 수: 1억 이상 "1.4억", 1만 이상 "5,170만", 그 아래 쉼표
const koBig = (v) => {
  if (v == null) return '—';
  const n = Math.abs(v);
  if (n >= 1e8) return (Math.round((v / 1e8) * 10) / 10).toLocaleString() + '억';
  if (n >= 1e4) return Math.round(v / 1e4).toLocaleString() + '만';
  return Math.round(v).toLocaleString();
};
const fix1 = (v) => (Math.round(v * 10) / 10).toLocaleString();

// 서버 오류 문구 꺼내기
const errText = (err) => {
  const msg = err.response?.data;
  if (typeof msg === 'string' && msg) return formatErrorMsg(msg); // 금칙어면 공통 안내 문구 (11/30)
  return err.response ? '서버에서 오류가 났어요.' : '서버에 연결할 수 없어요.';
};

const schoolText = (life) => {
  if (life.schoolStatus === 'ENROLLED' && SCHOOL[life.eduLevel]) return SCHOOL[life.eduLevel] + ' 재학';
  if (life.currentAge < 6 && (!life.eduLevel || life.eduLevel === 'NONE')) return '취학 전';
  // 중퇴는 그 학교 이름으로 ('중졸 (중퇴)'처럼 졸업한 것처럼 보였음, 11/26)
  if (life.schoolStatus === 'DROPPED' && SCHOOL[life.eduLevel]) return SCHOOL[life.eduLevel] + ' 중퇴';
  return EDU[life.eduLevel] || '학력 없음';
};
const jobText = (life) => {
  if (life.jobStatus === 'EMPLOYED') return life.jobName || '일하는 중';
  if (life.jobStatus === 'UNEMPLOYED') return '구직 중';
  if (life.jobStatus === 'RETIRED') return '은퇴';
  if (life.jobStatus === 'PRISON') return '수감 중';
  return life.currentAge < 15 ? '—' : '일 없음';
};

// 나라 국기 (마을과 같은 flagcdn 그림, 코드가 없으면 안 그림)
function Flag({ cc }) {
  const code = COUNTRIES[cc]?.[0];
  return code ? <img className="pp-flag" src={`https://flagcdn.com/w40/${code}.png`} alt="" width="18" height="12" /> : null;
}

// 엔진 응답 events → 기록 줄 [{ age, text, big, fx, eventId, alert }] (색은 feedKind)
//   alert: 서버가 고른 '큰 사건' 문장 (alerts) 에 들어 있으면 경고등
const toLines = (age, events, alerts) => (events || [])
  .filter((e) => e && e.logText)
  .map((e) => ({ age, text: e.logText, big: !!e.eventId, fx: e, eventId: e.eventId, logId: e.logId, alert: (alerts || []).includes(e.logText), ...(e.eventType === 'INHERIT' ? { kind: 'ledger' } : {}) }));
// 세상을 떠난 해의 상속 줄(INHERIT)은 사망 줄 뒤에
const isInherit = (l) => l.fx?.eventType === 'INHERIT';

const PET_WORD = { d: '강아지', c: '고양이', h: '햄스터', r: '토끼', b: '앵무새', f: '물고기' };

// 결정 줄: 고른 것의 이름을 결정 요청 전에 지금 상태에서 찾아 둠
//   선택지 끝의 괄호 설명은 뺌 (예: '고양이를 들인다 (12~18년 함께 …)' → '고양이를 들인다')
const decLabel = (l, url, body) => {
  if (!l) return null;
  if (url.endsWith('/job')) {
    const j = (l.jobOffers || []).find((x) => x.jobId === body.jobId);
    return j ? `${j.jobName} 일을 한다` : null;
  }
  if (url.endsWith('/destination')) {
    const d = (l.destinations || []).find((x) => x.countryCode === body.countryCode);
    return `${ro(d?.nameKo || body.countryCode)} 떠난다`;
  }
  const c = (l.pendingEvent?.choices || []).find((x) => x.choiceId === body.choiceId);
  return c?.choiceText ? c.choiceText.replace(/\s*\([^)]*\)\s*$/, '') : null;
};

// 한 해를 마칠 때 덧붙이는 줄: 돈 줄(ledger)·죽음(death)
const yearEndLines = (d, age) => {
  const out = [];
  if (age >= 18 && d.moneyDelta) {
    // 누르면 그해 자산 내역
    out.push({ age, kind: 'ledger', text: `지난 1년 자산 ${won(d.moneyDelta, d.krwPerUsd, true)}`, flow: d.moneyFlow || [], krw: d.krwPerUsd });
  }
  if (d.status === 'ENDED') {
    out.push({ age, kind: 'death', text: `${d.deathAge ?? age}세, ${d.deathCause ? ro(d.deathCause) + ' ' : ''}세상을 떠났다.` });
  }
  return out;
};

function PlayPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const bgm = useBgm();

  const [life, setLife] = useState(location.state?.life || null);
  const [feed, setFeed] = useState([]);               // 인생 기록 (최신이 앞)
  const [loading, setLoading] = useState(!location.state?.life);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');           // 잠깐 보여 주는 안내 (409 등)
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(() => runOf(Number(localStorage.getItem('playSpeed')) || 1));
  const [ff, setFf] = useState(false);                // 다음 결정까지 빨리 감기
  const [openLedger, setOpenLedger] = useState(null);  // 펼친 '지난 1년 순자산' 줄 (돈 내역)
  const [busy, setBusy] = useState(false);            // 결정 요청 중
  const [skipJobAge, setSkipJobAge] = useState(null); // 이 나이엔 직업 제안 건너뜀
  // 잠시 멈춤: 5·15·30·50·70세에 한 번, 이미 본 나이는 이 브라우저에 기억 ('인생번호:나이')
  const [reflectOff, setReflectOff] = useState(() => { try { return localStorage.getItem('reflectOff') === 'Y'; } catch { return false; } });
  const [reflectDone, setReflectDone] = useState(() => { try { return JSON.parse(localStorage.getItem('reflectDone') || '[]'); } catch { return []; } });
  const [destPick, setDestPick] = useState(null);     // 이민 목적지: 한 번 누르면 표시, 한 번 더 누르면 결정
  const [hidden, setHidden] = useState(typeof document !== 'undefined' && document.hidden);
  const [years, setYears] = useState({});             // 연대별 발자취용 해 기록 { h, hl, nw, flow }
  const [sheet, setSheet] = useState(null);           // 하단 게임 도크 오버레이 시트: null | 'profile' | 'family' | 'peers' | 'money' | 'quests' | 'traits' | 'world'
  const [traits, setTraits] = useState(null);         // 특성 칸 { traits: [{ traitId, level, effect }], temper }
  const [ctyView, setCtyView] = useState('born');     // 나라 패널: born 태어난 나라 (기본, 11/25 동현님: 이민 가도 출생 나라 기준) / cur 사는 나라
  const [ctyEra, setCtyEra] = useState('cur');        // 나라 패널 시대: cur 현재 나이 연대 (기본, 11/27 동현님) / born 출생 시대(태어난 해 연대)
  const [cty, setCty] = useState(null);               // 나라 패널 통계 (GET /api/engine/country)
  const [ctyLife, setCtyLife] = useState(null);       // 나라 패널 보기 방식이 어느 인생 것인지 (다른 인생으로 바뀌면 기본값으로)
  const [shopOpen, setShopOpen] = useState(false);    // 돈 쓰기 · 투자 창 (여는 동안 시간 멈춤)
  const [costumeOpen, setCostumeOpen] = useState(false); // C21 옷 가게 창 (여는 동안 시간 멈춤)
  const [wear, setWear] = useState({});                 // C21 입은 착장 { hair, top, hat } (해마다 life 가 바뀌어도 유지)
  const [endOpen, setEndOpen] = useState(false);       // 삶을 마감 확인 창 (여는 동안 시간 멈춤, 11/25 동현님)
  const [endName, setEndName] = useState('');          // 확인용으로 입력한 이름
  const [endBusy, setEndBusy] = useState(false);
  const [endErr, setEndErr] = useState('');
  // 선택 이벤트를 자동으로 고르기 (이 브라우저에 기억)
  const [autoChoice, setAutoChoiceState] = useState(() => {
    try { return localStorage.getItem('autoChoice') === 'Y'; } catch { return false; }
  });
  const setAutoChoice = (on) => {
    setAutoChoiceState(on);
    try { localStorage.setItem('autoChoice', on ? 'Y' : 'N'); } catch { /* 무시 */ }
  };

  const guestToken = localStorage.getItem('token') ? null : localStorage.getItem('guestToken');

  // 한 해 진행 상태 (화면을 매 프레임 다시 그리지 않게 ref)
  const yr = useRef({ data: null, fetching: false, t: 0, t0: 0, shown: 0, focus: null, focusing: false });
  const busyRef = useRef(false);
  const lifeRef = useRef(life);
  useEffect(() => { lifeRef.current = life; }, [life]);
  // 1년 진행 선은 React 다시 그리기 없이 DOM으로 바로 칠함
  const progTopRef = useRef(null);
  const setProg = (v) => {
    if (progTopRef.current) progTopRef.current.style.transform = `scaleX(${v})`;
  };

  // ───────── 기록 ─────────
  const lineSeq = useRef(0); // 기록 줄마다 고유 번호 (React key)
  // C11 비동기: STOMP 로 먼저 도착한 AI 문장 (logId → 문장)
  //   AI 문장이 그 줄이 화면에 나오기 전에 올 수 있어서 보관해 두고, 줄을 넣을 때 바로 바꿔 넣음
  const aiText = useRef(new Map());
  const pushLines = useCallback((lines) => {
    if (!lines.length) return;
    const withId = lines.map((x) => ({ ...x, id: ++lineSeq.current, text: (x.logId && aiText.current.get(x.logId)) || x.text }));
    setFeed((f) => [...withId.reverse(), ...f].slice(0, MAX_FEED));
  }, []);

  // C11 비동기: 서버가 AI 문장을 다 만들면 /topic/narrate/{인생 번호} 로 알려 줌 → 이미 보이는 줄이면 그 줄만 교체
  const narrLifeId = life?.lifeId;
  useEffect(() => {
    if (!narrLifeId) return;
    const stomp = new Client({
      brokerURL: WS_URL,
      reconnectDelay: 5000,
      onConnect: () => {
        // 구독할 때 내가 누군지 같이 보냄 → 서버 문지기가 내 인생인지 확인 (채팅과 같은 방식)
        const t = localStorage.getItem('token');
        const g = localStorage.getItem('guestToken');
        const who = { ...(t ? { token: t } : {}), ...(g ? { guestToken: g } : {}) };
        stomp.subscribe(`/topic/narrate/${narrLifeId}`, (msg) => {
          try {
            const { logId, text } = JSON.parse(msg.body);
            aiText.current.set(logId, text);
            setFeed((f) => f.map((l) => (l.logId === logId ? { ...l, text } : l)));
          } catch {
            // 형식이 이상한 메시지는 무시 (기본 문구 그대로)
          }
        }, who);
      },
    });
    stomp.activate();
    return () => { stomp.deactivate(); };
  }, [narrLifeId]);

  // 인생 지도: 방금 지나간 해의 상태 (서버 LIFE_YEAR_LOG 와 같은 값, 돈 내역은 진행 중에만)
  const remember = useCallback((l, age) => {
    if (!l) return;
    setYears((m) => ({
      ...m,
      [age]: { h: Math.round(l.happiness || 0), hl: Math.round(l.health || 0), nw: l.assets, flow: l.moneyFlow || [] },
    }));
  }, []);

  // 지금까지의 인생 기록 불러오기 (새로고침·이어하기해도 기록이 비지 않게)
  const loadLogs = useCallback(async (l) => {
    // 인생 지도: 연도 기록은 나이가 오른 뒤 상태로 저장돼요 (나이 n 기록 = n-1세 한 해를 보낸 결과)
    client.get('/api/engine/years', { params: { lifeId: l.lifeId, guestToken } })
      .then((res) => {
        const m = {};
        (res.data || []).forEach((g) => {
          if (g.age > 0) m[g.age - 1] = { h: g.happiness, hl: g.health, nw: g.assets, flow: [] };
        });
        setYears((old) => ({ ...m, ...old }));
      })
      .catch((err) => console.log('인생 지도 불러오기 실패', err.response?.data));
    try {
      const res = await client.get('/api/engine/logs', { params: { lifeId: l.lifeId, guestToken } });
      // 서버는 최근 나이부터, 같은 나이는 일어난 순서 → 화면은 최신이 맨 위
      const byAge = {};
      (res.data || []).forEach((g) => { (byAge[g.age] = byAge[g.age] || []).push(g); });
      const ages = Object.keys(byAge).map(Number).sort((a, b) => b - a);
      const out = [];
      ages.forEach((age) => {
        byAge[age].slice().reverse().forEach((g) => out.push({ id: ++lineSeq.current, age, text: g.logText, big: !!g.eventId, eventId: g.eventId, hist: g.eventType === 'HIST', alert: g.alert === 'Y' }));
      });
      setFeed(out.slice(0, MAX_FEED));
    } catch (err) {
      console.log('인생 기록 불러오기 실패', err.response?.data);
    }
  }, [guestToken]);

  // ① 진행 중인 인생 불러오기 (새로고침, 이어하기, 409 뒤)
  //    상태는 서버 응답이 온 뒤(then/catch 콜백)에서만 바꿔요 - 첫 화면 effect 에서 불러도 렌더가 겹치지 않게
  const reload = useCallback(() => {
    yr.current = { data: null, fetching: false, t: 0, t0: 0, shown: 0, focus: null, focusing: false };
    setProg(0);
    return client.get('/api/engine/current', { params: { guestToken } })
      .then((res) => {
        setLife(res.data);
        loadLogs(res.data);
        setError('');
      })
      .catch((err) => {
        if (err.response?.status === 404) setError('진행 중인 인생이 없어요. 메인에서 새로 태어나 주세요.');
        else setError(errText(err));
      })
      .finally(() => setLoading(false));
  }, [guestToken, loadLogs]);

  useEffect(() => {
    if (location.state?.life) {
      loadLogs(location.state.life);
      navigate('/play', { replace: true, state: null }); // 새로고침 대비로 state 지움
    } else {
      reload();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ───────── 결정 요청 (선택·직업·이민) ─────────
  const decide = useCallback(async (url, body) => {
    const l = lifeRef.current;
    if (busyRef.current || !l) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const label = decLabel(l, url, body);
      // 따로 '결정:' 줄을 두지 않고, 결과 줄 위에 무엇을 물었는지 작게
      const q = url.endsWith('/job') ? '일자리' : url.endsWith('/destination') ? '어디로 갈까?' : l.pendingEvent?.title;
      const res = await client.post(url, { lifeId: l.lifeId, guestToken, ...body });
      setLife(res.data);
      const lines = toLines(res.data.currentAge - 1, res.data.events, res.data.alerts);
      if (lines.length && q) lines[0] = { ...lines[0], q };
      else if (!lines.length && label) lines.push({ age: res.data.currentAge - 1, kind: 'dec', text: label, q });
      pushLines(lines);
    } catch (err) {
      setNotice(errText(err));
      // 409(먼저 할 일이 있음)·400(그 결정이 이미 없음)이면 서버 상태로 다시 맞춤
      //   예: 작은 선택 창이 떠 있는 동안 서버를 재시작하면 서버의 선택은 사라져서 400 → 예전 창이 계속 남던 것
      const st = err.response?.status;
      if (st === 409 || st === 400) await reload();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [guestToken, pushLines, reload]);

  // 잠시 멈춤 닫기: 적은 글이 있으면 인생 기록에 남기고(POST /api/engine/note), 이 나이는 다시 묻지 않음
  const closeReflect = useCallback(async (text, off) => {
    const l = lifeRef.current;
    if (!l) return;
    const key = `${l.lifeId}:${l.currentAge}`;
    const next = [...reflectDone.filter((k) => k !== key), key].slice(-200);
    setReflectDone(next);
    try { localStorage.setItem('reflectDone', JSON.stringify(next)); } catch { /* 무시 */ }
    if (off) {
      setReflectOff(true);
      try { localStorage.setItem('reflectOff', 'Y'); } catch { /* 무시 */ }
    }
    const t = (text || '').trim();
    if (!t) return;
    try {
      const res = await client.post('/api/engine/note', { lifeId: l.lifeId, guestToken, text: t, atAge: l.currentAge });
      pushLines([{ age: l.currentAge, kind: 'note', text: res.data }]);
    } catch (err) {
      setNotice(errText(err));
    }
  }, [reflectDone, guestToken, pushLines]);

  // 올해의 초점 (진행을 멈추지 않음)
  //   그해를 아직 서버에 요청하기 전이면 올해 계산에 바로 들어가고, 이미 요청했으면 다음 해부터 적용돼요
  //   저장이 끝날 때까지는 그해를 요청하지 않아요 (요청이 겹치면 예전 초점으로 덮어써질 수 있어서)
  const chooseFocus = useCallback(async (focus) => {
    const l = lifeRef.current;
    if (!l) return;
    const y = yr.current;
    const late = !!(y.data || y.fetching);
    setLife((x) => ({ ...x, focusCode: focus, needFocus: false }));
    y.focus = focus;
    y.focusing = true;
    // 같은 해에 다시 고르면 앞서 고른 초점 기록은 줄을 그어 지움 (올해 몫·다음 해 몫 따로)
    const focusKey = `${l.currentAge}-${late ? 'next' : 'now'}`;
    setFeed((f) => f.map((x) => (x.focusKey === focusKey && !x.struck ? { ...x, struck: true } : x)));
    pushLines([{ age: l.currentAge, kind: 'dec', focusKey, text: `${late ? '다음 해' : '올해'} 생활 리듬을 ${ro(`'${focusLabel(focus, l)}'`)} 잡았다.` }]);
    try {
      await client.post('/api/engine/focus', { lifeId: l.lifeId, guestToken, focus });
    } catch (err) {
      setNotice(errText(err));
    } finally {
      y.focusing = false;
    }
  }, [guestToken, pushLines]);

  const ended = life?.status === 'ENDED';
  const showDest = !!(life?.needDestination && life.destinations?.length);
  const showChoice = !showDest && !!(life?.needChoice && life.pendingEvent);
  const showJob = !showDest && !showChoice && !!(life?.needJob && life.jobOffers?.length) && skipJobAge !== life.currentAge;
  const reflectKey = life ? `${life.lifeId}:${life.currentAge}` : '';
  const showReflect = !!life && life.status === 'PLAYING' && !reflectOff && REFLECT_AGES.includes(life.currentAge)
    && !reflectDone.includes(reflectKey) && !showDest && !showChoice && !showJob;
  const waiting = showDest || showChoice || showJob || showReflect;
  const yearSec = ff ? FF_SEC : yearSecOf(life?.lifeExpectancy) / speed;

  // 결정 창이 뜨면 빨리 감기 끝 (waiting 이 바뀐 렌더에서 바로 끔 - React 권장 방식, effect 로 한 번 더 그리지 않음)
  // 상태창: 작년 값 기억 (나이마다 마지막으로 본 4가지 수치) → 막대 위 '작년' 눈금과 ▲▼ 변화량
  //   새로고침 직후엔 작년 값이 없어서 눈금·변화량을 안 그림. 다른 인생이 시작되면 비움
  const [statHist, setStatHist] = useState({ lifeId: null, rows: {} });
  if (life) {
    const cur = STATS.map(([k]) => Math.max(0, Math.min(100, Math.round(life[k] || 0)))).join(',');
    const base = statHist.lifeId === life.lifeId ? statHist.rows : {};
    if (statHist.lifeId !== life.lifeId || base[life.currentAge] !== cur) setStatHist({ lifeId: life.lifeId, rows: { ...base, [life.currentAge]: cur } });
  }
  const lastYear = life ? statHist.rows[life.currentAge - 1]?.split(',').map(Number) : null;

  // 신원 기록 등급: 18세까지 집안 수저, 19세부터 내 소득(나라 안 순위) 5구간 색. 은퇴하면 마지막 등급을 흐리게
  const [lastTier, setLastTier] = useState({ lifeId: null, t: null });
  const tier = life ? tierOf(life, lastTier.lifeId === life.lifeId ? lastTier.t : null) : null;
  if (life && tier.kind === 'income' && (lastTier.lifeId !== life.lifeId || lastTier.t?.key !== tier.key || lastTier.t?.title !== tier.title)) setLastTier({ lifeId: life.lifeId, t: tier });
  // 등급이 바뀐 해: 띠가 한 번 반짝이고 '▲ 상위 12%' 배지 (색 구간이 바뀔 때만)가 잠깐 뜸 (처음 불러올 때는 안 뜸)
  const [tierSeen, setTierSeen] = useState({ lifeId: null, key: null, n: 0, pop: null });
  if (life && (tierSeen.lifeId !== life.lifeId || tierSeen.key !== tier.key)) {
    const same = tierSeen.lifeId === life.lifeId && tierSeen.key != null;
    const pop = same && tier.n && tierSeen.n && tier.n !== tierSeen.n ? { k: (tierSeen.pop?.k || 0) + 1, dir: tier.n > tierSeen.n ? 'up' : 'dn' } : tierSeen.pop;
    setTierSeen({ lifeId: life.lifeId, key: tier.key, n: tier.n || 0, pop });
  }

  const [prevWaiting, setPrevWaiting] = useState(waiting);
  if (prevWaiting !== waiting) {
    setPrevWaiting(waiting);
    if (waiting) setFf(false);
  }

  // 결정 운에 맡기기: 직업 제안·이민 목적지 (선택 이벤트는 EventChoiceModal 이 직접 처리)
  //   '자동 결정'이 켜져 있으면 고를 것을 먼저 표시하고 글 길이만큼(5~14초) 기다린 뒤 넘어감
  //   창(버튼 밖)을 누르면 그 창은 자동 결정을 멈춤 (autoStopAt: 멈춘 창의 나이·종류)
  const fateJob = useCallback(() => {
    const offers = lifeRef.current?.jobOffers || [];
    if (offers.length) decide('/api/engine/job', { jobId: offers[Math.floor(Math.random() * offers.length)].jobId });
  }, [decide]);
  const fateDest = useCallback(() => {
    const ds = lifeRef.current?.destinations || [];
    if (ds.length) decide('/api/engine/destination', { countryCode: ds[Math.floor(Math.random() * ds.length)].countryCode });
  }, [decide]);
  const [autoStopAt, setAutoStopAt] = useState(null);
  const decKind = showDest ? 'dest' : showJob ? 'job' : null;
  const decStopKey = decKind ? `${decKind}|${life?.lifeId}|${life?.currentAge}` : null;
  const decAutoOn = !!(autoChoice && decKind && autoStopAt !== decStopKey);
  const decAutoKey = !decAutoOn ? null : decKind === 'dest'
    ? autoPickOf(life.destinations, decStopKey)?.countryCode
    : autoPickOf(life.jobOffers, decStopKey)?.jobId;
  const decAutoSec = !decAutoOn ? 0 : autoWaitSec(decKind === 'dest'
    ? ['이민 갈 나라를 골라요', ...(life.destinations || []).map((d) => d.nameKo || d.countryCode)]
    : ['일자리 제안이 들어왔어요', ...(life.jobOffers || []).map((j) => j.jobName)], speed);
  useEffect(() => {
    if (!decAutoOn || busy || decAutoKey == null) return undefined;
    const t = setTimeout(() => (decKind === 'dest'
      ? decide('/api/engine/destination', { countryCode: decAutoKey })
      : decide('/api/engine/job', { jobId: decAutoKey })), decAutoSec * 1000);
    return () => clearTimeout(t);
  }, [decAutoOn, busy, decAutoKey, decAutoSec, decKind, decide]);
  const decAuto = decAutoKey == null ? undefined
    : { key: decAutoKey, sec: decAutoSec, onStop: () => setAutoStopAt(decStopKey), onOff: () => setAutoChoice(false) };

  // ② 한 해 흐르기: 막대가 차는 동안 미리 받은 그해 일을 하나씩 보여 주고, 다 차면 나이 +1
  //    매 프레임 막대는 DOM 으로 바로 칠하고(React 다시 그리기 없음), 해가 바뀔 때만 화면을 새로 그려서 버벅임 없음
  //    다음 해는 막대가 끝나기 조금 전에 미리 요청해 두어 해 사이에 멈춤이 없게 함
  const running = !!life && !ended && !paused && !hidden && !waiting && !busy && !error && !shopOpen && !costumeOpen && !endOpen;
  // 화면을 다시 그린 뒤 진행 막대를 지금 위치로 맞춤 (막대가 새로 만들어져도 0으로 보이지 않게)
  useLayoutEffect(() => { if (!ended) setProg(yr.current.t); });
  const loopRef = useRef({ yearSec, guestToken, pushLines, remember, reload });
  useEffect(() => { loopRef.current = { yearSec, guestToken, pushLines, remember, reload }; });
  useEffect(() => {
    if (!running) return undefined;
    let frame;
    let last = performance.now();
    let alive = true;
    const y = yr.current;
    y.hold = false; // 결정 창을 닫고 다시 돌기 시작

    const fetchYear = async () => {
      const l = lifeRef.current;
      y.fetching = true;
      try {
        const res = await client.post('/api/engine/next', { lifeId: l.lifeId, guestToken: loopRef.current.guestToken });
        y.data = res.data;
        y.t0 = y.t;      // 받은 때부터 남은 막대 동안 그해 일을 나눠 보여 줌
        y.shown = 0;
      } catch (err) {
        if (!alive) return;
        setNotice(errText(err));
        if (err.response?.status === 409) loopRef.current.reload();
        else setPaused(true); // 알 수 없는 오류면 멈춰서 계속 실패하지 않게
      } finally {
        y.fetching = false;
      }
    };

    const tick = (now) => {
      const dt = Math.min(0.5, (now - last) / 1000); // 프레임이 느려도 시간은 같게
      last = now;
      const { yearSec: ys, pushLines: push, remember: mem } = loopRef.current;
      if (y.hold) return; // 결정 창(직업·선택·이민)이나 사망: 화면이 멈출 때까지 다음 해를 요청하지 않음
      // 막대가 요청 시점을 넘으면 그해를 요청 (초점 저장 중이면 끝날 때까지 기다림)
      if (!y.data && !y.fetching && !y.focusing && y.t >= fetchAtOf(ys)) fetchYear();

      // 서버 응답 전에는 막대가 끝까지 차지 않게 (응답이 오면 바로 이어서 참)
      y.t = Math.min(y.data ? 1 : 0.985, y.t + dt / ys);
      setProg(y.t);

      if (y.data) {
        const d = y.data;
        const age = d.status === 'ENDED' ? d.currentAge : d.currentAge - 1;
        const all = toLines(age, d.events, d.alerts);
        const lines = all.filter((l) => !isInherit(l));
        // 그해 일을 남은 막대 위에 고르게 나눠서 하나씩
        const part = y.t0 >= 1 ? 1 : (y.t - y.t0) / (1 - y.t0);
        const due = Math.min(lines.length, Math.floor(part * (lines.length + 1)));
        if (due > y.shown) {
          push(lines.slice(y.shown, due));
          y.shown = due;
        }
        if (y.t >= 1) {
          push([...lines.slice(y.shown), ...yearEndLines(d, age), ...all.filter(isInherit)]);
          const focus = y.focus;
          mem(d, age);
          y.data = null;
          y.t = 0;
          y.t0 = 0;
          y.shown = 0;
          y.focus = null;
          setProg(0);
          // 해가 끝난 뒤 고른 초점은 서버에 이미 반영돼 있으니 화면에서도 유지
          setLife(focus ? { ...d, focusCode: focus, needFocus: false } : d);
          // 결정 창·사망이면 running 이 꺼질 때까지 다음 해를 요청하지 않음
          // (예전엔 여기서 멈춰도 다음 프레임이 한 번 더 돌아 다음 해를 미리 요청해 버려서,
          //  서버 나이가 한 살 앞서 가고 직업 제안을 눌러도 '제안받은 직업이 아니에요'로 거절됐음)
          if (d.status === 'ENDED' || d.needChoice || d.needDestination || d.needJob) {
            y.hold = true;
            return;
          }
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
    };
  }, [running]);

  // 돈 쓰기 · 투자 (C06-3): 그해 요청 중이면 끝날 때까지 기다렸다가 보냄, 사고 나면 돈·능력치만 바꾸고 기록 한 줄
  //   이미 받아 둔 그해 응답(y.data)이 있으면 거기에도 반영 (해가 끝날 때 예전 돈으로 되돌아가지 않게)
  const waitIdle = useCallback(async () => {
    while (yr.current.fetching) await new Promise((r) => setTimeout(r, 100));
  }, []);
  const onShopDone = useCallback((dto) => {
    // 돈 쓰기로 바뀐 능력치를 기록 줄 아래 효과 칩으로 (11/23: 기록에 상태 변화가 안 보였음)
    const prev = lifeRef.current || {};
    const d = (k) => Math.round((dto[k] ?? prev[k] ?? 0) - (prev[k] ?? 0));
    const fx = { effHealth: d('health'), effHappiness: d('happiness'), effKnowledge: d('knowledge'), effRelation: d('relation') };
    const hasFx = Object.values(fx).some((v) => v !== 0);
    const patch = {
      assets: dto.assets, health: dto.health, happiness: dto.happiness, knowledge: dto.knowledge,
      relation: dto.relation, investType: dto.investType, owns: dto.owns,
      houseValue: dto.houseValue, carValue: dto.carValue,
    };
    setLife((x) => ({ ...x, ...patch }));
    if (yr.current.data) yr.current.data = { ...yr.current.data, ...patch };
    if (dto.message) pushLines([{ age: prev.currentAge ?? dto.logAge, kind: 'dec', text: dto.message, ...(hasFx ? { fx } : {}) }]);
    // 이민 가기: 창을 닫고 다시 불러오면 목적지 창이 뜸 (11/30)
    if (dto.reload) { setShopOpen(false); reload(); }
  }, [pushLines, reload]);
  const closeShop = useCallback(() => setShopOpen(false), []);
  // C21 옷 가게: 인생을 불러오면 입은 착장을 받아 두고, 사거나 갈아입으면 돈·착장만 바꿈
  const wearLifeId = life?.lifeId;
  useEffect(() => {
    if (!wearLifeId) return;
    client.get('/api/costumes', { params: { lifeId: wearLifeId, guestToken } })
      .then((res) => setWear(res.data.wear || {}))
      .catch(() => { });
  }, [wearLifeId, guestToken]);
  const onCostumeDone = useCallback((data) => {
    setWear(data.wear || {});
    setLife((x) => ({ ...x, assets: data.assets }));
    if (yr.current.data) yr.current.data = { ...yr.current.data, assets: data.assets };
  }, []);
  const closeCostume = useCallback(() => setCostumeOpen(false), []);

  // 다른 탭으로 가면 멈췄다가(멈춤 버튼은 그대로), 돌아오면 다시 진행
  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // ③ 죽으면 결과 화면으로 (신영님 C18)
  useEffect(() => {
    if (!ended) return undefined;
    const t = setTimeout(() => navigate(`/result/${life.lifeId}`), RESULT_DELAY);
    return () => clearTimeout(t);
  }, [ended, life, navigate]);

  // ④ 나라 패널: 사는 나라(또는 태어난 나라)·연대가 바뀔 때만 다시 불러옴
  //    이민 전(또는 태어난 나라로 돌아옴)이면 태어난 나라 보기 단추가 없으니 늘 사는 나라
  //    출생 시대와 현재 연대가 같으면 출생 시대 보기 단추가 없으니 늘 현재 시대 (11/27 동현님)
  //    다른 인생으로 바뀌면(409 뒤 다시 불러오기 등) 보기 방식을 기본값(태어난 나라 · 현재 시대)으로 되돌림 (11/30)
  if (life && ctyLife !== life.lifeId) {
    setCtyLife(life.lifeId);
    setCtyView('born');
    setCtyEra('cur');
  }
  const ctyMode = life && life.birthCountry !== life.currentCountry ? ctyView : 'cur';
  const ctyCode = life ? (ctyMode === 'born' ? life.birthCountry : life.currentCountry) : null;
  const bornDecade = life ? Math.floor(life.birthYear / 10) * 10 : null;
  const curDecade = life ? Math.floor((life.birthYear + life.currentAge) / 10) * 10 : null;
  const eraChanged = life ? bornDecade !== curDecade : false;
  const eraMode = eraChanged ? ctyEra : 'cur';
  const ctyDecade = eraMode === 'born' ? bornDecade : curDecade;
  useEffect(() => {
    if (!life?.lifeId || !ctyCode) return undefined;
    let alive = true;
    client.get('/api/engine/country', { params: { lifeId: life.lifeId, guestToken, view: ctyMode, era: eraMode } })
      .then((res) => { if (alive) setCty(res.data); })
      .catch((err) => console.log('나라 통계 불러오기 실패', err.response?.data));
    return () => { alive = false; };
  }, [life?.lifeId, ctyCode, ctyDecade, ctyMode, eraMode, guestToken]);

  // ⑤ 특성 칸 (C13): 인생마다 한 번 + 어릴 때 기질을 고른 뒤(5세까지 선택 창이 닫힐 때) 다시
  const traitKey = life ? (life.currentAge <= 5 ? `${life.currentAge}-${life.needChoice ? 1 : 0}` : 'grown') : null;
  useEffect(() => {
    if (!life?.lifeId) return undefined;
    let alive = true;
    client.get('/api/engine/traits', { params: { lifeId: life.lifeId, guestToken } })
      .then((res) => { if (alive) setTraits(res.data); })
      .catch((err) => console.log('특성 불러오기 실패', err.response?.data));
    return () => { alive = false; };
  }, [life?.lifeId, traitKey, guestToken]);

  // 안내 문구는 3초 뒤 사라짐
  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(''), 3000);
    return () => clearTimeout(t);
  }, [notice]);

  // 이민 목적지 창이 새로 뜨거나 닫히면 한 번 누른 표시를 지움 (바뀐 렌더에서 바로)
  const needDest = life?.needDestination;
  const [prevNeedDest, setPrevNeedDest] = useState(needDest);
  if (prevNeedDest !== needDest) {
    setPrevNeedDest(needDest);
    setDestPick(null);
  }

  // 스페이스바: 멈춤/계속, Esc: 열린 도크 시트 닫기 (입력칸·버튼에서는 무시)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && sheet) { setSheet(null); return; }
      const tag = e.target.tagName;
      if (e.code !== 'Space' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      e.preventDefault();
      setPaused((p) => !p);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet]);

  // 숫자 키 1~9: 올해의 생활 리듬 고르기 (입력칸·열린 창·시트가 있으면 무시)
  useEffect(() => {
    const onDigit = (e) => {
      if (!/^[1-9]$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || sheet) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const l = lifeRef.current;
      if (!l || l.status === 'ENDED') return;
      const f = focusList(l)[Number(e.key) - 1];
      if (f) { e.preventDefault(); chooseFocus(f); }
    };
    window.addEventListener('keydown', onDigit);
    return () => window.removeEventListener('keydown', onDigit);
  }, [sheet, chooseFocus]);

  const pickSpeed = (s) => {
    setSpeed(s);
    setFf(false);
    setPaused(false);
    try { localStorage.setItem('playSpeed', String(s)); } catch { /* 무시 */ }
  };

  // 잠시 멈춤(ReflectModal) 5·50·70세 참고용 생존 비율 계산 (화면에 생존 곡선 그래프는 그리지 않음)
  const curve = useMemo(
    () => (life ? (life.survival?.length ? life.survival : survivalCurve(life.lifeExpectancy || 70, life.infantMortality || 30)) : null),
    [life?.survival, life?.lifeExpectancy, life?.infantMortality], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // ───────── 화면 ─────────
  if (loading) {
    return <div className="pp"><p className="pp-center pp-sub">인생을 불러오는 중이에요…</p></div>;
  }
  if (error && !life) {
    return (
      <div className="pp">
        <section className="pp-panel pp-center-card">
          <h3 className="pp-h">인생 진행</h3>
          <p>{error}</p>
          <Button type="primary" onClick={() => navigate('/')}>메인으로</Button>
        </section>
      </div>
    );
  }
  if (!life) return null;

  const year = life.birthYear + life.currentAge;
  const countryName = life.countryName || life.currentCountry;
  const bornName = life.birthCountryName || (life.birthCountry === life.currentCountry ? countryName : life.birthCountry);
  const countryText = countryWithHist(bornName, life.histName);
  const liveText = life.birthCountry === life.currentCountry ? countryText : countryName;
  const stageText = (life.stageCode === 'YOUTH' && life.currentAge >= 13 ? '청소년 시절' : STAGE[life.stageCode])
    || (life.currentAge < 6 ? '아기 시절' : '');
  const town = life.isUrban === 'Y' ? '도시' : '시골';
  const focusOpts = focusList(life);
  const deathAge = life.deathAge ?? life.currentAge;
  const lived = ended ? deathAge + 1 : life.currentAge;
  const region = THEMES[(COUNTRIES[life.currentCountry] || [])[1]]?.name;
  const aliveNow = curve ? curve[Math.min(curve.length - 1, life.currentAge)] : null;
  const migrated = life.birthCountry !== life.currentCountry;
  const originN = Math.max(1, Math.min(5, Math.round(life.originClass ?? life.wealthClass ?? 3)));
  const originSp = SPOONS[originN];
  const faceWear = (life.costume || wear) && typeof (life.costume || wear) === 'object' ? { ...(life.costume || wear), ride: null } : (life.costume || wear);
  const aliveFamCount = (life.family || []).filter((m) => m.alive).length;
  const latestFeed = feed[0] || null;
  const thisYearCount = latestFeed ? feed.filter((e) => e.age === latestFeed.age).length : 0;
  const questTotal = life.quests?.length || 0;
  const questDone = (life.quests || []).filter((q) => q.achieved === 'Y' || q.live === 'Y').length;
  const toggleSheet = (key) => setSheet((cur) => (cur === key ? null : key));

  // 하단 플로팅 게임 도크 메뉴 (항목별 아이콘 + 실시간 수치 배지)
  const dockItems = [
    { key: 'profile', label: '내 정보', badge: guestToken ? '임시' : null, dot: !!guestToken },
    { key: 'family', label: '가족', badge: aliveFamCount > 0 ? `${aliveFamCount}` : null },
    ...(life.peers?.length > 0 ? [{ key: 'peers', label: '동시대', badge: `${life.peers.length}` }] : []),
    { key: 'money', label: '살림', badge: null },
    ...(questTotal > 0 ? [{ key: 'quests', label: '목표', badge: `${questDone}/${questTotal}` }] : []),
    { key: 'traits', label: '특성', badge: traits?.traits?.length ? `${traits.traits.length}` : null },
    { key: 'world', label: '세상', badge: null },
  ];

  // 열린 시트 제목·부제
  const SHEET_META = {
    profile: { title: '내 정보', sub: `${life.name} · ${stageText || '아기 시절'}` },
    family: { title: '내 곁의 가족', sub: aliveFamCount > 0 ? `함께 지내는 가족 ${aliveFamCount}명` : stageText || '가족과 일상' },
    peers: { title: '같은 시대를 사는 사람들', sub: `${life.birthYear}년생 동시대 기록` },
    money: { title: '모은 자산 & 흐름', sub: '물가 반영 원화 기준' },
    quests: { title: '나의 목표', sub: `${questDone} / ${questTotal} 달성` },
    traits: { title: '타고난 특성', sub: traits?.temper ? `${traits.temper} 기질` : '적용 중' },
    world: { title: `${cty?.nameKo || countryName}${cty?.decade ? ` · ${cty.decade}년대` : ''}`, sub: '시대 통계와 10년 단위 발자취' },
  };
  const sheetMeta = sheet ? SHEET_META[sheet] : null;

  return (
    <div className={'pp hx' + (ff ? ' is-fast' : '') + (paused && !ended ? ' is-paused' : '') + (ended ? ' is-ended' : '')}
      style={{ '--tier': tier.color, '--tier-edge': tier.edge }}>
      {notice && <div className="pp-notice" role="status">{notice}</div>}

      {/* 비회원 임시 보관 1줄 안내 (비회원일 때만, 스테이지 위 얇은 띠) */}
      {guestToken && (
        <div className="pp-wrap">
          <div className="hx-guest" role="note">
            <span><i aria-hidden="true" />비회원 기록은 이 브라우저에만 임시 보관돼요. 회원가입하면 이어서 간직할 수 있어요.</span>
            <span className="hx-guest-acts">
              <button type="button" onClick={() => navigate('/join')}>회원가입</button>
              <button type="button" onClick={() => navigate('/login')}>로그인</button>
            </span>
          </div>
        </div>
      )}

      {/* ═════════ 1. 스테이지: 픽셀 마을이 주인공, HUD 판은 네 모서리에 겹쳐 얹음 ═════════
          마을(.village)은 32:13 비율 그대로 폭만 맞춤 → 높이를 자르지 않아 지붕이 안 잘림 */}
      <section className="pp-wrap hx-stage" aria-label="게임 화면">
        <div className="hx-frame">
          <div className="hx-world">
            {/* 왼쪽 위: 캐릭터 판 (누르면 내 정보) */}
            <button type="button" className="hx-plate hx-me" onClick={() => toggleSheet('profile')} title="내 정보 열기">
              <span className="hx-face" style={{ '--origin': originSp.color, '--origin-edge': originSp.edge }}>
                <Figure look={lookOf({ gender: life.gender, age: life.currentAge, costume: faceWear })} />
              </span>
              <span className="hx-me-t">
                <span className="hx-me-nm">{life.name}</span>
                <span className="hx-me-sub"><Flag cc={life.currentCountry} />{liveText} · {stageText || '아기 시절'}{life.jobStatus === 'EMPLOYED' && life.jobName ? ` · ${life.jobName}` : ''}</span>
              </span>
              <span className="hx-age"><b>{ended ? deathAge : life.currentAge}</b><small>세</small></span>
            </button>

            {/* 오른쪽 위: 순자산 판 */}
            <button type="button" className="hx-plate hx-cash" onClick={() => toggleSheet('money')} title="살림 상세 열기">
              <span className="hx-cash-lbl">{life.assets < 0 ? '남은 빚' : '순자산'} <small title={PPP_TIP}>물가 반영</small></span>
              <b className={'hx-cash-v' + (life.assets < 0 ? ' neg' : '')}>{won(life.assets, life.krwPerUsd)}</b>
              <span className="hx-cash-sub">
                {life.moneyDelta != null && life.currentAge >= 18
                  ? <em key={life.currentAge} className={life.moneyDelta < 0 ? 'neg' : 'pos'}>1년 {won(life.moneyDelta, life.krwPerUsd, true)}</em>
                  : <em className="muted">{life.currentAge < 18 ? '부모님과 함께' : '변동 없음'}</em>}
                <span key={tier.key} className="hx-tier"><i aria-hidden="true" />{tier.title}</span>
              </span>
            </button>
            {tierSeen.pop && (
              <span key={tierSeen.pop.k} className={'hx-tierpop ' + tierSeen.pop.dir} role="status">
                {tierSeen.pop.dir === 'up' ? '▲' : '▼'} {tier.title}
              </span>
            )}

            {/* 픽셀 마을 (팀원 컴포넌트 그대로) */}
            <div className="hx-canvas">
              <ChatVillage countryCode={life.currentCountry} age={life.currentAge} gender={life.gender}
                place={placeOf(life)} urban={life.isUrban === 'Y'} family={homeFamily(life)}
                house={houseOf(life)} vehicle={vehicleOf(life)} costume={life.costume || wear}
                industry={life.jobIndustry} pet={petOf(life)} happiness={life.happiness} />
            </div>

            {/* 새해 배너: 나이가 오를 때마다 한 번 (key 로 다시 재생) */}
            {!ended && <div key={`y${life.currentAge}`} className="hx-newyear" aria-hidden="true"><b>{life.currentAge}세</b><span>{year}년</span></div>}
            {paused && !ended && <div className="hx-pausemark" aria-hidden="true"><i />일시정지<small>Space</small></div>}

            {/* 왼쪽 아래: 컨디션 4개 (체력 · 기분 · 역량 · 인연) */}
            <div className="hx-plate hx-stats" role="group" aria-label="컨디션">
              {STATS.map(([key, label, color, desc], si) => {
                const v = Math.max(0, Math.min(100, Math.round(life[key] || 0)));
                const before = lastYear ? lastYear[si] : null;
                return <HudStat key={key} k={key} label={label} color={color} desc={desc} v={v} before={before} age={life.currentAge} />;
              })}
            </div>

            {/* 오른쪽 아래: 시간 판 (해 · 진행 막대 · 속도 상태) */}
            <div className="hx-plate hx-clock">
              <span className="hx-clock-yr"><b>{ended ? life.birthYear + deathAge : year}</b>년</span>
              <span className={'hx-clock-st' + (ended ? ' end' : paused ? ' pause' : ff ? ' fast' : '')}>
                <i aria-hidden="true" />{ended ? '삶의 마침표' : paused ? '일시정지' : ff ? '선택지까지 건너뛰는 중' : `1년 ≈ ${secText(yearSec)}초`}
              </span>
              <span className="hx-clock-bar" aria-hidden="true"><i ref={progTopRef} style={{ transform: `scaleX(${ended ? 1 : 0})` }} /></span>
            </div>
          </div>

          {/* 스테이지 아래 대사창: 방금 생긴 이야기 한 줄 (바뀔 때마다 미끄러져 들어옴) */}
          <div className="hx-dialog" role="status" aria-live="polite">
            <span className="hx-dialog-age">{latestFeed ? `${latestFeed.age}세` : `${life.currentAge}세`}</span>
            <p key={latestFeed?.id ?? 'none'} className={'hx-dialog-t' + (latestFeed ? ' k-' + feedKind(latestFeed) : '')}>
              {latestFeed ? splitMoney(latestFeed.text).map((p, j) => (p.k ? <span key={j} className={'fm-' + p.k}>{p.t}</span> : p.t)) : '한 해가 흐르면 이곳에 새로운 이야기가 떠올라요.'}
            </p>
            {thisYearCount > 1 && <span className="hx-dialog-more">올해 이야기 {thisYearCount}개</span>}
          </div>
        </div>
      </section>

      {/* ═════════ 2. 커맨드: 올해의 생활 리듬 (카드 · 숫자 키 1~9) | 살아온 이야기 (타임라인 로그) ═════════ */}
      <section className="pp-wrap hx-board">
        <div className="hx-card hx-cmd">
          {ended ? (
            <div className="hx-end">
              <h3 className="hx-h">삶의 마침표</h3>
              <p>
                <b>{life.name}</b> 님은 {life.birthYear + deathAge}년, {deathAge}세에 세상을 떠났어요.
                {life.deathCause && <span className="pp-sub"> ({life.deathCause})</span>}
              </p>
              <p className="pp-sub">잠시 뒤 엔딩 크레딧이 시작돼요.</p>
              <Button type="primary" onClick={() => navigate(`/result/${life.lifeId}`)}>엔딩 크레딧 바로 보기</Button>
            </div>
          ) : (
            <>
              <div className="hx-hd">
                <h3 className="hx-h">올해의 생활 리듬</h3>
                {focusOpts.length > 0 && <span className="hx-hint">숫자 키로도 골라요 · 언제든 바꿀 수 있어요</span>}
              </div>
              {focusOpts.length === 0 ? (
                <p className="hx-baby">지금은 부모님 품에서 자라는 때예요. 여섯 살부터 한 해의 생활 리듬을 직접 고를 수 있어요.</p>
              ) : (
                <>
                  {life.needFocus && <p className="hx-need"><i aria-hidden="true" />새 시기가 시작됐어요. 이번 해 생활 리듬을 골라 주세요. 두면 알아서 정해져요.</p>}
                  <div className="hx-cmds">
                    {focusOpts.map((f, i) => (
                      <button key={f} type="button" className="hx-cmdcard" aria-pressed={life.focusCode === f}
                        onClick={() => chooseFocus(f)}>
                        {i < 9 && <kbd aria-hidden="true">{i + 1}</kbd>}
                        <span className="hx-cmd-nm">{focusLabel(f, life)}</span>
                        <span className="hx-cmd-fx">
                          {(FOCUS[f]?.desc || '').split(' ').filter(Boolean).map((t) => (
                            <em key={t} className={t.endsWith('↑') ? 'up' : t.endsWith('↓') ? 'dn' : ''}>{t}</em>
                          ))}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </div>

        <div className="hx-card hx-logcard">
          <div className="hx-hd">
            <h3 className="hx-h">살아온 이야기</h3>
            <span>{year}년 · {life.name}의 {lived}번째 해</span>
          </div>
          {feed.length === 0 ? (
            <p className="pp-sub">한 해가 흐르면 여기에 이야기가 차곡차곡 쌓여요.</p>
          ) : (
            <ul className="pp-feed hx-log">
              {feed.map((e, i) => {
                const kind = feedKind(e);
                const first = i === 0 || feed[i - 1].age !== e.age;
                return (
                  <li key={e.id ?? `k${i}`} className={[kind ? 'fk-' + kind : '', e.struck ? 'fk-struck' : '', e.age === feed[0].age ? 'is-now' : '', first ? 'is-first' : ''].join(' ').trim() || undefined}>
                    <span className="a">{first ? `${e.age}세` : ''}</span>
                    <span className="x">
                      {e.q && <small className="pp-q">{e.q}</small>}
                      {e.flow?.length ? (
                        <button type="button" className="pp-ledger-b" aria-expanded={openLedger === e.id}
                          onClick={() => setOpenLedger((o) => (o === e.id ? null : e.id))}>
                          {splitMoney(e.text).map((p, j) => (p.k ? <span key={j} className={'fm-' + p.k}>{p.t}</span> : p.t))}
                          <i aria-hidden="true">{openLedger === e.id ? '▴' : '▾'}</i>
                        </button>
                      ) : splitMoney(e.text).map((p, j) => (p.k ? <span key={j} className={'fm-' + p.k}>{p.t}</span> : p.t))}
                      {e.flow?.length > 0 && openLedger === e.id && (
                        <ul className="pp-ledger-d">
                          {e.flow.map((m) => (
                            <li key={m.label}><span>{m.label}</span><span className={m.amount < 0 ? 'neg' : 'pos'}>{won(m.amount, e.krw, true)}</span></li>
                          ))}
                        </ul>
                      )}
                      {e.fx && <EffectChips effect={e.fx} />}
                      {kind === 'alert' && <span className="pp-alert" role="status"><i aria-hidden="true" />큰 사건</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* ═════════ 3. 하단 콘솔 덱 (화면 아래 고정): 진행 조작 | 메뉴 타일 | 상점 · 음악 · 나가기 ═════════ */}
      <nav className="hx-deck-wrap" aria-label="게임 조작">
        <div className="hx-deck">
          <div className="hx-deck-run" role="group" aria-label="진행 제어">
            <button type="button" className="hx-play" aria-pressed={paused} disabled={ended} onClick={() => setPaused(!paused)}
              aria-label={paused ? '재생' : '일시정지'} title={paused ? '재생 (Space)' : '일시정지 (Space)'}>
              <HxIcon name={paused ? 'play' : 'pause'} />
            </button>
            <span className="hx-speeds" role="group" aria-label="진행 속도">
              {RUNS.map(([s, name], i) => (
                <button key={s} type="button" aria-pressed={!ff && speed === s} disabled={ended} title={`${name} · ${s}배`} onClick={() => pickSpeed(s)}>
                  <span className="hx-chev" aria-hidden="true">{'›'.repeat(i + 1)}</span>{name}
                </button>
              ))}
            </span>
            <button type="button" className="hx-tbtn" aria-pressed={ff} disabled={ended || waiting}
              title="선택할 일이 생기는 해까지 빠르게 건너뛰어요" onClick={() => { setFf(!ff); setPaused(false); }}>
              <HxIcon name="skip" /><span>선택지까지</span>
            </button>
            <button type="button" className="hx-tbtn" aria-pressed={autoChoice} disabled={ended}
              title="선택 창이 뜨면 잠시 보여 준 뒤 알아서 골라요" onClick={() => setAutoChoice(!autoChoice)}>
              <HxIcon name="auto" /><span>알아서 고르기</span><em className={autoChoice ? 'on' : ''}>{autoChoice ? '켬' : '끔'}</em>
            </button>
          </div>

          <div className="hx-deck-more">
          <div className="hx-deck-menu" role="group" aria-label="정보 메뉴">
            {dockItems.map((item) => (
              <button key={item.key} type="button" className={'hx-tile' + (sheet === item.key ? ' on' : '')}
                aria-pressed={sheet === item.key} onClick={() => toggleSheet(item.key)}>
                <span className="hx-tile-ic"><DockIcon name={item.key} />{item.dot && <i className="hx-dot" aria-hidden="true" />}</span>
                <span className="hx-tile-l">{item.label}</span>
                {item.badge && <em className="hx-tile-b">{item.badge}</em>}
              </button>
            ))}
          </div>

          <div className="hx-deck-end">
            {!ended && life.currentAge >= 15 && (
              <button type="button" className="hx-tile hx-shop" disabled={waiting} title={waiting ? '선택 창을 먼저 골라 주세요' : '돈 쓰기 · 투자'}
                onClick={() => setShopOpen(true)}>
                <span className="hx-tile-ic"><HxIcon name="bag" /></span>
                <span className="hx-tile-l">돈 쓰기</span>
                {life.investType && <em className="hx-tile-b">{INV_NAME[life.investType]}</em>}
              </button>
            )}
            {!ended && (
              <button type="button" className="hx-tile" disabled={waiting} title={waiting ? '선택 창을 먼저 골라 주세요' : '옷 상점'}
                onClick={() => setCostumeOpen(true)}>
                <span className="hx-tile-ic"><HxIcon name="shirt" /></span>
                <span className="hx-tile-l">옷 상점</span>
              </button>
            )}
            <span className={'hx-bgm' + (bgm.on ? ' on' : '')} title="배경음악 · 보사노바 해변">
              <button type="button" className="hx-tile" aria-pressed={bgm.on} onClick={bgm.toggle}>
                <span className="hx-tile-ic"><HxIcon name="music" /></span>
                <span className="hx-tile-l">{bgm.missing ? '준비 중' : '음악'}</span>
              </button>
              <input type="range" min="0" max="1" step="0.05" value={bgm.volume} aria-label="음량"
                disabled={!bgm.on || bgm.missing} onChange={(e) => bgm.setVolume(e.target.value)} />
            </span>
            {!ended && (
              <button type="button" className="hx-tile hx-quit" title="이 인생을 영구히 지워요"
                onClick={() => { setEndName(''); setEndErr(''); setEndOpen(true); }}>
                <span className="hx-tile-ic"><HxIcon name="trash" /></span>
                <span className="hx-tile-l">삶 정리</span>
              </button>
            )}
            <button type="button" className="hx-tile" title="메인으로 나가요. 인생은 그대로 이어할 수 있어요" onClick={() => navigate('/')}>
              <span className="hx-tile-ic"><HxIcon name="exit" /></span>
              <span className="hx-tile-l">나가기</span>
            </button>
          </div>
          </div>
        </div>
      </nav>

      {/* ═════════ 4. 오버레이 정보 시트 (덱 메뉴 타일로 열림 · 배경 클릭/ESC 닫기) ═════════ */}
      {sheet && sheetMeta && (
        <div className="gh-sheet-back" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) setSheet(null); }}>
          <section className="gh-sheet" role="dialog" aria-modal="true" aria-label={sheetMeta.title}>
            <header className="gh-sheet-hd">
              <div className="gh-sheet-title">
                <span className="gh-sheet-ic"><DockIcon name={sheet} /></span>
                <div>
                  <h3>{sheetMeta.title}</h3>
                  <p>{sheetMeta.sub}</p>
                </div>
              </div>
              <button type="button" className="gh-sheet-x" aria-label="창 닫기" onClick={() => setSheet(null)}>✕</button>
            </header>

            <div className="gh-sheet-body">
              {sheet === 'profile' && (
                <div className="hp-pane">
                  <div className="hp-sec">
                    <div className="hp-sec-hd"><h4>내 소개</h4><span>{stageText || '아기 시절'}</span></div>
                    <dl className="hp-profile-grid">
                      <div><dt>성별</dt><dd>{life.gender === 'M' ? '남성' : '여성'}</dd></div>
                      <div><dt>출신 가정</dt><dd><Spoon level={originN} /></dd></div>
                      <div><dt>출생</dt><dd><Flag cc={life.birthCountry} />{countryText} · {life.birthYear}년</dd></div>
                      <div><dt>거주</dt><dd><Flag cc={life.currentCountry} />{countryName} · {town}</dd></div>
                      <div><dt>학력</dt><dd>{schoolText(life)}</dd></div>
                      <div><dt>직업</dt><dd>{jobText(life)}</dd></div>
                    </dl>
                  </div>
                  {guestToken && (
                    <div className="hp-sec hp-guest-box" role="note">
                      <p>비회원 기록은 이 브라우저에만 임시 보관돼요. 회원가입하면 안전하게 이어할 수 있어요.</p>
                      <div className="pp-guest-b">
                        <button type="button" className="pp-b" onClick={() => navigate('/join')}>회원가입</button>
                        <button type="button" className="pp-b" onClick={() => navigate('/login')}>로그인</button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {sheet === 'family' && (
                <div className="hp-pane">
                  <FamilyRows life={life} countryName={countryName} stageText={stageText} />
                </div>
              )}

              {sheet === 'peers' && life.peers?.length > 0 && (
                <div className="hp-pane">
                  <ul className="ln-peers">
                    {life.peers.map((p, i) => (
                      <li key={i} className={(p.alive ? 'on' : 'gone') + (p.real ? ' real' : '')}>
                        <div className="ln-peer-top">
                          <span className="ln-peer-nm">
                            <i className="ln-peer-dot" aria-hidden="true" />
                            <b>{p.name}</b>
                            {p.real && <em className="ln-peer-real">실제 플레이어</em>}
                          </span>
                          <span className="ln-peer-st">{p.alive ? '진행 중' : '마감'}</span>
                        </div>
                        <div className="ln-peer-meta">
                          <Flag cc={p.countryCode} />
                          {p.countryName || p.countryCode} · {p.gender === 'M' ? '남' : '여'}
                          {p.real && p.birthYear && p.birthYear !== life.birthYear ? ` · ${p.birthYear}년생` : ''}
                        </div>
                        <p className="ln-peer-desc">{p.alive ? `${p.age ?? life.currentAge}세 · ${p.status}` : p.status}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {sheet === 'money' && (
                <div className="hp-pane">
                  <MoneyPanel life={life} year={year} countryName={countryName} />
                  {!ended && (
                    <div className="ln-wacts">
                      {life.currentAge >= 15 && (
                        <button type="button" className="shop-b" disabled={waiting} title={waiting ? '선택 창을 먼저 골라 주세요' : undefined}
                          onClick={() => { setSheet(null); setShopOpen(true); }}>
                          돈 쓰기 · 투자{life.investType ? ` (${INV_NAME[life.investType] || ''})` : ''}
                        </button>
                      )}
                      <button type="button" className="shop-b ghost" disabled={waiting} title={waiting ? '선택 창을 먼저 골라 주세요' : undefined}
                        onClick={() => { setSheet(null); setCostumeOpen(true); }}>
                        옷 상점
                      </button>
                    </div>
                  )}
                </div>
              )}

              {sheet === 'quests' && life.quests?.length > 0 && (
                <div className="hp-pane pp-quests">
                  <ul>
                    {life.quests.map((q) => (
                      <li key={q.questId} className={q.achieved === 'Y' || q.live === 'Y' ? 'done' : q.live === 'NOW' ? 'now' : ''}>
                        <b>{q.questName}{(q.achieved === 'Y' || q.live === 'Y') && <em className="pp-qdone"> 달성</em>}
                          {q.achieved == null && q.live === 'NOW' && <em className="pp-qnow" title="끝날 때 상태로 판정해요. 지금은 조건을 채우고 있어요."> 지금 달성 중</em>}</b>
                        {q.description && <small>{q.description}</small>}
                        {q.questType === 'ASSETS' && q.achieved == null && !(life.income > 0 || life.jobStatus) && (
                          <small className="pp-qgoal">일해서 돈을 벌어 본 뒤에 마쳐야 달성돼요</small>
                        )}
                        {q.questType === 'HAPPINESS' && q.achieved == null && Number.isFinite(Number(q.targetValue)) && (
                          <small className="pp-qgoal">
                            {life.currentAge < 65
                              ? `65세까지 ${65 - life.currentAge}년 남았어요 · 지금 기분 ${Math.round(life.happiness)} / ${Number(q.targetValue)}`
                              : `지금 기분 ${Math.round(life.happiness)} / ${Number(q.targetValue)} · 끝날 때 이 이상이면 성공`}
                          </small>
                        )}
                        {q.questType === 'AGE_EXP' && (life.cohortLe ?? life.lifeExpectancy) != null && Number.isFinite(Number(q.targetValue)) && (
                          <small className="pp-qgoal">
                            목표 {Math.ceil((life.cohortLe ?? life.lifeExpectancy) + Number(q.targetValue))}세까지 ({life.cohortLe != null ? `${life.birthYear}년생 기준` : '출생 해 기준'} {Math.round(life.cohortLe ?? life.lifeExpectancy)}세 + {Number(q.targetValue)}년)
                          </small>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {sheet === 'traits' && (
                <div className="hp-pane">
                  <TraitRows data={traits} age={life.currentAge} />
                </div>
              )}

              {sheet === 'world' && (
                <div className="hp-pane">
                  <div className="hp-sec pp-cty">
                    <div className="hp-sec-hd hp-world-hd">
                      <h4>{cty?.nameKo || countryName}{cty?.decade ? ` · ${cty.decade}년대` : ''}{eraMode === 'born' ? ' (출생)' : ''}</h4>
                      {(eraChanged || migrated) && (
                        <span className="pp-ctybtns">
                          {eraChanged && (
                            <button type="button" className="pp-ctysw" onClick={() => setCtyEra(eraMode === 'born' ? 'cur' : 'born')}>
                              {eraMode === 'born' ? '현재 시대' : '출생 시대'}
                            </button>
                          )}
                          {migrated && (
                            <button type="button" className="pp-ctysw" onClick={() => setCtyView(ctyMode === 'born' ? 'cur' : 'born')}>
                              {ctyMode === 'born' ? '사는 나라' : '태어난 나라'}
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                    <dl>
                      {ctyMode === 'cur' && eraMode === 'cur' && life.histName && life.histName !== countryName && (<><dt>당시 국가명</dt><dd>{life.histName}</dd></>)}
                      {countryRows(cty).map(([k, v]) => (<Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>))}
                      {ctyMode === 'cur' && (<><dt>사는 곳</dt><dd>{town}</dd></>)}
                    </dl>
                    {cty && (
                      <p className="pp-src">
                        {cty.sourceTitle ? `출처: ${cty.sourceTitle}` : '출처: 유엔·세계은행 공개 통계'}
                        {cty.isEstimated === 'Y' ? ' (일부 추정값)' : ''}
                        {cty.regionName || region ? ` · 진학률·종사 비율은 ${cty.regionName || region} 권역 값` : ''}
                      </p>
                    )}
                  </div>

                  <div className="hp-sec">
                    <div className="hp-sec-hd"><h4>연대별 발자취</h4><span>10년 단위 요약</span></div>
                    <DecadeArchive life={life} years={years} feed={feed} />
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* C10 이민 목적지 */}
      <DecisionModal open={showDest} label="이주 선택" meta={`${life.currentAge}세 · ${year}년`}
        title="어디로 떠날까요?"
        text={life.destCosts
          ? '잘사는 나라일수록 이민 비용(정착 자금)이 비싸고 기분은 오르지만, 이민자라 소득은 깎여요. 비용을 낼 수 있는 나라만 보여요. 상위·중상위 나라는 역량 60 이상이거나 대학을 나와야 갈 수 있어요.'
          : '잘사는 나라일수록 기분은 오르지만, 이민자라 소득은 깎여요.'}
        options={(life.destinations || []).map((d) => {
          const cost = life.destCosts?.[d.countryCode];
          const gdp = d.gdpPerCapita ? `1인당 GDP ${money(d.gdpPerCapita)}` : '';
          return {
            key: d.countryCode, code: d.countryCode, title: d.nameKo || d.countryCode, tag: d.tierName,
            sub: [cost != null ? `이민 비용 ${won(cost, life.krwPerUsd)}` : '', gdp].filter(Boolean).join(' · ') || undefined,
            armed: destPick === d.countryCode,
          };
        })}
        busy={busy}
        onPick={(o) => (destPick === o.code ? decide('/api/engine/destination', { countryCode: o.code }) : setDestPick(o.code))}
        auto={decKind === 'dest' ? decAuto : undefined}
        hint={autoChoice && !decAuto ? '이번 창은 잠시 멈췄어요. 원하는 선택지를 눌러 주세요.' : undefined}
        footer={<FateFooter onFate={fateDest} busy={busy} auto={autoChoice} onAuto={setAutoChoice} hideFate={!!decAuto} />} />

      {/* 삶 정리(영구 삭제) */}
      <Modal open={endOpen} title="정말 삶을 정리할까요?" onClose={endBusy ? undefined : () => setEndOpen(false)}>
        <div className="pp-endbox">
          <p className="pp-endwarn"><b aria-hidden="true">!</b>이 인생은 <em>영구히 삭제</em>되고 되돌릴 수 없어요.</p>
          <ul className="pp-endlist">
            <li><b>{life.name}</b>({life.currentAge}세)의 이야기와 경험이 모두 지워져요.</li>
            <li>엔딩 크레딧 · 결과 화면 · 추모관에도 남지 않아요.</li>
            <li>이 인생에서 고른 목표와 산 옷도 함께 사라져요. 특성 포인트는 그대로 남아요.</li>
          </ul>
          <label className="pp-endlabel">
            확인을 위해 이름 <b>{life.name}</b>{eul(life.name).slice(life.name.length)} 그대로 입력해 주세요.
            <input value={endName} onChange={(e) => setEndName(e.target.value)} placeholder={life.name} autoComplete="off" disabled={endBusy} />
          </label>
          {endErr && <p className="pp-enderr" role="alert">{endErr}</p>}
          <div className="pp-endacts">
            <Button onClick={() => setEndOpen(false)} disabled={endBusy}>계속 살기</Button>
            <Button type="danger" disabled={endBusy || endName.trim() !== life.name}
              onClick={() => {
                setEndBusy(true);
                setEndErr('');
                client.post('/api/engine/delete', { lifeId: life.lifeId, guestToken })
                  .then(() => navigate('/', { replace: true }))
                  .catch((err) => { setEndErr(typeof err.response?.data === 'string' ? err.response.data : '삶을 정리하지 못했어요. 잠시 뒤 다시 해 주세요.'); setEndBusy(false); });
              }}>
              {endBusy ? '지우는 중…' : '영구히 삭제하기'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* C06-3 돈 쓰기 · 투자 */}
      {shopOpen && (
        <ShopSheet life={life} age={life.currentAge} guestToken={guestToken}
          waitIdle={waitIdle} onDone={onShopDone} onClose={closeShop} />
      )}

      {/* C21 옷 가게 */}
      {costumeOpen && (
        <CostumeSheet life={life} guestToken={guestToken}
          waitIdle={waitIdle} onDone={onCostumeDone} onClose={closeCostume} />
      )}

      {/* 잠시 멈춤 */}
      {showReflect && (
        <ReflectModal key={reflectKey} life={life} aliveNow={aliveNow} countryName={countryName}
          auto={autoChoice} speed={ff ? 16 : speed} onClose={closeReflect} />
      )}

      {/* C09 선택 이벤트 */}
      <EventChoiceModal key={life.pendingEvent?.eventId || 'none'}
        open={showChoice} event={life.pendingEvent} busy={busy} costs={life.choiceCosts} krw={life.krwPerUsd}
        age={life.currentAge - 1} year={year - 1}
        auto={autoChoice} onAutoChange={setAutoChoice} speed={ff ? 16 : speed}
        onChoose={(choiceId, name) => decide('/api/engine/choice', name ? { choiceId, text: name } : { choiceId })} />

      {/* C06 직업 제안 */}
      <DecisionModal open={showJob} label="일자리" meta={`${life.currentAge}세 · ${year}년`}
        title="일자리 제안이 들어왔어요"
        text={`할 수 있는 일 ${life.jobOffers?.length || 0}가지예요. 고르면 바로 그 일을 시작해요.`}
        options={(life.jobOffers || []).map((j) => ({
          key: j.jobId, jobId: j.jobId, title: j.jobName,
          tag: j.yearIncome != null ? `월 ${won(j.yearIncome / 12, life.krwPerUsd)}` : `소득 ×${j.incomeRate}`,
          sub: `${INDUSTRY[j.industry] || j.industry} · ${EDU_REQ[j.requiredEdu] || j.requiredEdu}`
            + (j.yearIncome != null ? ` · 연 ${ppp(j.yearIncome, life.krwPerUsd)} (국제 비교)` : ''),
        }))}
        busy={busy}
        onPick={(o) => decide('/api/engine/job', { jobId: o.jobId })}
        auto={decKind === 'job' ? decAuto : undefined}
        hint={autoChoice && !decAuto ? '이번 창은 잠시 멈췄어요. 원하는 선택지를 눌러 주세요.' : undefined}
        footer={(
          <FateFooter onFate={fateJob} busy={busy} auto={autoChoice} onAuto={setAutoChoice} hideFate={!!decAuto}>
            <Button type="ghost" size="sm" disabled={busy} onClick={() => setSkipJobAge(life.currentAge)}>올해는 넘기기</Button>
          </FateFooter>
        )} />
    </div>
  );
}

// ───────── 잠시 멈춤 ─────────
//   5·15·30·50·70세에 진행을 멈추고 질문 하나 + 한 줄 쓰는 칸
//   [적어 두고 계속 살기] 적은 글은 인생 기록에 따옴표로 남음 / [마음속에 담고 계속 살기]
//   자동 결정이 켜져 있으면 9초 뒤 계속 (글 칸을 누르면 다 적을 때까지 기다림)
//   [다음부터 이 창 띄우지 않기] → 이 브라우저에서 끔 (localStorage reflectOff)
const REFLECT_AGES = [5, 15, 30, 50, 70];
const REFLECT_Q = {
  5: [[() => '다섯 살 무렵 당신이 제일 좋아하던 놀이는 무엇이었나요?', (poor) => (poor ? '골목에서 하던 땅따먹기' : '이불로 지은 비밀 기지')],
  [(n) => `다섯 살 ${n}에게 누군가 꼭 해 주었으면 하는 말이 있다면?`, (poor) => (poor ? '오늘도 배불리 먹었니' : '너는 뭐든 될 수 있어')]],
  15: [[() => '열다섯 무렵, 당신의 마음을 가장 들뜨게 한 것은 무엇이었나요?', () => '방과 후 친구들과 떠들던 시간'],
  [(n) => `열다섯 살 ${n}에게 한마디 건넬 수 있다면 무슨 말을 할까요?`, () => '너무 서두르지 않아도 괜찮아']],
  30: [[(n) => `서른 즈음의 ${n}, 무엇을 위해 하루하루를 버티고 있을까요?`, () => '식구들의 웃는 얼굴'],
  [() => '서른의 당신이 가장 아끼던 하루의 한때는 언제였나요?', () => '퇴근길에 혼자 걷던 길']],
  50: [[(n) => `쉰 살이 된 ${n}, 다시 고를 수 있다면 무엇을 바꾸고 싶을까요?`, () => '조금 더 쉬어 가기'],
  [() => '지금까지 받은 도움 가운데 가장 오래 남은 것은 무엇인가요?', () => '어려울 때 얻어먹은 밥 한 끼']],
  70: [[(n) => `일흔 살 ${n}에게 가장 자랑스러운 것은 무엇일까요?`, () => '끝까지 곁에 있어 준 사람들'],
  [() => '먼 훗날 누군가 당신을 떠올린다면, 어떤 장면이면 좋겠어요?', () => '함께 웃던 저녁 식탁']],
};

function ReflectModal({ life, aliveNow, countryName, auto, speed, onClose }) {
  const age = life.currentAge;
  const [text, setText] = useState('');
  const [hold, setHold] = useState(false); // 글 칸을 누르면 자동으로 넘어가지 않음
  const qs = REFLECT_Q[age] || REFLECT_Q[30];
  const [q, ex] = qs[life.lifeId % qs.length];
  const poor = life.wealthClass <= 2;
  // 같은 나라 또래와 견주는 한 줄: 5세 다섯 살 고비 · 15세 학교 · 30세 소득 · 50·70세 또래 생존
  const mirror = [];
  const pct = (v) => `${v < 1 ? v.toFixed(1) : Math.round(v)}%`;
  if (age === 5 && life.u5Mortality != null) mirror.push(`${countryName}에서는 아이 ${(life.u5Mortality / 10).toFixed(1)}%가 다섯 살이 되기 전에 세상을 떠납니다. 이 아이는 그 고비를 넘겼습니다.`);
  else if (age === 5 && aliveNow != null) mirror.push(`같은 해 ${countryName}에서 태어난 아이 가운데 ${pct((1 - aliveNow) * 100)}는 다섯 살이 되기 전에 떠났습니다. 이 아이는 그 고비를 넘겼습니다.`);
  if (age === 15) {
    mirror.push(life.schoolStatus === 'ENROLLED' ? '열다섯, 하루의 대부분을 교실에서 보내는 나이입니다.'
      : life.marriedYn === 'Y' ? '열다섯, 벌써 한 집안을 꾸린 몸입니다.'
        : life.jobStatus === 'EMPLOYED' ? '열다섯, 책가방 대신 일감을 들고 집을 나섭니다.'
          : '열다섯, 학교 밖에서 집안일을 거들며 지냅니다.');
  }
  if (age === 30) mirror.push(life.income > 0 ? `서른, 한 해 벌이는 ${countryName} 사람들 가운데 ${rankStr(life.incomeRankCountry)}입니다.` : '서른, 지금은 들어오는 벌이가 없습니다.');
  if (age === 50 && aliveNow != null) mirror.push(`같은 해 ${countryName}에서 태어난 사람 중 ${pct(aliveNow * 100)}가 쉰 살을 맞습니다.`);
  if (age === 70 && aliveNow != null) mirror.push(`같은 해 ${countryName}에서 태어난 사람 중 ${pct(aliveNow * 100)}만 일흔을 맞습니다.`);
  const sec = speed >= 16 ? 4.5 : 9;
  useEffect(() => {
    if (!auto || hold) return undefined;
    const t = setTimeout(() => onClose(''), sec * 1000);
    return () => clearTimeout(t);
  }, [auto, hold, sec, onClose]);
  return (
    <div className="dec-back">
      <div className="dec" role="dialog" aria-modal="true" aria-labelledby="refT">
        <div className="dec-hd"><span>잠시 멈춤</span><span>{age}세 · {life.birthYear + age}년</span></div>
        <div className="dec-bd">
          <h2 id="refT" className="dec-title">{life.name}, {age}세</h2>
          {mirror.length > 0 && <p className="dec-text">{mirror.join(' ')}</p>}
          <p className="dec-q">{q(life.name)}</p>
          <textarea className="dec-note-in" maxLength={200} rows={3} value={text}
            placeholder={`예: ${ex(poor)} (적지 않아도 괜찮아요)`}
            onFocus={() => setHold(true)} onChange={(e) => { setText(e.target.value); setHold(true); }} />
          <div className="dec-ch">
            <button type="button" className="dec-opt" onClick={() => onClose(text)}>
              <span className="dec-k">1</span><b>적어 두고 계속 살기</b><small>적어 둔 한 줄은 살아온 이야기에 남아요</small>
            </button>
            <button type="button" className="dec-opt" onClick={() => onClose('')}>
              <span className="dec-k">2</span><b>마음속에 담고 계속 살기</b>
            </button>
          </div>
          {auto && !hold && (
            <>
              <div className="dec-autobar" aria-hidden="true"><i style={{ animationDuration: `${sec}s` }} /></div>
              <p className="dec-hint">조금 뒤 삶이 다시 흘러가요. 글 칸을 누르면 다 쓸 때까지 멈춰 있어요.</p>
            </>
          )}
          <div className="dec-foot">
            <button type="button" className="dec-fate-b sm" onClick={() => onClose(text, true)}>다음부터 이 창 띄우지 않기</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// 선택 창 아래 '이번만 맡기기' + '앞으로도 알아서 고르기'
function FateFooter({ onFate, busy, auto, onAuto, hideFate, children }) {
  return (
    <div className="dec-fate">
      {children}
      {!hideFate && <button type="button" className="dec-fate-b" disabled={busy} onClick={onFate}>이번만 맡기기</button>}
      <label className="dec-fate-auto">
        <input type="checkbox" checked={auto} onChange={(e) => onAuto(e.target.checked)} />
        앞으로도 알아서 고르기
      </label>
    </div>
  );
}

// 특성 칸 (C13): 특성 4종 레벨과 지금 인생에 적용되는 효과 한 줄 + 2세에 고른 기질
//   효과 문장은 lifeText.traitLine (윤아님 이벤트 확률·엔진 공부 재능에 실제로 곱해지는 값)
function TraitRows({ data, age }) {
  const list = data?.traits || [];
  const any = list.some((t) => (t.effect || 0) !== 0);
  return (
    <ul className="pp-traits">
      <li>
        <span className="pp-tr-i" aria-hidden="true">🌱</span>
        <b>기질</b>
        <span>{data?.temper ? `${data.temper} 아이` : age < 3 ? '두 살 무렵 정해져요' : '정해지지 않음'}</span>
      </li>
      {list.map((t) => {
        const v = TRAIT_VIEW[t.traitId] || { label: t.traitId, icon: '•' };
        const line = traitLine(t);
        return (
          <li key={t.traitId} className={line.on ? 'on' : ''}>
            <span className="pp-tr-i" aria-hidden="true">{v.icon}</span>
            <b>{v.label} <small>Lv.{t.level}</small></b>
            <span>{line.text}</span>
          </li>
        );
      })}
      {list.length > 0 && !any && <li className="pp-tr-note">회원은 마이페이지에서 특성을 키우면 다음 인생부터 적용돼요.</li>}
    </ul>
  );
}

// 연대별 발자취 (10년 단위 요약: 주요 사건 3줄 + 그 연대 말 순자산·체력·기분)
const ARC_RANK = ['death', 'alert', 'bad', 'ms', 'loss', 'big', 'gain', 'hist', 'woe', 'ms2', 'dec', 'warm', 'daily'];
function DecadeArchive({ life, years, feed }) {
  const maxAge = life.status === 'ENDED' ? (life.deathAge ?? life.currentAge) : life.currentAge;
  const maxDec = Math.floor(maxAge / 10);
  const rank = (e) => {
    const r = ARC_RANK.indexOf(feedKind(e));
    return r < 0 ? 99 : r;
  };
  const blocks = [];
  for (let d = maxDec; d >= 0; d--) {
    const from = d * 10;
    const to = Math.min(maxAge, from + 9);
    const items = feed
      .filter((e) => e.age >= from && e.age <= to && e.text && e.kind !== 'ledger' && e.kind !== 'note' && !e.focusKey && !e.struck)
      .map((e) => ({ e, r: rank(e) }))
      .sort((a, b) => a.r - b.r || b.e.age - a.e.age)
      .slice(0, 3)
      .map((x) => x.e);
    let snap = null;
    for (let a = to; a >= from; a--) {
      if (years[a]) { snap = { age: a, ...years[a] }; break; }
    }
    blocks.push({ d, from, to, items, snap });
  }
  if (!blocks.length) return <p className="pp-sub">아직 지나온 연대가 없어요.</p>;
  return (
    <ul className="hp-archive">
      {blocks.map((b) => (
        <li key={b.d}>
          <div className="hp-arc-hd">
            <b>{b.d === 0 ? '어린 시절 (0~9세)' : `${b.from}대 (${b.from}~${b.to}세)`}</b>
            <span>{life.birthYear + b.from}–{life.birthYear + b.to}년</span>
          </div>
          {b.snap && (
            <div className="hp-arc-snap">
              <span>체력 {b.snap.hl}</span>
              <span>기분 {b.snap.h}</span>
              {b.snap.age >= 15 && b.snap.nw != null && <span>자산 {won(b.snap.nw, life.krwPerUsd)}</span>}
            </div>
          )}
          {b.items.length > 0 ? (
            <ul className="hp-arc-list">
              {b.items.map((e, idx) => (
                <li key={e.id ?? idx}><em>{e.age}세</em> {e.text}</li>
              ))}
            </ul>
          ) : <p className="hp-arc-empty">조용히 지나간 시기였어요.</p>}
        </li>
      ))}
    </ul>
  );
}

// 나라 패널 줄 (우리 DB에 있는 값만, 값이 없는 줄은 뺌)
function countryRows(c) {
  if (!c) return [];
  const rows = [
    ['연간 출생아', c.births != null ? koBig(c.births) + '명' : null],
    ['인구', c.population != null ? koBig(c.population) + '명' : null],
    ['기대수명', c.lifeExpectancy != null ? c.lifeExpectancy.toFixed(1) + '세' : null],
    ['영아 사망률', c.infantMortality != null ? `1,000명당 ${fix1(c.infantMortality)}` : null],
    ['5세 미만 사망률', c.u5Mortality != null ? `1,000명당 ${fix1(c.u5Mortality)}` : null],
    ['1인당 GDP', c.gdpPerCapita != null ? money(c.gdpPerCapita) : null],
    ['도시 거주', c.urbanRate != null ? fix1(c.urbanRate) + '%' : null],
    ['농업 종사', c.agriRate != null ? fix1(c.agriRate) + '%' : null],
    ['공업 종사', c.industryRate != null ? fix1(c.industryRate) + '%' : null],
    ['서비스업 종사', c.serviceRate != null ? fix1(c.serviceRate) + '%' : null],
    ['초등 진학률', c.enrollElem != null ? fix1(c.enrollElem) + '%' : null],
    ['중등 진학률', c.enrollMiddle != null ? fix1(c.enrollMiddle) + '%' : null],
    ['고등 진학률', c.enrollHigh != null ? fix1(c.enrollHigh) + '%' : null],
    ['대학 진학률', c.enrollUni != null ? fix1(c.enrollUni) + '%' : null],
    ['합계출산율', c.tfr != null ? `${fix1(c.tfr)}명` : null],
    ['출생 성비', c.sexRatioBirth != null ? `여아 100명당 남아 ${Math.round(c.sexRatioBirth * 100)}명` : null],
    ['실업률', c.unemploymentRate != null ? fix1(c.unemploymentRate) + '%' : null],
    ['순이민률', c.netMigrationRate != null ? `1,000명당 ${c.netMigrationRate > 0 ? '+' : ''}${fix1(c.netMigrationRate)}` : null],
  ];
  return rows.filter((r) => r[1] != null);
}

// 지갑: 순자산 · 소득(우리 물가 기준 원화 · 국제 비교 PPP) · 배우자 소득 · 소득 위치 · 지난 1년 내역 · 재산 합계 · 소지품 · 이동 수단
function MoneyPanel({ life, year, countryName }) {
  const k = life.krwPerUsd;
  const kid = life.currentAge < 18;
  const flow = life.moneyFlow || [];
  const cRank = rankStr(life.incomeRankCountry);
  const aRank = rankStr(life.incomeRankAsia);
  const hasIncome = life.income > 0 || life.spouseIncome > 0;
  return (
    <div className="ln-wallet">
      <div className="ln-wbal">
        <div className="ln-wbal-hd">
          <span>{life.assets < 0 ? '지금 빚' : '지금 순자산'}</span>
          <span className="ln-wbal-ppp" title={PPP_TIP}>국제 비교 {ppp(life.assets, k)}</span>
        </div>
        <b className={'ln-wbal-v' + (life.assets < 0 ? ' neg' : '')}>{won(life.assets, k)}</b>
        <small className="ln-wbal-sub">
          {kid ? '부모님과 함께 지내고 있어요' : life.assets < 0 ? '갚아야 할 빚이 남아 있어요' : life.houseValue ? '내 집 시세 포함' : '모아 둔 돈'}
        </small>
      </div>

      {hasIncome && (
        <div className="ln-wincome">
          {life.income > 0 && (
            <div className="ln-wcard">
              <small>{life.jobStatus === 'RETIRED' ? '한 해 연금' : '내 연봉'}</small>
              <b>{won(life.income, k)}</b>
              <small title={PPP_TIP}>월 {won(life.income / 12, k)} · {ppp(life.income, k)}</small>
            </div>
          )}
          {life.spouseIncome > 0 && (
            <div className="ln-wcard">
              <small>배우자 연봉</small>
              <b>{won(life.spouseIncome, k)}</b>
              <small title={PPP_TIP}>월 {won(life.spouseIncome / 12, k)} · {ppp(life.spouseIncome, k)}</small>
            </div>
          )}
        </div>
      )}

      {cRank && (
        <div className="ln-wrank" title="내 연봉을 같은 나라·아시아 사람들과 견준 위치예요">
          <span>소득 위치</span>
          <span className="ln-wrank-tags">
            <b>{countryName} {cRank}</b>
            {aRank && <b>아시아 {aRank}</b>}
          </span>
        </div>
      )}

      <WorthBox life={life} k={k} />

      {!kid && life.moneyDelta != null && (
        <div className="ln-wbox">
          <div className="hd">
            <span>지난 1년 자산</span>
            <b className={life.moneyDelta < 0 ? 'neg' : 'pos'}>{won(life.moneyDelta, k, true)}</b>
          </div>
          <ul>
            {flow.slice(0, 8).map((m) => (
              <li key={m.label}><span>{m.label}</span><span className={m.amount < 0 ? 'neg' : 'pos'}>{won(m.amount, k, true)}</span></li>
            ))}
          </ul>
        </div>
      )}

      <dl className="ln-wmeta">
        <dt>소지품</dt><dd>{belongings(life, year)}</dd>
        <dt>이동 수단</dt><dd>{commute(life, year)}</dd>
      </dl>
    </div>
  );
}

// 재산 합계: 현금·투자 + 내 집 시세 + 탈것 중고 시세 = 총계
//   순자산(assets)에는 내 집 시세가 이미 들어 있고, 자동차·오토바이는 산 값을 써서 빠져 있어요
function WorthBox({ life, k }) {
  const house = life.houseValue || 0;
  const car = life.carValue || 0;
  if (!house && !car) return null;
  const cash = (life.assets || 0) - house;
  const rate = life.houseRate;
  return (
    <div className="ln-wbox">
      <div className="hd"><span>재산 합계</span><b className={cash + house + car < 0 ? 'neg' : ''}>{won(cash + house + car, k)}</b></div>
      <ul>
        <li><span>{cash < 0 ? '빚 (집 대출 등)' : '현금·예금·투자'}</span><span className={cash < 0 ? 'neg' : ''}>{won(cash, k)}</span></li>
        {house > 0 && (
          <li>
            <span>내 집 시세{rate != null && <em className={rate < 0 ? 'neg' : 'pos'}> {rate < 0 ? '▼' : '▲'}{Math.abs(rate * 100).toFixed(1)}%</em>}</span>
            <span>{won(house, k)}</span>
          </li>
        )}
        {car > 0 && <li><span>탈것 (중고 시세)</span><span>{won(car, k)}</span></li>}
      </ul>
    </div>
  );
}

// 가족과 삶 (역할 | 이름 · 나이 · 덧붙임 <small>· 사이</small> <small>직업</small>)
//   어머니·아버지·형제자매·배우자·아들·딸·친구·손주 + 내 물건 · 사는 곳 · 지금 시기
// 취미 이름 (EngineChoice.HOBBIES 와 같은 코드) · 병역 종류
const HOBBY_NAME = {
  sport: '운동', music: '노래·악기 연주', dance: '춤', screen: '텔레비전·영화 보기', sns: '스마트폰·SNS', games: '비디오 게임',
  reading: '독서', fishing: '낚시', cooking: '요리', garden: '텃밭 가꾸기', hiking: '등산·산책', travel: '여행',
  art: '그림 그리기', karaoke: '노래방', calli: '서예', gym: '헬스',
};
const SVC_KIND = { A: '육군', N: '해군', F: '공군', S: '보충역' };

// 자녀가 많으면 (4명부터) 한 줄로 모음: '6명 · 아들 3 · 딸 3' + 아랫줄 '이름 나이 · …' (11/23 동현님: 줄줄이 나와 징그러움)
//   life.family 자체는 그대로 둠 (마을 그림 homeFamily 가 아들·딸 줄을 씀)
const KIDS_FOLD = 4;
const callOf = (full) => {
  if (!full) return '';
  if (full.includes(' ')) return full.split(' ')[0];
  return full.length >= 3 ? full.slice(1) : full; // 붙여 쓰는 한·중 이름은 성을 뺌
};
const foldKids = (fam) => {
  const kids = fam.filter((m) => m.role === '아들' || m.role === '딸');
  if (kids.length < KIDS_FOLD) return fam;
  const alive = kids.filter((m) => m.alive);
  const sons = kids.filter((m) => m.role === '아들').length;
  const gone = kids.length - alive.length;
  const row = {
    role: '자녀',
    alive: true,
    info: `${kids.length}명 · 아들 ${sons} · 딸 ${kids.length - sons}` + (gone ? ` · 먼저 떠난 아이 ${gone}명` : ''),
    job: alive.map((m) => `${callOf(m.name)}${m.age != null ? ' ' + m.age + '세' : ''}`).join(' · '),
  };
  const at = fam.indexOf(kids[0]);
  const rest = fam.filter((m) => m.role !== '아들' && m.role !== '딸');
  rest.splice(Math.min(at, rest.length), 0, row);
  return rest;
};

function FamilyRows({ life, countryName, stageText }) {
  const fam = life.family ? foldKids(life.family) : life.family;
  // 반려동물 (엔진 OWNS 의 PET-종류-이름-들인나이-수명)
  const petTok = (life.owns || '').split(',').map((x) => x.trim().split('-')).find((p) => p.length === 5 && p[0] === 'PET');
  const pet = petTok ? { kind: petTok[1], name: petTok[2], at: Number(petTok[3]) } : null;
  // 취미 (HOB-코드) · 병역 (SVC-ON-전역나이-종류-개월 / SVC-DONE / SVC-EX)
  const toks = (life.owns || '').split(',').map((x) => x.trim());
  const hob = HOBBY_NAME[(toks.find((x) => x.startsWith('HOB-')) || '').slice(4)];
  const svc = toks.find((x) => x.startsWith('SVC-'));
  const svcP = svc ? svc.split('-') : null;
  const svcText = !svcP ? null : svcP[1] === 'ON'
    ? `복무 중 (${SVC_KIND[svcP[3]] || '현역'} · ${svcP[4]}개월)` : svcP[1] === 'DONE' ? '마침' : '면제';
  return (
    <div className="ln-fam">
      <ul className="ln-fam-list">
        {fam?.length ? fam.map((m, i) => {
          const head = [m.name, m.alive && m.age != null ? `${m.age}세` : null, m.info].filter(Boolean).join(' · ');
          return (
            <li key={m.role + i} className={m.alive ? 'on' : 'gone'}>
              <span className="ln-frole">{m.role}</span>
              <span className="ln-fbody">
                <span className="ln-fhead">
                  <b>{head}</b>
                  {m.alive && m.bond && <small className="ln-fbond">· {m.bond}</small>}
                  {!m.alive && <em className="ln-fgone">별세</em>}
                </span>
                {m.job && <small className="ln-fjob">{m.job}</small>}
              </span>
            </li>
          );
        }) : (
          <>
            <li><span className="ln-frole">부모님</span><span className="ln-fbody"><b>{life.parentAlive === 'N' ? '세상을 떠나심' : '살아 계심'}</b></span></li>
            <li><span className="ln-frole">배우자</span><span className="ln-fbody"><b>{life.marriedYn === 'Y' ? '있음' : '없음'}</b></span></li>
            <li><span className="ln-frole">자녀</span><span className="ln-fbody"><b>{life.childCount > 0 ? life.childCount + '명' : '없음'}</b></span></li>
          </>
        )}
      </ul>
      <div className="ln-ftags">
        {pet && <span className="ln-ftag"><b>반려동물</b> {pet.name} ({PET_WORD[pet.kind] || '반려동물'} · {Math.max(0, life.currentAge - pet.at)}년째)</span>}
        {hob && <span className="ln-ftag"><b>취미</b> {hob}</span>}
        {svcText && <span className="ln-ftag"><b>병역</b> {svcText}</span>}
        <span className="ln-ftag"><b>거주지</b> {countryName}{life.birthCountry !== life.currentCountry ? ' (이민)' : ''}</span>
        <span className="ln-ftag"><b>시기</b> {stageText || '아기 시절'}</span>
      </div>
    </div>
  );
}

// 신원 기록 뒤 무늬 (여권처럼 겹친 물결선)
// 신원 기록 사진 자리: 픽셀 얼굴 (나이대에 따라 머리색, 성별에 따라 머리 길이)
// 신원 기록 등급 (카드 테두리·띠 색): 수저와 같은 5단계 색
//   18세까지: 집안 형편(wealthClass) 수저 / 19세부터: '상위 N%' 글자, 색은 나라 안 순위 20%씩 → 흙·동·은·금·다이아 색
//   소득이 없으면 회색. 은퇴했으면 마지막으로 벌던 등급을 흐리게 (새로고침하면 기억이 없어 회색)
const NO_INCOME = { color: '#b8c0cc', edge: '#7d8796' };
function tierOf(life, last) {
  const sp = (n) => SPOONS[Math.max(1, Math.min(5, n))];
  if (life.currentAge <= 18) {
    const n = Math.round(life.wealthClass || 3);
    const s = sp(n);
    return { kind: 'spoon', key: 's' + n, n, title: s.name, sub: '', color: s.color, edge: s.edge };
  }
  if (life.income > 0 && life.incomeRankCountry != null) {
    const n = Math.max(1, Math.min(5, Math.floor(life.incomeRankCountry * 5) + 1));
    const s = sp(n);
    const top = Math.max(1, Math.round((1 - life.incomeRankCountry) * 100)); // 늘 '상위 N%'로 (하위 쪽도 상위 90% 처럼)
    return { kind: 'income', key: 'i' + n, n, title: `상위 ${top}%`, sub: '', color: s.color, edge: s.edge };
  }
  if (life.jobStatus === 'RETIRED' && last) {
    return { ...last, kind: 'retired', key: 'r' + last.n, title: '은퇴 전 ' + last.title, dim: true };
  }
  return { kind: 'none', key: 'none', n: 0, title: '소득 없음', sub: '', ...NO_INCOME };
}

// 상태창 아이콘 (선 그림, 상태 색)
const STAT_ICON = {
  health: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  happiness: <><circle cx="12" cy="12" r="8" /><path d="M9 14c1.5 1.6 4.5 1.6 6 0" /></>,
  knowledge: <><path d="M4 5c3-1 5-1 8 1 3-2 5-2 8-1v13c-3-1-5-1-8 1-3-2-5-2-8-1z" /><path d="M12 6v13" /></>,
  relation: <><circle cx="9" cy="9" r="3" /><path d="M3 19c0-3 3-5 6-5s6 2 6 5" /><circle cx="17" cy="9" r="2.5" /><path d="M17 14c2.5 0 4 1.6 4 4" /></>,
};
function StatIcon({ name, color }) {
  return (
    <svg className="pp-stat-i" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {STAT_ICON[name]}
    </svg>
  );
}

// ───────── 스테이지 왼쪽 아래 컨디션 한 칸: 작은 원 눈금 + 숫자 + 이름, 해가 바뀌면 변화량이 떠오름 ─────────
const HS_R = 17;
const HS_C = 2 * Math.PI * HS_R;
function HudStat({ k, label, color, desc, v, before, age }) {
  const diff = before == null ? null : v - before;
  return (
    <span className={'hx-st' + (v <= 20 ? ' low' : '')} style={{ '--c': color }}
      role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}
      title={`${label} ${v} · ${desc}${diff ? ` (작년보다 ${diff > 0 ? '+' : ''}${diff})` : ''}`}>
      <span className="hx-st-ring">
        <svg viewBox="0 0 44 44" aria-hidden="true">
          <circle cx="22" cy="22" r={HS_R} className="hx-st-track" />
          <circle cx="22" cy="22" r={HS_R} className="hx-st-val" transform="rotate(-90 22 22)"
            strokeDasharray={`${((v / 100) * HS_C).toFixed(1)} ${HS_C.toFixed(1)}`} />
        </svg>
        <b>{v}</b>
        {diff ? <em key={age} className={'hx-st-pop ' + (diff > 0 ? 'up' : 'dn')} aria-hidden="true">{diff > 0 ? '+' : ''}{diff}</em> : null}
      </span>
      <span className="hx-st-l"><StatIcon name={k} color={color} />{label}</span>
    </span>
  );
}

// ───────── 콘솔 덱 아이콘 (단색 선 SVG) ─────────
const HX_ICON = {
  play: <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" />,
  pause: <><rect x="6.5" y="5.5" width="4" height="13" rx="1.2" fill="currentColor" stroke="none" /><rect x="13.5" y="5.5" width="4" height="13" rx="1.2" fill="currentColor" stroke="none" /></>,
  skip: <><path d="M5 6l7 6-7 6z" /><path d="M12 6l7 6-7 6z" /></>,
  auto: <><rect x="5" y="8" width="14" height="10" rx="3" /><path d="M12 4v4M9 13h.01M15 13h.01" /></>,
  bag: <><path d="M5 8h14l-1 12H6z" /><path d="M9 8a3 3 0 0 1 6 0" /></>,
  shirt: <path d="M8 4l-4 3 2 4 2-1v10h8V10l2 1 2-4-4-3a4 4 0 0 1-8 0z" />,
  music: <><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></>,
  trash: <><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></>,
  exit: <><path d="M14 4h5v16h-5" /><path d="M10 8l-4 4 4 4M6 12h10" /></>,
};
function HxIcon({ name }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {HX_ICON[name]}
    </svg>
  );
}

// ───────── 덱 메뉴 타일 · 정보 시트 아이콘 (단색 선 SVG) ─────────
const DOCK_ICON = {
  profile: <><circle cx="12" cy="8" r="4" /><path d="M5 20c0-3.8 3.1-6 7-6s7 2.2 7 6" /></>,
  family: <path d="M12 20s-7.5-4.6-7.5-10a4.2 4.2 0 0 1 7.5-2.6A4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" />,
  peers: <><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5" /><circle cx="16.5" cy="9.5" r="2.4" /><path d="M16.5 14.5c2.2 0 4 1.5 4 4" /></>,
  money: <><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M16 12.5h5" /><circle cx="16.5" cy="12.5" r="1" /></>,
  quests: <><path d="M5 4v16" /><path d="M5 5h12l-2.5 4L17 13H5" /></>,
  traits: <path d="M12 3l2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4z" />,
  world: <><circle cx="12" cy="12" r="9" /><path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18" /></>,
};
function DockIcon({ name }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {DOCK_ICON[name] || DOCK_ICON.profile}
    </svg>
  );
}

export default PlayPage;
