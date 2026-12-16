// C03 인생 진행 화면 (주소: /play) — 넓은 화면 우선 3열 (12/16 동현님)
//   맨 위: 진행 툴바 (재생·속도·선택지까지·알아서 고르기 · 음악·삶 정리·나가기 · 1년 진행 막대)
//   본문 3열: 왼쪽 신원 기록(여권 카드 + 타고난 특성) · 살림 통장 | 가운데 마을(+ 비회원 안내 · 올해의 생활 리듬) · 올해 소식 · 컨디션 · 나의 목표 · 내 곁의 가족 | 오른쪽 살아온 이야기
//   아래 '삶의 기록': 같은 시대를 사는 사람들 · 나라·시대 · 일기장 한 줄 (일기장은 누르면 그 칸에서 펼쳐짐)
// - 엔진 흐름 동일: 한 해 = 3600 ÷ 기대수명 초 (12~120초), 막대 30% 즈음 POST /api/engine/next,
//   그해 일은 남은 막대 동안 하나씩, 막대가 다 차면 나이가 올라감 / 결정 창(C09·C10·C06)이 뜨면 멈춤 / ENDED면 /result/:lifeId
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import { familyLook } from '../village/familyLook';
import Pet from '../village/Pet';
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
// 이야기 줄인지 (올해 소식 · 일기장에 쓰는 줄): 돈 줄 · 알림 · 생활 리듬 고른 줄 · 지운 줄은 빼고
const isStory = (e) => !!e.text && e.kind !== 'ledger' && e.kind !== 'note' && !e.focusKey && !e.struck;
// 올해 소식 칸: 기록 종류 → 색 묶음 · 이름표
const NOW_TONE = { death: 'alert', alert: 'alert', bad: 'bad', woe: 'bad', loss: 'bad', gain: 'good', warm: 'good', ms: 'ms', ms2: 'ms', big: 'ms', hist: 'hist' };
const NOW_TAG = { alert: '큰 사건', bad: '힘든 일', good: '좋은 일', ms: '삶의 마디', hist: '세상 소식', plain: '올해 소식' };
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
  const [ff, setFf] = useState(false);                // 선택지까지 빨리 감기
  const [openLedger, setOpenLedger] = useState(null);  // 펼친 '지난 1년 순자산' 줄 (돈 내역)
  const [busy, setBusy] = useState(false);            // 결정 요청 중
  const [skipJobAge, setSkipJobAge] = useState(null); // 이 나이엔 직업 제안 건너뜀
  // 잠시 멈춤: 5·15·30·50·70세에 한 번, 이미 본 나이는 이 브라우저에 기억 ('인생번호:나이')
  const [reflectOff, setReflectOff] = useState(() => { try { return localStorage.getItem('reflectOff') === 'Y'; } catch { return false; } });
  const [reflectDone, setReflectDone] = useState(() => { try { return JSON.parse(localStorage.getItem('reflectDone') || '[]'); } catch { return []; } });
  const [destPick, setDestPick] = useState(null);     // 이민 목적지: 한 번 누르면 표시, 한 번 더 누르면 결정
  const [hidden, setHidden] = useState(typeof document !== 'undefined' && document.hidden);
  const [years, setYears] = useState({});             // 연대별 발자취용 해 기록 { h, hl, nw, flow }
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

  // 연도별 기록: 방금 지나간 해의 상태 (서버 LIFE_YEAR_LOG 와 같은 값, 돈 내역은 진행 중에만)
  const remember = useCallback((l, age) => {
    if (!l) return;
    setYears((m) => ({
      ...m,
      [age]: { h: Math.round(l.happiness || 0), hl: Math.round(l.health || 0), nw: l.assets, flow: l.moneyFlow || [] },
    }));
  }, []);

  // 지금까지의 인생 기록 불러오기 (새로고침·이어하기해도 기록이 비지 않게)
  const loadLogs = useCallback(async (l) => {
    // 연도별 기록: 연도 기록은 나이가 오른 뒤 상태로 저장돼요 (나이 n 기록 = n-1세 한 해를 보낸 결과)
    client.get('/api/engine/years', { params: { lifeId: l.lifeId, guestToken } })
      .then((res) => {
        const m = {};
        (res.data || []).forEach((g) => {
          if (g.age > 0) m[g.age - 1] = { h: g.happiness, hl: g.health, nw: g.assets, flow: [] };
        });
        setYears((old) => ({ ...m, ...old }));
      })
      .catch((err) => console.log('연도별 기록 불러오기 실패', err.response?.data));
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

  // 올해의 생활 리듬 (진행을 멈추지 않음)
  //   그해를 아직 서버에 요청하기 전이면 올해 계산에 바로 들어가고, 이미 요청했으면 다음 해부터 적용돼요
  //   저장이 끝날 때까지는 그해를 요청하지 않아요 (요청이 겹치면 예전 생활 리듬으로 덮어써질 수 있어서)
  const chooseFocus = useCallback(async (focus) => {
    const l = lifeRef.current;
    if (!l) return;
    const y = yr.current;
    const late = !!(y.data || y.fetching);
    setLife((x) => ({ ...x, focusCode: focus, needFocus: false }));
    y.focus = focus;
    y.focusing = true;
    // 같은 해에 다시 고르면 앞서 고른 생활 리듬 기록은 줄을 그어 지움 (올해 몫·다음 해 몫 따로)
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
  //   '알아서 고르기'이 켜져 있으면 고를 것을 먼저 표시하고 글 길이만큼(5~14초) 기다린 뒤 넘어감
  //   창(버튼 밖)을 누르면 그 창은 알아서 고르기을 멈춤 (autoStopAt: 멈춘 창의 나이·종류)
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
      // 막대가 요청 시점을 넘으면 그해를 요청 (생활 리듬 저장 중이면 끝날 때까지 기다림)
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
          // 해가 끝난 뒤 고른 생활 리듬은 서버에 이미 반영돼 있으니 화면에서도 유지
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

  // 스페이스바: 멈춤/계속 (입력칸·버튼에서는 무시)
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target.tagName;
      if (e.code !== 'Space' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      e.preventDefault();
      setPaused((p) => !p);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 숫자 키 1~4: 올해의 생활 리듬 고르기 (화면에 보이는 4개, 입력칸·열린 창이 있으면 무시)
  useEffect(() => {
    const onDigit = (e) => {
      if (!/^[1-4]$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const l = lifeRef.current;
      if (!l || l.status === 'ENDED') return;
      const f = focusList(l).slice(0, 4)[Number(e.key) - 1];
      if (f) { e.preventDefault(); chooseFocus(f); }
    };
    window.addEventListener('keydown', onDigit);
    return () => window.removeEventListener('keydown', onDigit);
  }, [chooseFocus]);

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
  const faceWear = (life.costume || wear) && typeof (life.costume || wear) === 'object' ? { ...(life.costume || wear), ride: null } : (life.costume || wear);
  const aliveFamCount = (life.family || []).filter((m) => m.alive).length;
  // 올해 소식: 이야기 줄만 (해 끝 돈 줄 'ledger' · 알림 'note' · 생활 리듬 고른 줄 · 지운 줄은 빼고)
  //   한 해 줄은 거꾸로 쌓여서 feed[0] 이 '지난 1년 자산' 돈 줄일 때가 많음 → 그대로 쓰면 제목이 돈 줄이 됨
  const story = feed.filter(isStory);
  const latestFeed = story[0] || null;
  const thisYearCount = latestFeed ? story.filter((e) => e.age === latestFeed.age).length : 0;
  const nowTone = latestFeed ? NOW_TONE[feedKind(latestFeed)] || 'plain' : 'plain';
  const nowAge = latestFeed ? latestFeed.age : life.currentAge;
  const diary = diaryPages(life, years, feed);
  const yearRest = latestFeed ? story.slice(1).filter((e) => e.age === latestFeed.age).slice(0, 3) : [];
  const questTotal = life.quests?.length || 0;
  const questDone = (life.quests || []).filter((q) => q.achieved === 'Y' || q.live === 'Y').length;

  return (
    <div className={'pp dk' + (ff ? ' is-fast' : '') + (paused && !ended ? ' is-paused' : '') + (ended ? ' is-ended' : '')}
      style={{ '--tier': tier.color, '--tier-edge': tier.edge }}>
      {notice && <div className="pp-notice" role="status">{notice}</div>}

      {/* ═════════ 진행 툴바 (위에 붙음): 재생 · 속도 · 선택지까지 · 알아서 고르기 · 상태 | 음악 · 삶 정리 · 나가기 ═════════ */}
      <div className="dk-bar">
        <div className="pp-wrap dk-bar-in">
          <div className="dk-run" role="group" aria-label="진행 제어">
            <button type="button" className="dk-play" aria-pressed={paused} disabled={ended} onClick={() => setPaused(!paused)}
              title={paused ? '재생 (Space)' : '일시정지 (Space)'}>
              <HxIcon name={paused ? 'play' : 'pause'} /><span>{paused ? '재생' : '일시정지'}</span>
            </button>
            <span className="dk-seg" role="group" aria-label="진행 속도">
              {RUNS.map(([s, name]) => (
                <button key={s} type="button" aria-pressed={!ff && speed === s} disabled={ended} title={`${name} · ${s}배`} onClick={() => pickSpeed(s)}>
                  {name}
                </button>
              ))}
            </span>
            <button type="button" className="dk-btn" aria-pressed={ff} disabled={ended || waiting}
              title="선택할 일이 생기는 해까지 빠르게 건너뛰어요" onClick={() => { setFf(!ff); setPaused(false); }}>
              <HxIcon name="skip" /><span>선택지까지</span>
            </button>
            <button type="button" className="dk-btn" aria-pressed={autoChoice} disabled={ended}
              title="선택 창이 뜨면 잠시 보여 준 뒤 알아서 골라요" onClick={() => setAutoChoice(!autoChoice)}>
              <HxIcon name="auto" /><span>알아서 고르기</span><em className={autoChoice ? 'on' : ''}>{autoChoice ? '켬' : '끔'}</em>
            </button>
            <span className={'dk-state' + (ended ? ' end' : paused ? ' pause' : ff ? ' fast' : '')}>
              <i aria-hidden="true" />{ended ? '삶의 마침표' : paused ? '일시정지' : ff ? '건너뛰는 중' : `1년 ≈ ${secText(yearSec)}초`}
            </span>
          </div>
          <div className="dk-sys">
            <span className={'dk-bgm' + (bgm.on ? ' on' : '')} title="배경음악 · 보사노바 해변">
              <button type="button" className="dk-btn" aria-pressed={bgm.on} onClick={bgm.toggle}>
                <HxIcon name="music" /><span>{bgm.missing ? '준비 중' : '음악'}</span>
              </button>
              <input type="range" min="0" max="1" step="0.05" value={bgm.volume} aria-label="음량"
                disabled={!bgm.on || bgm.missing} onChange={(e) => bgm.setVolume(e.target.value)} />
            </span>
            {!ended && (
              <button type="button" className="dk-btn dk-quit" title="이 인생을 영구히 지워요"
                onClick={() => { setEndName(''); setEndErr(''); setEndOpen(true); }}>
                <HxIcon name="trash" /><span>삶 정리</span>
              </button>
            )}
            <button type="button" className="dk-btn" title="메인으로 나가요. 인생은 그대로 이어할 수 있어요" onClick={() => navigate('/')}>
              <HxIcon name="exit" /><span>나가기</span>
            </button>
          </div>
        </div>
        <div className="dk-prog" aria-hidden="true"><i ref={progTopRef} style={{ transform: `scaleX(${ended ? 1 : 0})` }} /></div>
      </div>

      {/* ═════════ 본문 3열: 왼쪽(신원 기록 · 살림 통장) | 가운데(마을 · 올해 소식 · 컨디션 · 생활 리듬) | 오른쪽(살아온 이야기) ═════════ */}
      <div className="pp-wrap dk-grid">
        {/* ───── 왼쪽: 신원 기록 · 살림 통장 ───── */}
        <aside className="dk-side" aria-label="내 상태">
          {/* 신원 기록 (여권 카드): 물결 무늬 + 등급색 띠 + 테이프로 붙인 폴라로이드
              띠 색 = 18세까지 집안 수저, 19세부터 내 소득 위치 (은퇴하면 마지막 등급을 흐리게) */}
          <section className={'dk-card dk-pass' + (tier.dim ? ' dim' : '')} style={{ '--tier': tier.color, '--tier-edge': tier.edge }}>
            <Guilloche />
            <div className="dk-pass-band" key={tier.key}>
              <span className="dk-pass-kind">신원 기록 · {life.currentCountry}</span>
              <span className="dk-pass-chip" title={tier.kind === 'spoon' ? '18세까지는 집안 형편으로 정해져요' : '내 소득을 사는 나라 사람들과 견준 위치예요'}>
                <i aria-hidden="true" />{tier.title}
              </span>
            </div>
            {tierSeen.pop && (
              <span key={tierSeen.pop.k} className={'dk-tierpop ' + tierSeen.pop.dir} role="status">
                {tierSeen.pop.dir === 'up' ? '▲' : '▼'} {tier.title}
              </span>
            )}
            <div className="dk-pass-in">
              <Portrait look={lookOf({ gender: life.gender, age: life.currentAge, costume: faceWear })} cap={`${ended ? deathAge : life.currentAge}세`} />
              <div className="dk-pass-who">
                <span className="dk-pass-nm">{life.name}</span>
                <span key={`a${life.currentAge}`} className="dk-pass-yr">{ended ? life.birthYear + deathAge : year}년 · {stageText || '아기 시절'}</span>
                <dl className="dk-pass-dl">
                  <dt>성별</dt><dd>{life.gender === 'M' ? '남성' : '여성'}</dd>
                  <dt>출생</dt><dd><Flag cc={life.birthCountry} />{countryText} · {life.birthYear}년</dd>
                  <dt>거주</dt><dd><Flag cc={life.currentCountry} />{countryName} · {town}</dd>
                  <dt>출신 가정</dt><dd><Spoon level={originN} /></dd>
                  <dt>학력</dt><dd>{schoolText(life)}</dd>
                  <dt>직업</dt><dd>{jobText(life)}</dd>
                  {tier.kind !== 'spoon' && <><dt>소득</dt><dd>{tier.title}</dd></>}
                </dl>
              </div>
            </div>
            <TraitChips data={traits} age={life.currentAge} />
          </section>

          {/* 살림 통장: 통장 카드(순자산) · 연봉 · 소득 위치 막대 · 재산 구성 · 지난 1년 들고 난 돈 · 내 물건 · 주로 다니는 곳 */}
          <section className="dk-card dk-wallet">
            <Wallet life={life} year={year} countryName={countryName} />
            {!ended && (
              <div className="dk-shop">
                {life.currentAge >= 15 && (
                  <button type="button" className="dk-shopbtn main" disabled={waiting} title={waiting ? '선택 창을 먼저 골라 주세요' : undefined}
                    onClick={() => setShopOpen(true)}>
                    <HxIcon name="bag" /><span>돈 쓰기 · 투자</span>{life.investType && <small>{INV_NAME[life.investType]}</small>}
                  </button>
                )}
                <button type="button" className="dk-shopbtn" disabled={waiting} title={waiting ? '선택 창을 먼저 골라 주세요' : undefined}
                  onClick={() => setCostumeOpen(true)}>
                  <HxIcon name="shirt" /><span>옷 상점</span>
                </button>
              </div>
            )}
          </section>
        </aside>

        {/* ───── 가운데: 마을 · 올해 소식 · 컨디션 · 생활 리듬 ───── */}
        <div className="dk-center">
          {/* 픽셀 마을: 위에 아무것도 얹지 않음 (32:13 비율 그대로) */}
          <section className="dk-world" aria-label="마을">
            <ChatVillage countryCode={life.currentCountry} age={life.currentAge} gender={life.gender}
              place={placeOf(life)} urban={life.isUrban === 'Y'} family={homeFamily(life)}
              house={houseOf(life)} vehicle={vehicleOf(life)} costume={life.costume || wear}
              industry={life.jobIndustry} pet={petOf(life)} happiness={life.happiness} />
            {/* 마을(같은 나라 접속) 바로 아래: 비회원 안내 한 줄 + 올해의 생활 리듬 (단추를 한 줄로 줄여서) */}
            {guestToken && (
              <p className="dk-world-guest" role="note">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                <span><b>비회원 기록</b>은 이 브라우저에만 임시 보관돼요. 회원가입하면 이어서 간직할 수 있어요.</span>
              </p>
            )}
            {!ended && (
              <div className={'dk-rhythm' + (life.needFocus ? ' need' : '')}>
                <span className="dk-rhythm-h">
                  올해의 생활 리듬
                  {focusOpts.length > 0 && life.needFocus && <small>새 시기 · 골라 주세요</small>}
                </span>
                {focusOpts.length === 0 ? (
                  <span className="dk-rhythm-baby">부모님 품에서 자라는 때예요 · 여섯 살부터 고를 수 있어요</span>
                ) : (
                  <span className="dk-rhythm-body">
                    <span className="dk-rhythm-list">
                      {focusOpts.slice(0, 4).map((f) => (
                        <button key={f} type="button" className="dk-rh" aria-pressed={life.focusCode === f}
                          title={FOCUS[f]?.desc} onClick={() => chooseFocus(f)}>
                          <span className="dk-rh-nm">{focusLabel(f, life)}</span>
                          <span className="dk-rh-fx">
                            {(FOCUS[f]?.desc || '').split(' ').filter(Boolean).map((t) => (
                              <em key={t} className={t.endsWith('↑') ? 'up' : t.endsWith('↓') ? 'dn' : ''}>{t}</em>
                            ))}
                          </span>
                        </button>
                      ))}
                    </span>
                  </span>
                )}
              </div>
            )}
          </section>

          {/* 올해 소식: 가장 최근 이야기 한 줄을 크게 (마을부터 여기까지 첫 화면에 들어오게 낮게)
              왼쪽 위 이름표 = 일의 성격(좋은 일·힘든 일·큰 사건·삶의 마디·세상 소식) 색, 오른쪽에 나이를 크게 흐리게
              같은 해 앞선 소식은 아래 한 줄로 이어 붙임 */}
          <div className={'dk-now t-' + nowTone} role="status" aria-live="polite">
            <span className="dk-now-age" aria-hidden="true">{nowAge}</span>
            <div className="dk-now-top">
              <span className="dk-now-tag">{NOW_TAG[nowTone]}</span>
              <span className="dk-now-when">{nowAge}세 · {life.birthYear + nowAge}년</span>
              {thisYearCount > 1 && <span className="dk-now-cnt">올해 {thisYearCount}개</span>}
            </div>
            <p key={latestFeed?.id ?? 'none'} className="dk-now-t">
              {latestFeed ? splitMoney(latestFeed.text).map((p, j) => (p.k ? <span key={j} className={'fm-' + p.k}>{p.t}</span> : p.t)) : '한 해가 흐르면 이곳에 새로운 소식이 떠올라요.'}
            </p>
            {(latestFeed?.fx || yearRest.length > 0) && (
              <div className="dk-now-foot">
                {latestFeed?.fx && <EffectChips effect={latestFeed.fx} />}
                {yearRest.length > 0 && (
                  <ul className="dk-now-rest" title={yearRest.map((e) => e.text).join('\n')}>
                    {yearRest.map((e, i) => (
                      <li key={e.id ?? i} className={'t-' + (NOW_TONE[feedKind(e)] || 'plain')}>{e.text}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <section className="dk-card dk-cond">
            <h3 className="dk-h">컨디션<small>0–100 · 지난해와 비교</small></h3>
            <div className="dk-stats">
              {STATS.map(([key, label, color, desc], si) => {
                const v = Math.max(0, Math.min(100, Math.round(life[key] || 0)));
                const before = lastYear ? lastYear[si] : null;
                return <HudStat key={key} k={key} label={label} color={color} desc={desc} v={v} before={before} age={life.currentAge} />;
              })}
            </div>
          </section>

          {ended && (
            <section className="dk-card dk-cmd">
              <div className="dk-end">
                <h3 className="dk-h">삶의 마침표</h3>
                <p>
                  <b>{life.name}</b> 님은 {life.birthYear + deathAge}년, {deathAge}세에 세상을 떠났어요.
                  {life.deathCause && <span className="pp-sub"> ({life.deathCause})</span>}
                </p>
                <p className="pp-sub">잠시 뒤 엔딩 크레딧이 시작돼요.</p>
                <Button type="primary" onClick={() => navigate(`/result/${life.lifeId}`)}>엔딩 크레딧 바로 보기</Button>
              </div>
            </section>
          )}
          {life.quests?.length > 0 && (
            <section className="dk-card pp-quests dk-p-goals">
              <h3 className="dk-h"><span className="dk-hic"><DockIcon name="quests" /></span>나의 목표<small>{questDone} / {questTotal} 달성</small></h3>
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
            </section>
          )}
          <section className="dk-card dk-p-fam">
            <h3 className="dk-h"><span className="dk-hic"><DockIcon name="family" /></span>내 곁의 가족<small>{aliveFamCount > 0 ? `함께하는 가족 ${aliveFamCount}명` : '가족'}</small></h3>
            <FamilyTree life={life} look={lookOf({ gender: life.gender, age: life.currentAge, costume: faceWear })} />
          </section>
        </div>

        {/* ───── 오른쪽: 살아온 이야기 (왼쪽·가운데 높이에 맞추고 안에서 굴림) ───── */}
        <aside className="dk-card dk-log" aria-label="살아온 이야기">
          <h3 className="dk-h"><span className="dk-hic"><HxIcon name="clock" /></span>살아온 이야기<small>{lived}번째 해</small></h3>
          <div className="dk-log-body">
            {feed.length === 0 ? (
              <p className="pp-sub">한 해가 흐르면 여기에 이야기가 차곡차곡 쌓여요.</p>
            ) : (
              <ul className="pp-feed dk-feed">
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
        </aside>
      </div>

      {/* ═════════ 아래 '삶의 기록': 메뉴에 숨기지 않고 전부 펼쳐 둠 (줄마다 높이를 맞춤) ═════════
          한 줄에 같은 시대를 사는 사람들 | 나라·시대 | 연대별 발자취(일기장, 누르면 같은 칸에서 한 쪽씩 펼침) (가족·목표는 가운데, 타고난 특성은 신원 기록 아랫단) */}
      <section className="pp-wrap dk-info" aria-label="삶의 기록">
        <h2 className="dk-info-h">삶의 기록<small>{life.name} · {life.birthYear}년생</small></h2>

        <div className="dk-row dk-row-3">
          {life.peers?.length > 0 && (
            <section className="dk-card dk-panel dk-p-peers">
              <h3 className="dk-h"><span className="dk-hic"><DockIcon name="peers" /></span>같은 시대를 사는 사람들<small title={`${life.birthYear}년생 무렵`}>{life.peers.filter((p) => p.alive).length}/{life.peers.length}명 진행 중</small></h3>
              <ul className="dk-peers">
                {life.peers.map((p, i) => (
                  <li key={i} className={(p.alive ? 'on' : 'gone') + (p.real ? ' real' : '')}>
                    <Flag cc={p.countryCode} />
                    <b>{p.name}</b>
                    <span className="dk-peer-st">
                      {p.alive ? `${p.age ?? life.currentAge}세 · ${p.status}` : p.status}
                    </span>
                    <i className="dk-peer-dot" title={p.alive ? '진행 중' : '마감'} aria-label={p.alive ? '진행 중' : '마감'} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="dk-card dk-panel pp-cty dk-p-cty">
            <h3 className="dk-h">
              <span className="dk-hic"><DockIcon name="world" /></span>
              {cty?.nameKo || countryName}{cty?.decade ? ` · ${cty.decade}년대` : ''}{eraMode === 'born' ? ' (출생)' : ''}
              <small>그 시대 나라 모습</small>
            </h3>
            <div className="dk-cty-meta">
              {ctyMode === 'cur' && eraMode === 'cur' && life.histName && life.histName !== countryName && <span className="dk-cty-chip"><small>당시 국가명</small>{life.histName}</span>}
              {ctyMode === 'cur' && <span className="dk-cty-chip"><small>사는 곳</small>{town}</span>}
              {eraChanged && (
                <button type="button" className="pp-ctysw" onClick={() => setCtyEra(eraMode === 'born' ? 'cur' : 'born')}>
                  {eraMode === 'born' ? '현재 시대 보기' : '출생 시대 보기'}
                </button>
              )}
              {migrated && (
                <button type="button" className="pp-ctysw" onClick={() => setCtyView(ctyMode === 'born' ? 'cur' : 'born')}>
                  {ctyMode === 'born' ? '사는 나라 보기' : '태어난 나라 보기'}
                </button>
              )}
            </div>
            <CountryBoard c={cty} />
            {cty && (
              <p className="pp-src">
                {cty.sourceTitle ? `출처: ${cty.sourceTitle}` : '출처: 유엔·세계은행 공개 통계'}
                {cty.isEstimated === 'Y' ? ' (일부 추정값)' : ''}
                {cty.regionName || region ? ` · 진학률·종사 비율은 ${cty.regionName || region} 권역 값` : ''}
              </p>
            )}
          </section>

          <DiaryBox life={life} pages={diary} />
        </div>

      </section>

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
//   알아서 고르기이 켜져 있으면 9초 뒤 계속 (글 칸을 누르면 다 적을 때까지 기다림)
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

// ───────── 연대별 발자취 = 내 일기장 ─────────
//   덮여 있을 땐 표지(삶의 기록 셋째 칸): '○○의 일기장' · 쓴 해 · 장 수 · 고무줄 · '눌러서 펼치기'
//   누르면 같은 칸에서 한 쪽씩 펼침: 10년 = 한 쪽, ◀ ▶ 로 넘김, '덮기'로 닫음
//   쪽마다 중요한 일 6개까지 나이 순(큰 일은 형광펜) · '그 밖의 일 n개' · 맨 아래 '그 무렵 나는' 쪽지
//   글씨는 손글씨체(나눔손글씨 펜, 구글 글꼴을 이 화면에서만 불러옴)
const DIARY_FONT = 'https://fonts.googleapis.com/css2?family=Nanum+Pen+Script&display=swap';
const useDiaryFont = () => {
  useEffect(() => {
    if (document.getElementById('font-diary')) return;
    const l = document.createElement('link');
    l.id = 'font-diary';
    l.rel = 'stylesheet';
    l.href = DIARY_FONT;
    document.head.appendChild(l);
  }, []);
};
const ARC_RANK = ['death', 'alert', 'bad', 'ms', 'loss', 'big', 'gain', 'hist', 'woe', 'ms2', 'dec', 'warm', 'daily'];
const ARC_BIG = new Set(['death', 'alert', 'bad', 'ms', 'loss', 'big', 'gain', 'hist']);
const ARC_PICK = 6;

// 그림일기 그림: 문장 낱말로 장면을 고름 (못 찾으면 일의 성격 색으로) → [큰 그림, 작은 그림]
const PIC_RULES = [
  [/세상을 떠|숨을 거두|눈을 감|생을 마/, ['🕊️', '🌙']],
  [/결혼|식을 올|웨딩|신혼/, ['💒', '💍']],
  [/임신|출산|아이가 태어|품에 안|첫째|둘째|셋째|아들이 태어|딸이 태어/, ['👶', '🍼']],
  [/입학|첫 등교|학교에 들어|입교/, ['🎒', '🏫']],
  [/졸업/, ['🎓', '🌸']],
  [/승진|임원|팀장/, ['📈', '🎉']],
  [/취업|입사|출근|일을 시작|일자리를 얻|합격|채용/, ['💼', '🏢']],
  [/은퇴|정년/, ['🪑', '☕']],
  [/입대|군대|전역|복무/, ['🪖', '🎖️']],
  [/이민|비행기|국경|새 나라/, ['✈️', '🧳']],
  [/이사|집을 샀|내 집|새집/, ['🏠', '📦']],
  [/입원|수술|진단|병원|투병|앓/, ['🏥', '💊']],
  [/사고|다쳤|부상/, ['🚑', '🩹']],
  [/이별|헤어|이혼/, ['💔', '🌧️']],
  [/사랑|연애|고백|첫 만남|데이트|사귀/, ['💕', '🌷']],
  [/강아지|고양이|반려/, ['🐶', '🐾']],
  [/실직|해고|파산|빚|잃었/, ['🌧️', '💸']],
  [/상여|대박|복권|투자|벌었/, ['💰', '✨']],
  [/전쟁|폭격|피란|난리/, ['⛺', '🌧️']],
  [/선거|대통령|혁명|올림픽|월드컵|뉴스/, ['📻', '🌏']],
];
const PIC_TONE = { good: ['☀️', '🌈'], bad: ['🌧️', '☂️'], alert: ['⚡', '❗'], ms: ['⭐', '📖'], hist: ['📻', '🌏'], plain: ['✏️', '🌼'] };
function diaryPic(text, tone, age) {
  if (age === 0 && /태어/.test(text)) return ['👶', '🌟'];
  const hit = PIC_RULES.find(([re]) => re.test(text || ''));
  return hit ? hit[1] : (PIC_TONE[tone] || PIC_TONE.plain);
}

// 10년마다 한 쪽: { d, from, to, items(나이 순), more, snap(그 시기 끝 무렵 체력·기분·자산) }
function diaryPages(life, years, feed) {
  const maxAge = life.status === 'ENDED' ? (life.deathAge ?? life.currentAge) : life.currentAge;
  const rank = (e) => {
    const r = ARC_RANK.indexOf(feedKind(e));
    return r < 0 ? 99 : r;
  };
  const pages = [];
  for (let d = 0; d <= Math.floor(maxAge / 10); d++) {
    const from = d * 10;
    const to = Math.min(maxAge, from + 9);
    const all = feed.filter((e) => e.age >= from && e.age <= to && isStory(e));
    const items = all
      .map((e) => ({ e, r: rank(e) }))
      .sort((a, b) => a.r - b.r || a.e.age - b.e.age)
      .slice(0, ARC_PICK)
      .map((x) => x.e)
      .sort((a, b) => a.age - b.age);
    let snap = null;
    for (let a = to; a >= from; a--) {
      if (years[a]) { snap = { age: a, ...years[a] }; break; }
    }
    pages.push({ d, from, to, items, more: all.length - items.length, total: all.length, snap });
  }
  return pages;
}

// 덮인 일기장 (표지): 누르면 같은 칸에서 한 쪽씩 펼쳐짐
function DiaryCover({ life, pages, onOpen }) {
  const lastYear = life.birthYear + (pages.length ? pages[pages.length - 1].to : 0);
  const total = pages.reduce((t, p) => t + p.total, 0);
  return (
    <button type="button" className="dk-cover" aria-expanded={false} onClick={onOpen}>
      <span className="dk-cover-band" aria-hidden="true" />
      <span className="dk-cover-label">
        <small>연대별 발자취</small>
        <b>{life.name}의 일기장</b>
        <span>{life.birthYear}–{lastYear}</span>
      </span>
      <span className="dk-cover-meta">{pages.length}쪽 · 적은 일 {total}개</span>
      <span className="dk-cover-cta">눌러서 펼치기 ▸</span>
    </button>
  );
}

function DiaryPage({ life, p, now, no }) {
  return (
    <article className={'dk-page' + (now ? ' now' : '')}>
      <header className="dk-page-hd">
        <b>{p.d === 0 ? '어린 시절' : `${p.from}대`}</b>
        <span>{life.birthYear + p.from}–{life.birthYear + p.to}년 · {p.from}~{p.to}세</span>
        {now && <em className="dk-page-stamp">지금</em>}
      </header>
      {p.items.length > 0 ? (
        <ul className="dk-page-ev">
          {p.items.map((e, idx) => {
            const kind = feedKind(e);
            const tone = NOW_TONE[kind] || 'plain';
            if (ARC_BIG.has(kind)) {
              // 큰 일 = 그림일기: 크레파스 테두리 그림 칸 + 아래 손글씨
              const [a, b] = diaryPic(e.text, tone, e.age);
              return (
                <li key={e.id ?? idx} className={'pic k-' + tone}>
                  <span className="dk-pic" aria-hidden="true"><i>{a}</i><i>{b}</i></span>
                  <span className="dk-pic-tx"><em>{e.age}세</em><span className="t"><span>{e.text}</span></span></span>
                </li>
              );
            }
            return (
              <li key={e.id ?? idx} className={'k-' + tone}>
                <em>{e.age}세</em><span className="t"><span>{e.text}</span></span>
              </li>
            );
          })}
        </ul>
      ) : <p className="dk-page-empty">조용히 지나간 시기였다.</p>}
      {p.more > 0 && <p className="dk-page-more">… 그 밖의 일 {p.more}개</p>}
      {p.snap && (
        <p className="dk-page-note" title={`${p.snap.age}세 무렵`}>
          <span>그 무렵 나는</span>
          체력 <b>{p.snap.hl}</b> · 기분 <b>{p.snap.h}</b>
          {p.snap.age >= 15 && p.snap.nw != null && <> · 자산 <b>{won(p.snap.nw, life.krwPerUsd)}</b></>}
        </p>
      )}
      <span className="dk-page-no" aria-hidden="true">{no}</span>
    </article>
  );
}

// 일기장 칸: 덮여 있으면 표지, 펼치면 한 쪽씩 (처음엔 지금 쓰는 쪽)
function DiaryBox({ life, pages }) {
  useDiaryFont();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(null); // null = 마지막(지금) 쪽
  const last = Math.max(0, pages.length - 1);
  const i = Math.min(at ?? last, last);
  const p = pages[i];
  // 칸은 늘 같은 높이(.dk-diarycell): 펼쳐도 옆의 같은 시대·나라 칸이 같이 길어지지 않게, 펼친 책은 칸 안에 꽉 차고 쪽 안에서 굴림
  if (!open || !p) return <div className="dk-diarycell"><DiaryCover life={life} pages={pages} onOpen={() => { setAt(null); setOpen(true); }} /></div>;
  const nowD = pages[last].d;
  return (
    <div className="dk-diarycell">
      <section className="dk-book" aria-label={`${life.name}의 일기장`}>
        <div className="dk-book-top">
          <span className="dk-book-t">{life.name}의 일기장</span>
          <button type="button" className="dk-book-close" onClick={() => setOpen(false)}>덮기</button>
        </div>
        <div key={i} className="dk-sheet">
          <DiaryPage life={life} p={p} now={p.d === nowD && life.status !== 'ENDED'} no={i + 1} />
        </div>
        <div className="dk-book-nav">
          <button type="button" disabled={i <= 0} onClick={() => setAt(i - 1)}>◀ 앞 장</button>
          <span>{i + 1} / {pages.length}쪽</span>
          <button type="button" disabled={i >= last} onClick={() => setAt(i + 1)}>뒤 장 ▶</button>
        </div>
      </section>
    </div>
  );
}

// 나라 · 시대 칸 (축약): 핵심 값 8개만 작은 칸으로 + 농업·공업·서비스업 종사는 한 줄 띠
//   (우리 DB에 있는 값만, 없는 값은 뺌 · 나머지 통계는 엔딩 크레딧·추모관 쪽에서)
const CTY_KEY = ['인구', '기대수명', '1인당 GDP', '합계출산율', '영아 사망률', '도시 거주', '대학 진학률', '실업률'];
function countryRows(c) {
  if (!c) return [];
  const rows = [
    ['인구', c.population != null ? koBig(c.population) + '명' : null],
    ['기대수명', c.lifeExpectancy != null ? c.lifeExpectancy.toFixed(1) + '세' : null],
    ['1인당 GDP', c.gdpPerCapita != null ? money(c.gdpPerCapita) : null],
    ['합계출산율', c.tfr != null ? `${fix1(c.tfr)}명` : null],
    ['영아 사망률', c.infantMortality != null ? `1,000명당 ${fix1(c.infantMortality)}` : null],
    ['도시 거주', c.urbanRate != null ? fix1(c.urbanRate) + '%' : null],
    ['대학 진학률', c.enrollUni != null ? fix1(c.enrollUni) + '%' : null],
    ['실업률', c.unemploymentRate != null ? fix1(c.unemploymentRate) + '%' : null],
  ];
  return rows.filter((r) => r[1] != null && CTY_KEY.includes(r[0]));
}
const JOB_SHARE = [['agriRate', '농업', 'var(--green)'], ['industryRate', '공업', 'var(--blue)'], ['serviceRate', '서비스', 'var(--yellow)']];
function CountryBoard({ c }) {
  const rows = countryRows(c);
  const jobs = c ? JOB_SHARE.filter(([k]) => c[k] != null) : [];
  const jobSum = jobs.reduce((t, [k]) => t + c[k], 0) || 1;
  if (!rows.length && !jobs.length) return <p className="pp-sub">이 시대 통계를 불러오는 중이에요.</p>;
  return (
    <>
      <dl className="dk-cty">
        {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      {jobs.length > 0 && (
        <div className="dk-cty-jobs">
          <span className="lb">일하는 분야</span>
          <span className="strip" aria-hidden="true">
            {jobs.map(([k, , col]) => <i key={k} style={{ width: (c[k] / jobSum) * 100 + '%', background: col }} />)}
          </span>
          <span className="lg">
            {jobs.map(([k, name, col]) => <span key={k}><i style={{ background: col }} />{name} {fix1(c[k])}%</span>)}
          </span>
        </div>
      )}
    </>
  );
}

// ───────── 살림 통장 (왼쪽 칸) ─────────
//   맨 위 통장 카드: 순자산(우리 물가 기준 원화) · 국제 비교 $ · 지금 형편 · 지난 1년 변화
//   연봉 칸(내 연봉 · 배우자 연봉, 월 · 국제 비교) → 소득 위치 막대(나라 · 아시아, 수저 다섯 색 위에 내 자리)
//   → 재산 구성(현금·투자 / 내 집 / 탈것) → 지난 1년 들고 난 돈(막대 길이 = 금액) → 내 물건 · 주로 다니는 곳
function RankBar({ label, p }) {
  if (p == null) return null;
  const at = Math.max(2, Math.min(98, p * 100));
  return (
    <div className="dk-wl-rank">
      <span className="dk-wl-rank-l"><span>{label}</span><b>{rankStr(p)}</b></span>
      <span className="dk-wl-rank-bar" aria-hidden="true"><i style={{ left: at + '%' }} /></span>
    </div>
  );
}

function FlowRows({ rows, k }) {
  const max = Math.max(1, ...rows.map((m) => Math.abs(m.amount)));
  return (
    <ul className="dk-wl-flow">
      {rows.map((m) => (
        <li key={m.label} className={m.amount < 0 ? 'neg' : 'pos'}>
          <span className="l" title={m.label}>{m.label}</span>
          <span className="bar" aria-hidden="true"><i style={{ width: Math.max(4, (Math.abs(m.amount) / max) * 100) + '%' }} /></span>
          <span className="v">{won(m.amount, k, m.sign !== false)}</span>
        </li>
      ))}
    </ul>
  );
}

function Wallet({ life, year, countryName }) {
  const k = life.krwPerUsd;
  const kid = life.currentAge < 18;
  const flow = (life.moneyFlow || []).slice(0, 8);
  const house = life.houseValue || 0;
  const car = life.carValue || 0;
  const cash = (life.assets || 0) - house;
  const rate = life.houseRate;
  const status = kid ? '부모님과 함께 지내요'
    : life.assets < 0 ? '갚아야 할 빚이 남아 있어요'
      : house ? '내 집 시세 포함' : '모아 둔 돈';
  const worth = [
    { label: cash < 0 ? '빚 (집 대출 등)' : '현금·예금·투자', amount: cash, sign: false },
    house > 0 ? { label: `내 집 시세${rate != null ? ` ${rate < 0 ? '▼' : '▲'}${Math.abs(rate * 100).toFixed(1)}%` : ''}`, amount: house, sign: false } : null,
    car > 0 ? { label: '탈것 (중고 시세)', amount: car, sign: false } : null,
  ].filter(Boolean);
  return (
    <div className="dk-wl">
      <div className={'dk-wl-card' + (life.assets < 0 ? ' debt' : '')}>
        <div className="dk-wl-card-top">
          <span className="dk-wl-brand"><DockIcon name="money" />살림 통장</span>
          <span className="dk-wl-ic" aria-hidden="true" />
        </div>
        <span className="dk-wl-lb">{life.assets < 0 ? '남은 빚' : '순자산'}</span>
        <b className="dk-wl-v">{won(life.assets, k)}</b>
        <div className="dk-wl-card-foot">
          <span title={PPP_TIP}>국제 비교 {ppp(life.assets, k)} · {status}</span>
          {!kid && life.moneyDelta != null && (
            <em key={life.currentAge} className={life.moneyDelta < 0 ? 'neg' : 'pos'}>1년 {won(life.moneyDelta, k, true)}</em>
          )}
        </div>
      </div>

      {(life.income > 0 || life.spouseIncome > 0) && (
        <div className="dk-wl-inc">
          {life.income > 0 && (
            <div>
              <small>{life.jobStatus === 'RETIRED' ? '한 해 연금' : '내 연봉'}</small>
              <b>{won(life.income, k)}</b>
              <small title={PPP_TIP}>월 {won(life.income / 12, k)} · {ppp(life.income, k)}</small>
            </div>
          )}
          {life.spouseIncome > 0 && (
            <div>
              <small>배우자 연봉</small>
              <b>{won(life.spouseIncome, k)}</b>
              <small title={PPP_TIP}>월 {won(life.spouseIncome / 12, k)} · {ppp(life.spouseIncome, k)}</small>
            </div>
          )}
        </div>
      )}

      {life.incomeRankCountry != null && (
        <div className="dk-wl-sec" title="내 연봉을 같은 나라·아시아 사람들과 견준 위치예요">
          <h4>소득 위치</h4>
          <RankBar label={countryName} p={life.incomeRankCountry} />
          <RankBar label="아시아" p={life.incomeRankAsia} />
        </div>
      )}

      {(house > 0 || car > 0) && (
        <div className="dk-wl-sec">
          <h4>재산 구성<b>{won(cash + house + car, k)}</b></h4>
          <FlowRows rows={worth} k={k} />
        </div>
      )}

      {!kid && flow.length > 0 && (
        <div className="dk-wl-sec">
          <h4>지난 1년 들고 난 돈{life.moneyDelta != null && <b className={life.moneyDelta < 0 ? 'neg' : 'pos'}>{won(life.moneyDelta, k, true)}</b>}</h4>
          <FlowRows rows={flow} k={k} />
        </div>
      )}

      <dl className="dk-wl-meta">
        <div><dt><HxIcon name="bag" />내 물건</dt><dd>{belongings(life, year)}</dd></div>
        <div><dt><HxIcon name="skip" />주로 다니는 곳</dt><dd>{commute(life, year)}</dd></div>
      </dl>
    </div>
  );
}

// 타고난 특성 (신원 기록 아랫단): 기질 + 특성마다 '이름 Lv · 지금 효과' 칩
function TraitChips({ data, age }) {
  const list = data?.traits || [];
  const any = list.some((t) => (t.effect || 0) !== 0);
  return (
    <div className="dk-pass-tr">
      <span className="dk-pass-tr-h">타고난 특성</span>
      <ul>
        <li className="tmp">
          <span aria-hidden="true">🌱</span>
          <b>{data?.temper ? `${data.temper} 아이` : age < 3 ? '기질은 두 살 무렵 정해져요' : '기질 정해지지 않음'}</b>
        </li>
        {list.map((t) => {
          const v = TRAIT_VIEW[t.traitId] || { label: t.traitId, icon: '•' };
          const line = traitLine(t);
          return (
            <li key={t.traitId} className={line.on ? 'on' : ''} title={line.text}>
              <span aria-hidden="true">{v.icon}</span>
              <b>{v.label}<small>Lv.{t.level}</small></b>
              <em>{line.text}</em>
            </li>
          );
        })}
      </ul>
      {list.length > 0 && !any && <p>회원은 마이페이지에서 특성을 키우면 다음 인생부터 적용돼요.</p>}
    </div>
  );
}

// 취미 이름 (EngineChoice.HOBBIES 와 같은 코드) · 병역 종류
const HOBBY_NAME = {
  sport: '운동', music: '노래·악기 연주', dance: '춤', screen: '텔레비전·영화 보기', sns: '스마트폰·SNS', games: '비디오 게임',
  reading: '독서', fishing: '낚시', cooking: '요리', garden: '텃밭 가꾸기', hiking: '등산·산책', travel: '여행',
  art: '그림 그리기', karaoke: '노래방', calli: '서예', gym: '헬스',
};
const SVC_KIND = { A: '육군', N: '해군', F: '공군', S: '보충역' };
// 취미 그림: [큰 그림, 작은 그림, 바탕색]
const HOBBY_PIC = {
  sport: ['⚽', '🏃', '#d6efd0'], music: ['🎸', '🎵', '#f5ddf0'], dance: ['💃', '✨', '#ffe0ea'], screen: ['📺', '🍿', '#dfe6f7'],
  sns: ['📱', '💬', '#dcefff'], games: ['🎮', '⭐', '#e6dcff'], reading: ['📚', '☕', '#f4ead6'], fishing: ['🎣', '🐟', '#d4ecf7'],
  cooking: ['🍳', '🥕', '#ffe8d2'], garden: ['🌱', '🥬', '#dff2d3'], hiking: ['⛰️', '🥾', '#dcefe2'], travel: ['✈️', '🧳', '#d9ecff'],
  art: ['🎨', '🖌️', '#fff0cf'], karaoke: ['🎤', '🎶', '#f7dcef'], calli: ['🖌️', '📜', '#efe7d6'], gym: ['🏋️', '💪', '#e2e6ee'],
  etc: ['🌟', '🙂', '#eef0f4'],
};

// ───────── 내 곁의 가족: 세대별 계보 (부모 → 나와 같은 세대 → 자녀) ─────────
//   한 사람 = 픽셀 얼굴(마을과 같은 Figure) + 호칭 + 이름·나이 + 하는 일 + 사이
//   떠나신 분은 얼굴을 흑백으로, 자녀가 4명 이상이면 한 칸에 모음 (11/23 동현님: 줄줄이 나와 징그러움)
const KIDS_FOLD = 4;
const callOf = (full) => {
  if (!full) return '';
  if (full.includes(' ')) return full.split(' ')[0];
  return full.length >= 3 ? full.slice(1) : full; // 붙여 쓰는 한·중 이름은 성을 뺌
};
// 형제자매 줄 (엔진: '큰누나 12세 · 둘째 누나 9세 · 남동생 3세 · 1명은 집을 떠남')
const SIB_TOK = /((?:큰 ?|[가-힣]+째 )?(형|오빠|누나|언니|남동생|여동생)) (\d+)세/g;
const SIB_SEX = { 형: 'M', 오빠: 'M', 남동생: 'M', 누나: 'F', 언니: 'F', 여동생: 'F' };
const parseSibs = (text) => [...(text || '').matchAll(SIB_TOK)].map(([, label, w, n]) => ({ label, gender: SIB_SEX[w], age: Number(n) }));
// 사이 → 점 색 (가까운 사이 초록 · 서먹한 사이 주황 · 나머지 회색)
const bondTone = (b) => (!b ? '' : /가까|각별|살가/.test(b) ? ' near' : /서먹|소원|멀어|틀어/.test(b) ? ' far' : '');

function Kin({ role, name, age, sub, bond, alive = true, gender, me, look, small, seed, pet }) {
  const lk = look || (seed != null ? familyLook({ seed, gender, age: age ?? 30 }) : lookOf({ gender, age: age ?? 30, soft: true }));
  return (
    <li className={'dk-kin' + (alive ? '' : ' gone') + (me ? ' me' : '') + (small ? ' sm' : '')}>
      <span className={'dk-kin-face' + (pet ? ' pet' : '')}>{pet ? <PetFace pet={pet} /> : <Figure look={lk} />}</span>
      <span className="dk-kin-role">{role}</span>
      <span className="dk-kin-nm">
        {name && <b>{name}</b>}
        {age != null && <span>{age}세</span>}
      </span>
      {sub && <span className="dk-kin-sub">{sub}</span>}
      {!alive && <em className="dk-kin-gone">별세</em>}
      {alive && bond && <span className={'dk-kin-bond' + bondTone(bond)}><i aria-hidden="true" />{bond}</span>}
    </li>
  );
}

function FamilyTree({ life, look }) {
  const fam = life.family || [];
  const byRole = (r) => fam.filter((m) => m.role === r);
  const parents = fam.filter((m) => m.role === '어머니' || m.role === '아버지');
  const spouse = byRole('배우자')[0];
  const sibRow = byRole('형제자매')[0];
  const sibs = parseSibs(sibRow?.info || sibRow?.job);
  const sibMore = (sibRow?.info || '').match(/외 (\d+)명/);
  const sibLeft = (sibRow?.info || '').match(/(모두 집을 떠남|\d+명은 집을 떠남)/);
  const kids = fam.filter((m) => m.role === '아들' || m.role === '딸');
  const grand = byRole('손주')[0];
  const friends = byRole('친구');
  // 반려동물 (엔진 OWNS 의 PET-종류-이름-들인나이-수명) · 취미 (HOB-코드) · 병역 (SVC-ON-전역나이-종류-개월 / SVC-DONE / SVC-EX)
  const toks = (life.owns || '').split(',').map((x) => x.trim());
  const petTok = toks.map((x) => x.split('-')).find((p) => p.length === 5 && p[0] === 'PET');
  const pet = petTok ? { kind: petTok[1], name: petTok[2], at: Number(petTok[3]) } : null;
  const hobCode = (toks.find((x) => x.startsWith('HOB-')) || '').slice(4);
  const hob = HOBBY_NAME[hobCode];
  const svc = toks.find((x) => x.startsWith('SVC-'));
  const svcP = svc ? svc.split('-') : null;
  const svcText = !svcP ? null : svcP[1] === 'ON'
    ? `복무 중 (${SVC_KIND[svcP[3]] || '현역'} · ${svcP[4]}개월)` : svcP[1] === 'DONE' ? '마침' : '면제';
  const kidsAlive = kids.filter((m) => m.alive);
  // 자녀 생김새 seed 번호: 마을(homeFamily)은 살아 있는 아이만 kid0, kid1 … 로 셈 → 같은 번호를 써야 같은 얼굴
  const kidNo = (m) => (m.alive ? kidsAlive.indexOf(m) : `gone${kids.indexOf(m)}`);
  const base = life.lifeId ?? life.name ?? ''; // 마을(homeFamily)과 같은 생김새 seed
  // 친구 이름 (엔진: '이름, 이름' 또는 '아직 연락이 닿는 옛 친구 2명 · 이름, 이름')
  const friendRow = friends[0];
  const friendNames = friendRow?.alive && friendRow.info ? friendRow.info.split(' · ').pop().split(',').map((x) => x.trim()).filter(Boolean) : [];
  const friendNote = friendRow ? (friendRow.alive ? (friendRow.info?.includes(' · ') ? friendRow.info.split(' · ')[0] : null) : friendRow.info) : null;
  const sons = kids.filter((m) => m.role === '아들').length;

  // 예전 응답(가족 목록 없음): 부모 · 배우자 · 자녀 여부만
  if (!fam.length) {
    return (
      <ul className="dk-kin-plain">
        <li><span>부모님</span><b>{life.parentAlive === 'N' ? '세상을 떠나심' : '살아 계심'}</b></li>
        <li><span>배우자</span><b>{life.marriedYn === 'Y' ? '있음' : '없음'}</b></li>
        <li><span>자녀</span><b>{life.childCount > 0 ? life.childCount + '명' : '없음'}</b></li>
      </ul>
    );
  }

  return (
    <div className="dk-tree">
      {parents.length > 0 && (
        <div className="dk-gen">
          <span className="dk-gen-l">부모</span>
          <ul className="dk-gen-row">
            {parents.map((m) => (
              <Kin key={m.role} role={m.role} name={m.name} age={m.age} sub={m.job} bond={m.bond} alive={m.alive}
                gender={m.role === '어머니' ? 'F' : 'M'} seed={`${base}|${m.role === '어머니' ? 'mom' : 'dad'}`} />
            ))}
          </ul>
        </div>
      )}

      <div className="dk-gen">
        <span className="dk-gen-l">나의 세대</span>
        <ul className="dk-gen-row">
          <Kin role="나" name={life.name} age={life.currentAge} sub={jobText(life)} look={look} me />
          {spouse && (
            <Kin role={life.gender === 'M' ? '아내' : '남편'} name={spouse.name} age={spouse.age} sub={spouse.job} bond={spouse.bond}
              alive={spouse.alive} gender={life.gender === 'M' ? 'F' : 'M'} seed={`${base}|spouse${spouse.name ? '|' + spouse.name : ''}`} />
          )}
          {sibs.map((s, i) => (
            <Kin key={'s' + i} role={s.label} age={s.age} gender={s.gender} small bond={i === 0 ? sibRow?.bond : null} seed={`${base}|sib${i}`} />
          ))}
        </ul>
        {(sibMore || sibLeft || (sibRow && !sibs.length)) && (
          <p className="dk-gen-note">
            {sibRow && !sibs.length ? '형제자매 없음' : [sibMore ? `형제자매 ${sibMore[1]}명 더` : null, sibLeft ? sibLeft[1] : null].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>

      {kids.length > 0 && (
        <div className="dk-gen">
          <span className="dk-gen-l">자녀</span>
          {kids.length < KIDS_FOLD ? (
            <ul className="dk-gen-row">
              {kids.map((m, i) => (
                <Kin key={m.role + i} role={m.role} name={m.name} age={m.age} sub={m.job || m.info} bond={m.bond} alive={m.alive}
                  gender={m.role === '아들' ? 'M' : 'F'} seed={`${base}|kid${kidNo(m)}`} />
              ))}
            </ul>
          ) : (
            <div className="dk-kids">
              <span className="dk-kids-faces" aria-hidden="true">
                {kids.slice(0, 6).map((m, i) => (
                  <span key={i} className={'dk-kin-face' + (m.alive ? '' : ' gone')}>
                    <Figure look={familyLook({ seed: `${base}|kid${kidNo(m)}`, gender: m.role === '아들' ? 'M' : 'F', age: m.age ?? 8 })} />
                  </span>
                ))}
              </span>
              <span className="dk-kids-t">
                <b>{kids.length}명 · 아들 {sons} · 딸 {kids.length - sons}</b>
                <small>{kidsAlive.map((m) => `${callOf(m.name)}${m.age != null ? ' ' + m.age + '세' : ''}`).join(' · ')}</small>
                {kids.length > kidsAlive.length && <small className="dk-kids-gone">먼저 떠난 아이 {kids.length - kidsAlive.length}명</small>}
              </span>
            </div>
          )}
          {grand && <p className="dk-gen-note">손주 · {[grand.info, grand.job].filter(Boolean).join(' · ')}</p>}
        </div>
      )}

      {(friendNames.length > 0 || friendNote || pet) && (
        <div className="dk-gen">
          <span className="dk-gen-l">친구 · 반려</span>
          <ul className="dk-gen-row">
            {friendNames.slice(0, 6).map((nm, i) => (
              <Kin key={'f' + nm} role="친구" name={nm} small gender={life.gender} age={life.currentAge}
                seed={`${base}|friend|${nm}`} bond={i === 0 ? friendRow?.bond : null} />
            ))}
            {pet && (
              <Kin role={PET_WORD[pet.kind] || '반려동물'} name={pet.name} small pet={pet}
                sub={`${Math.max(0, life.currentAge - pet.at)}년째 함께`} />
            )}
          </ul>
          {(friendNote || friendNames.length > 6) && (
            <p className="dk-gen-note">{[friendNote, friendNames.length > 6 ? `친구 ${friendNames.length - 6}명 더` : null].filter(Boolean).join(' · ')}</p>
          )}
        </div>
      )}

      {(hob || svcText) && (
        <div className="dk-life-extra">
          {/* 취미: 바뀔 때마다 그 취미 그림으로 (key 로 다시 그려서 살짝 튀어나옴) */}
          {hob && (
            <div key={hobCode} className="dk-hobby" style={{ '--hb': (HOBBY_PIC[hobCode] || HOBBY_PIC.etc)[2] }}>
              <span className="dk-hobby-pic" aria-hidden="true">
                <i>{(HOBBY_PIC[hobCode] || HOBBY_PIC.etc)[0]}</i><i>{(HOBBY_PIC[hobCode] || HOBBY_PIC.etc)[1]}</i>
              </span>
              <span className="dk-hobby-tx"><small>취미</small><b>{hob}</b></span>
            </div>
          )}
          {svcText && (
            <ul className="dk-life-tags">
              <li><span>병역</span><b>{svcText}</b></li>
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// 반려동물 얼굴 칸: 강아지·고양이는 마을과 같은 픽셀 그림, 햄스터·토끼·앵무새·물고기는 그림 문자
const PET_EMOJI = { h: '🐹', r: '🐰', b: '🦜', f: '🐟' };
function PetFace({ pet }) {
  if (pet.kind === 'd' || pet.kind === 'c') return <Pet kind={pet.kind} name={pet.name} />;
  return <span className="dk-pet-emoji" aria-hidden="true">{PET_EMOJI[pet.kind] || '🐾'}</span>;
}

// 신원 기록 뒤 무늬 (여권처럼 겹친 물결선)
function Guilloche() {
  const paths = [];
  for (let i = 0; i < 14; i++) {
    const y = 14 + i * 14;
    const a = 8 + (i % 4) * 4;
    paths.push(<path key={i} d={`M0 ${y} C 60 ${y - a}, 120 ${y + a}, 180 ${y} S 300 ${y - a}, 360 ${y}`} />);
  }
  return <svg className="dk-guilloche" viewBox="0 0 360 210" preserveAspectRatio="none" aria-hidden="true">{paths}</svg>;
}

// 신원 기록 사진 (테이프로 붙인 폴라로이드): 마을 속 내 캐릭터를 그대로 (탈것은 뺌), 아래 여백에 나이
function Portrait({ look, cap }) {
  return (
    <div className="dk-polaroid" aria-hidden="true">
      <span className="dk-tape" />
      <div className="dk-photo"><Figure look={look} /></div>
      <span className="dk-polaroid-cap">{cap}</span>
    </div>
  );
}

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

// ───────── 컨디션 한 칸 (왼쪽 '컨디션' 칸): 작은 원 눈금 + 숫자 + 이름, 해가 바뀌면 변화량이 떠오름 ─────────
const HS_R = 17;
const HS_C = 2 * Math.PI * HS_R;
function HudStat({ k, label, color, desc, v, before, age }) {
  const diff = before == null ? null : v - before;
  return (
    <span className={'dk-st' + (v <= 20 ? ' low' : '')} style={{ '--c': color }}
      role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}
      title={`${label} ${v} · ${desc}${diff ? ` (작년보다 ${diff > 0 ? '+' : ''}${diff})` : ''}`}>
      <span className="dk-st-ring">
        <svg viewBox="0 0 44 44" aria-hidden="true">
          <circle cx="22" cy="22" r={HS_R} className="dk-st-track" />
          <circle cx="22" cy="22" r={HS_R} className="dk-st-val" transform="rotate(-90 22 22)"
            strokeDasharray={`${((v / 100) * HS_C).toFixed(1)} ${HS_C.toFixed(1)}`} />
        </svg>
        <b>{v}</b>
        {diff ? <em key={age} className={'dk-st-pop ' + (diff > 0 ? 'up' : 'dn')} aria-hidden="true">{diff > 0 ? '+' : ''}{diff}</em> : null}
      </span>
      <span className="dk-st-l"><StatIcon name={k} color={color} />{label}</span>
    </span>
  );
}

// ───────── 진행 툴바 · 상점 버튼 아이콘 (단색 선 SVG) ─────────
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
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
};
function HxIcon({ name }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {HX_ICON[name]}
    </svg>
  );
}

// ───────── 아래 정보 칸 머리 아이콘 (단색 선 SVG) ─────────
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
