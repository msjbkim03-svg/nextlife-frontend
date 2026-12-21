import { useEffect, useId, useRef, useState } from "react";
import Figure from "../../engine/village/Figure";
import { lookOf } from "../../engine/village/costumeData";
import MemorialScene from "./MemorialScene";
import s from "./MemorialRoom.module.css";

// 전시장 한쪽 꽃 전하는 자리 (전시 표지)
//   왼쪽에 주인공(이 인생을 산 캐릭터, 탈것 포함)이 서 있음, 뒤 흰 벽에는 전시실 작품 3점이 금빛 액자에 걸려 있음
//   누가 꽃을 남기면 → 오른쪽에서 그 사람이 꽃다발을 들고 총총 걸어옴
//                      (꽃 준 사람이 지금 하고 있는 인생이 있으면 그 캐릭터 + 탈것, 없으면 기본 캐릭터)
//                    → 건네줌 → 서로 한마디씩 ("편히 쉬세요 ♥" / "고마워요 ♥") → 왔던 길로 돌아감
//                    → 주인공이 든 꽃다발은 몇 초 뒤 스르르 사라짐
//   꽃 수가 줄어들면(관리자 삭제 등) → 애니메이션 없이 숫자만 맞춤
// 컴퓨터 생각 순서
//   1. count(서버 숫자)와 done(이미 보여 준 수)을 비교
//   2. count가 더 크면 give(주기) 한 번 → 다시 1로 (같아질 때까지 하나씩) / 더 작으면 바로 맞춤
//   3. give 는 "위치·자세·말풍선 바꾸기 → 기다리기(wait)"를 차례로 이어 붙인 것
//      (걷기는 CSS transition, 자세는 CSS 애니메이션)
//   4. 방문객 모습: givers[꽃 수] = 그 꽃을 준 사람 모습 (서버 응답 · 웹소켓 알림에 같이 옴)
// 예: <MemorialGarden count={3} seed={12} gender="F" age={97} costume={wear} givers={{ 3: { gender: "M", age: 30 } }} art={[장면, 장면, 장면]} />

const HERO_X = 20;      // 주인공 자리 (왼쪽에서 %)
const MEET_X = 34;      // 방문객이 멈춰 서는 자리
const OUT_X = 110;      // 화면 밖 오른쪽 (방문객이 오고 가는 곳)
const BIG_JUMP = 5;     // 한 번에 이만큼 넘게 바뀌면 애니메이션 없이 바로 맞춤
const HOLD_MS = 2600;   // 방문객이 떠난 뒤 꽃다발을 들고 있는 시간

// 방문객 인사말 (돌아가며)
const GREETINGS = ["편히 쉬세요 ♥", "멋진 삶이었어요", "기억할게요 ♥", "수고 많았어요"];

const FLOWER_PALETTE = [
  // petal: 꽃잎 밝은 쪽 / deep: 꽃잎 안쪽·그늘 / inner: 꽃술
  { petal: "#fffaf2", deep: "#e9dcc8", inner: "#f4b63c", type: "daisy" },
  { petal: "#f7a8c0", deep: "#d4547d", inner: "#ffd75e", type: "cosmos" },
  { petal: "#ff8a6b", deep: "#c8372b", inner: "#ffe08a", type: "tulip" },
  { petal: "#ffd25e", deep: "#e48a17", inner: "#6b3b12", type: "sunflower" },
  { petal: "#f4a3a8", deep: "#b83a52", inner: "#8f1f3c", type: "rose" },
  { petal: "#d9c4f5", deep: "#8c63c9", inner: "#ffe9a3", type: "cosmos" },
  { petal: "#fff0c2", deep: "#f0b44c", inner: "#d9822b", type: "tulip" },
  { petal: "#ffffff", deep: "#dfe6ee", inner: "#f6c445", type: "daisy" },
];

// 방문객 모습: 꽃 준 사람이 진행 중인 인생이 있으면 그 캐릭터 (나이 · 성별 · 입은 코스튬 · 탈것), 없으면 기본 캐릭터
const DEFAULT_VISITOR = lookOf({ gender: "M", age: 28, costume: null });
function visitorLook(giver) {
  if (!giver || typeof giver !== "object") return DEFAULT_VISITOR;
  return lookOf({
    gender: giver.gender,
    age: Number.isFinite(Number(giver.age)) ? Number(giver.age) : 28,
    costume: { hair: giver.hair ?? null, top: giver.top ?? null, hat: giver.hat ?? null, ride: giver.ride ?? null },
  });
}

// 몸 크기 · 손 위치 (px, 캐릭터 그림 32×47px 기준 · 오른쪽을 볼 때)
//   front: 몸 가운데에서 앞쪽 끝까지 (탈것이면 앞바퀴 · 말머리까지 길어짐) → 두 사람이 겹치지 않게 멈추는 거리
//   handX / handH: 꽃다발을 잡는 손 (가운데에서 앞으로 몇 px · 바닥에서 몇 px)
//   탈것을 타면 팔을 앞 핸들 쪽으로 뻗어서 손이 더 높고 앞에 있음
const bodyOf = (look) => (look?.ride
  ? { front: 30, handX: 9, handH: 21 }
  : { front: 11, handX: 10, handH: 12 });
const GAP = 12;          // 두 사람 사이 여유 (px)
const FLY_MS = 520;      // 꽃다발이 손에서 손으로 넘어가는 시간

const palOf = (i, seed) => FLOWER_PALETTE[(seed + i) % FLOWER_PALETTE.length];
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const walkMs = (from, to) => Math.min(2600, Math.max(420, Math.abs(to - from) * 26));

// 꽃다발 SVG — 포장지(콘) 안에 꽃 세 송이 + 리본
function BouquetSvg({ pal, height = 34 }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 30 40" width={Math.round(height * 0.75)} height={height} aria-hidden="true">
      <defs>
        <linearGradient id={`w${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#f3e7d3" />
          <stop offset="50%" stopColor="#fffaf0" />
          <stop offset="100%" stopColor="#e6d6bd" />
        </linearGradient>
      </defs>
      {/* 잎 */}
      <path d="M8 16 C3 12 3 7 6 5 C8 9 9 12 10 15Z" fill="var(--garden-leaf)" />
      <path d="M22 16 C27 12 27 7 24 5 C22 9 21 12 20 15Z" fill="var(--garden-leaf-2)" />
      {/* 꽃 세 송이 */}
      <circle cx="9.5" cy="11" r="4.6" fill={pal.petal} stroke={pal.deep} strokeWidth="0.6" />
      <circle cx="9.5" cy="11" r="1.7" fill={pal.inner} />
      <circle cx="20.5" cy="11" r="4.6" fill={pal.petal} stroke={pal.deep} strokeWidth="0.6" />
      <circle cx="20.5" cy="11" r="1.7" fill={pal.inner} />
      <circle cx="15" cy="7" r="5.2" fill={pal.deep} />
      <circle cx="15" cy="7" r="3.6" fill={pal.petal} />
      <circle cx="15" cy="7" r="1.6" fill={pal.inner} />
      {/* 포장지 콘 + 리본 */}
      <path d="M4 14 L26 14 L17 38 L13 38 Z" fill={`url(#w${id})`} stroke="#d8c6a8" strokeWidth="0.6" />
      <path d="M9 14 L15 37" stroke="#e8dac2" strokeWidth="0.6" />
      <path d="M11 24 L19 24 L18.4 27 L11.6 27 Z" fill="var(--primary, #c24d27)" />
      <path d="M15 25.5 L11 30 M15 25.5 L19 30" stroke="var(--primary, #c24d27)" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

// 배경: 밝은 흰색 전시장 (모던 + 살짝 클래식)
//   흰 벽 · 얇은 금빛 몰딩 · 천장 레일 조명(그림마다 빛줄기) · 작은 샹들리에 1개
//   · 금빛 액자 3점(안에는 이 인생 전시실 작품 그림) · 흰 판벽 · 밝은 원목 바닥 + 회색 러그 · 관람 줄
//   art: 액자에 걸 장면 3개 (전시실 작품의 v) — 없으면 은은한 빈 캔버스
//   액자 그림은 SVG 안 foreignObject 로 넣어서, 화면 폭이 달라도 액자와 같이 늘어나고 줄어듦
const FRAMES = [
  { x: 40, y: 34, w: 60, h: 34 },   // 왼쪽 작은 그림
  { x: 203, y: 24, w: 90, h: 50 },  // 가운데 큰 그림
  { x: 396, y: 32, w: 68, h: 38 },  // 오른쪽 그림
];
const SPARKS = [[318, 26], [356, 44], [150, 18], [520, 22]];

function GardenScene({ art = [] }) {
  const id = useId().replace(/:/g, "");
  return (
    <div className={s.gScene} aria-hidden="true">
      <svg className={s.sceneSvg} viewBox="0 0 600 138" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id={`wall${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#f1efea" />
          </linearGradient>
          <linearGradient id={`gold${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f6e2a6" />
            <stop offset="50%" stopColor="#d2a548" />
            <stop offset="100%" stopColor="#a47a2c" />
          </linearGradient>
          <linearGradient id={`frame${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f3dc9a" />
            <stop offset="55%" stopColor="#cfa14a" />
            <stop offset="100%" stopColor="#a87c2e" />
          </linearGradient>
          <linearGradient id={`beam${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff3cf" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#fff3cf" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`floor${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e2c9a4" />
            <stop offset="100%" stopColor="#d2b48a" />
          </linearGradient>
          <radialGradient id={`glow${id}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff1c2" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#fff1c2" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* 흰 벽 + 아주 옅은 세로 패널 */}
        <rect width="600" height="138" fill={`url(#wall${id})`} />
        <g stroke="#e9e5dd" strokeWidth="1">
          {[150, 340, 512].map((x) => <path key={x} d={`M${x} 14 V86`} />)}
        </g>

        {/* 천장: 얇은 금빛 몰딩 + 레일 조명 */}
        <rect width="600" height="5" fill="#f7f5f0" />
        <rect y="5" width="600" height="1.6" fill={`url(#gold${id})`} />
        <rect y="10" width="600" height="2.4" rx="1" fill="#3b3f47" />
        {FRAMES.map((f, k) => (
          <g key={k}>
            <path d={`M${f.x + f.w / 2 - 5} 16 L${f.x + f.w / 2 + 5} 16 L${f.x + f.w + 14} ${f.y + f.h + 20} L${f.x - 14} ${f.y + f.h + 20} Z`} fill={`url(#beam${id})`} className={s.beams} />
            <rect x={f.x + f.w / 2 - 3} y="11" width="6" height="6" rx="1.5" fill="#2f333b" />
            <rect x={f.x + f.w / 2 - 2} y="16" width="4" height="1.5" fill="#fff4cf" />
          </g>
        ))}

        {/* 금빛 액자 3점 — 안에는 전시실 작품 */}
        {FRAMES.map((f, k) => (
          <g key={`f${k}`}>
            <rect x={f.x - 6} y={f.y - 6} width={f.w + 12} height={f.h + 12} rx="1.5" fill={`url(#frame${id})`} />
            <rect x={f.x - 3.5} y={f.y - 3.5} width={f.w + 7} height={f.h + 7} fill="none" stroke="#fff1c4" strokeWidth="0.8" opacity="0.8" />
            <rect x={f.x - 2} y={f.y - 2} width={f.w + 4} height={f.h + 4} fill="#fbf8f1" />
            <foreignObject x={f.x} y={f.y} width={f.w} height={f.h}>
              <div className={s.artBox}>
                {art[k] ? <MemorialScene v={art[k]} className={s.artFill} /> : <div className={s.artBlank} />}
              </div>
            </foreignObject>
            {/* 작품 명판 */}
            <rect x={f.x + f.w / 2 - 9} y={f.y + f.h + 10} width="18" height="5" rx="1" fill="#ffffff" stroke="#d9d3c6" strokeWidth="0.6" />
          </g>
        ))}

        {/* 작은 샹들리에 1개 (가운데 액자와 오른쪽 액자 사이) */}
        <g className={s.chandelier} transform="translate(345 12)">
          <line x1="0" y1="0" x2="0" y2="9" stroke="#c49a45" strokeWidth="0.9" />
          <circle cx="0" cy="17" r="16" fill={`url(#glow${id})`} className={s.chandelierGlow} />
          <path d="M-11 13 Q0 21 11 13" stroke={`url(#gold${id})`} strokeWidth="1.8" fill="none" />
          <ellipse cx="0" cy="10.5" rx="3" ry="2.2" fill={`url(#gold${id})`} />
          {[-11, -5.5, 0, 5.5, 11].map((x) => (
            <g key={x}>
              <rect x={x - 0.8} y={x === 0 ? 15 : 10 + Math.abs(x) / 3} width="1.6" height="3.2" fill="#fffdf2" />
              <circle cx={x} cy={x === 0 ? 14.2 : 9.2 + Math.abs(x) / 3} r="1.3" fill="#ffd66b" className={s.flame} />
            </g>
          ))}
          {[-8, 0, 8].map((x) => (
            <path key={`c${x}`} d={`M${x} ${19 + (x === 0 ? 2 : 0)} l1.1 2.4 l-1.1 2.4 l-1.1 -2.4 Z`} fill="#e3f4ff" />
          ))}
        </g>

        {/* 벽 아래: 흰 판벽 + 얇은 금빛 난간 */}
        <rect y="86" width="600" height="26" fill="#f6f4ef" />
        <rect y="86" width="600" height="1.6" fill={`url(#gold${id})`} />
        <g fill="none" stroke="#e3ded4" strokeWidth="1">
          {Array.from({ length: 12 }, (_, k) => <rect key={k} x={8 + k * 50} y="92" width="40" height="15" rx="1" />)}
        </g>
        <rect y="109" width="600" height="3" fill="#e6e1d6" />

        {/* 밝은 원목 바닥 + 회색 러그 (방문객이 걸어오는 길) */}
        <rect y="112" width="600" height="26" fill={`url(#floor${id})`} />
        <g stroke="#c8a77a" strokeWidth="0.7" opacity="0.8">
          <path d="M0 121 H600 M0 130 H600" />
          {Array.from({ length: 16 }, (_, k) => <path key={k} d={`M${(k * 41) % 600} 112 V121 M${(k * 41 + 20) % 600} 121 V130 M${(k * 41 + 8) % 600} 130 V138`} />)}
        </g>
        <rect y="112" width="600" height="2.5" fill="#000" opacity="0.08" />
        <rect x="70" y="119" width="530" height="14" rx="1" fill="#d9dce1" />
        <rect x="70" y="119" width="530" height="1" fill="#c4c8cf" />
        <rect x="70" y="132" width="530" height="1" fill="#c4c8cf" />

        {/* 오른쪽 그림 앞 관람 줄 (금빛 기둥 + 남색 줄) */}
        <g>
          <path d="M404 103 Q430 111 456 103" stroke="#2f3e66" strokeWidth="2" fill="none" />
          {[402, 456].map((x) => (
            <g key={x}>
              <rect x={x} y="101" width="3.6" height="15" rx="1" fill={`url(#gold${id})`} />
              <circle cx={x + 1.8} cy="101" r="2.4" fill="#e9c86f" />
              <ellipse cx={x + 1.8} cy="116" rx="3.6" ry="1.2" fill="#b38a3c" />
            </g>
          ))}
        </g>

        {/* 은은한 반짝이 몇 개 */}
        {SPARKS.map(([x, y], k) => (
          <path key={k} className={s.sparkle} style={{ animationDelay: `${(k * 0.6) % 2.4}s` }}
            d={`M${x} ${y - 2.5} L${x + 0.7} ${y - 0.7} L${x + 2.5} ${y} L${x + 0.7} ${y + 0.7} L${x} ${y + 2.5} L${x - 0.7} ${y + 0.7} L${x - 2.5} ${y} L${x - 0.7} ${y - 0.7} Z`}
            fill="#e2b85a" />
        ))}
      </svg>
    </div>
  );
}

// 걷는 사람 한 명 (주인공 · 방문객 공통)
//   who: { x(%), face(1 오른쪽 / -1 왼쪽), pose(자세), walkMs, carry(든 꽃다발), say(말풍선) }
function Walker({ who, look, seed, extraClass = "" }) {
  const fig = who.look || look;
  const carry = who.carry;
  return (
    <div
      className={`${s.gActor} ${s[`g_${who.pose}`] || ""} ${extraClass}`}
      style={{ left: `${who.x}%`, transitionDuration: `${who.walkMs}ms`, "--face": who.face }}
      aria-hidden="true"
    >
      <span className={s.gShadow} />
      <div className={s.gBody}>
        <div className={s.gFlip}>
          <span className={s.gFig}><Figure look={fig} /></span>
          {carry && (
            <span key={carry.i} className={`${s.gCarry} ${fig?.ride ? s.gCarryRide : ""} ${carry.fading ? s.gCarryFade : s.gCarry_bouquet}`}>
              <BouquetSvg pal={palOf(carry.i, seed)} />
            </span>
          )}
        </div>
        {who.say && <span key={who.say} className={s.gSay}>{who.say}</span>}
      </div>
    </div>
  );
}

const HERO_IDLE = { x: HERO_X, face: 1, pose: "idle", walkMs: 0, carry: null, say: "" };

function MemorialGarden({ count, seed, gender, age, costume, givers, art, ready = true }) {
  const [hero, setHero] = useState(HERO_IDLE);  // 주인공 (자리는 그대로, 자세 · 말풍선 · 꽃다발만 바뀜)
  const [visitor, setVisitor] = useState(null); // 방문객 (없으면 null)
  const [handoff, setHandoff] = useState(null); // 손에서 손으로 날아가는 꽃다발 { i, x, y, dx, dy }

  const doneRef = useRef(count);  // 이미 보여 준 꽃 수
  const busyRef = useRef(false);  // 동작 중이면 새 동작을 겹쳐 시작하지 않음
  const targetRef = useRef(count);
  const aliveRef = useRef(true);  // 화면을 떠나면 남은 동작 멈춤
  const stageRef = useRef(null);  // 꽃밭 칸 (폭을 재서 % ↔ px 바꿈)
  const heroLookRef = useRef(null); // 주인공 모습 (탈것 크기 · 손 위치 계산용)
  const giversRef = useRef(givers || {}); // 꽃 수 → 꽃 준 사람 모습 (비동기 순서 안에서 읽는 용)

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  // 주인공도 그 인생에 입은 코스튬 + 탈것 그대로
  const heroLook = lookOf({ gender, age, costume });

  useEffect(() => {
    giversRef.current = givers || {};
  }, [givers]);
  useEffect(() => {
    heroLookRef.current = heroLook;
  });

  useEffect(() => {
    targetRef.current = count;

    const heroAct = (patch) => aliveRef.current && setHero((a) => ({ ...a, ...patch }));
    const visAct = (patch) => aliveRef.current && setVisitor((v) => (v ? { ...v, ...patch } : v));

    // 방문객: 오른쪽 화면 밖에서 등장 → 총총 걸어서 주인공 앞까지
    let visX = OUT_X;
    const visWalk = async (toX) => {
      const ms = walkMs(visX, toX);
      const face = toX > visX ? 1 : -1;
      visX = toX;
      visAct({ x: toX, face, pose: "trot", walkMs: ms });
      await wait(ms);
    };
    // 방문객이 멈출 자리: 주인공 앞 끝 + 방문객 앞 끝 + 여유 만큼 떨어진 곳 (탈것이 크면 더 멀리서 멈춤)
    const meetXOf = (look) => {
      const w = stageRef.current?.clientWidth || 500;
      const px = bodyOf(heroLookRef.current).front + bodyOf(look).front + GAP;
      return HERO_X + (px / w) * 100;
    };
    let meetX = MEET_X;
    const visEnter = async (i, carry) => {
      visX = OUT_X;
      const look = visitorLook(giversRef.current[i + 1]); // i 번째 꽃 = 꽃 수가 i+1 이 될 때 온 사람
      meetX = meetXOf(look);
      if (aliveRef.current) setVisitor({ i, x: OUT_X, face: -1, pose: "idle", walkMs: 0, carry, say: "", look });
      await wait(60);
      await visWalk(meetX);
      visAct({ pose: "idle", face: -1 });
    };

    // 건네주기: 방문객 손 → 주인공 손으로 꽃다발이 포물선을 그리며 날아감
    //   (도착 자리 = 주인공 손, 출발 자리까지의 차이 dx · dy 를 CSS 애니메이션이 0 으로 줄임)
    const handOver = async (i, look) => {
      const w = stageRef.current?.clientWidth || 500;
      const hb = bodyOf(heroLookRef.current);
      const vb = bodyOf(look);
      const heroHandPx = (HERO_X / 100) * w + hb.handX;   // 주인공은 오른쪽(방문객 쪽)을 봄
      const visHandPx = (meetX / 100) * w - vb.handX;     // 방문객은 왼쪽(주인공 쪽)을 봄
      if (aliveRef.current) setHandoff({ i, x: heroHandPx, y: hb.handH, dx: visHandPx - heroHandPx, dy: vb.handH - hb.handH });
      await wait(FLY_MS);
      if (aliveRef.current) setHandoff(null);
    };
    const visLeave = async () => {
      await visWalk(OUT_X);
      if (aliveRef.current) setVisitor(null);
    };

    // 꽃 주기: 들고 걸어옴 → 내밀며 인사 → 꽃다발이 손에서 손으로 → 받고 "고마워요" 총총 → 인사하고 돌아감
    const give = async (i) => {
      await visEnter(i, { i });
      const look = visitorLook(giversRef.current[i + 1]);
      heroAct({ face: 1 });
      visAct({ pose: "give", say: GREETINGS[(seed + i) % GREETINGS.length] });
      await wait(650);
      visAct({ carry: null });
      await handOver(i, look);
      heroAct({ carry: { i }, pose: "receive" });
      await wait(700);
      heroAct({ pose: "hop", say: "고마워요 ♥" });
      visAct({ pose: "bow", say: "" });
      await wait(1100);
      heroAct({ say: "" });
      doneRef.current = i + 1;
      const leaving = visLeave();
      await wait(250);
      heroAct({ pose: "idle" });
      // 몇 초 들고 있다가 꽃다발이 스르르 사라짐 (방문객이 떠나는 동안 다음 손님이 기다리지 않게 따로 진행)
      setTimeout(() => {
        if (!aliveRef.current) return;
        setHero((a) => (a.carry?.i === i ? { ...a, carry: { i, fading: true } } : a));
        setTimeout(() => {
          if (aliveRef.current) setHero((a) => (a.carry?.i === i ? { ...a, carry: null } : a));
        }, 700);
      }, HOLD_MS);
      await leaving;
    };

    // 숫자가 같아질 때까지 하나씩
    const pump = async () => {
      if (busyRef.current) return;
      busyRef.current = true;
      try {
        while (aliveRef.current && doneRef.current !== targetRef.current) {
          const diff = targetRef.current - doneRef.current;
          const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
          // 숫자 줄어듦 · 한꺼번에 많이 바뀜 · 움직임 줄이기 설정 → 애니메이션 없이 바로 맞춤
          if (diff < 0 || calm || diff > BIG_JUMP) {
            doneRef.current = targetRef.current;
            break;
          }
          await give(doneRef.current);
        }
      } finally {
        busyRef.current = false;
      }
    };

    const t = setTimeout(pump, 0);
    return () => clearTimeout(t);
  }, [count, seed]);


  return (
    <div ref={stageRef} className={s.gStage}>
      {/* 배경: 전시장 (벽에 전시실 작품 3점) */}
      <GardenScene art={art} />

      {/* 주인공 (왼쪽에 가만히) */}
      {/* ready: 주인공 모습을 아직 모르면 그리지 않음 (기본 캐릭터 깜빡임 막기, 12/21) */}
      {ready && <Walker who={hero} look={heroLook} seed={seed} extraClass={s.gHero} />}

      {/* 방문객 (꽃을 준 사람) */}
      {visitor && <Walker who={visitor} look={DEFAULT_VISITOR} seed={seed} />}

      {/* 손에서 손으로 날아가는 꽃다발 */}
      {handoff && (
        <span
          key={`fly-${handoff.i}`}
          className={s.gFly}
          style={{ left: `${handoff.x}px`, bottom: `${9 + handoff.y - 8}px`, "--dx": `${handoff.dx}px`, "--dy": `${-handoff.dy}px`, animationDuration: `${FLY_MS}ms` }}
          aria-hidden="true"
        >
          <span className={s.gFlyArc} style={{ animationDuration: `${FLY_MS}ms` }}>
            <BouquetSvg pal={palOf(handoff.i, seed)} />
          </span>
        </span>
      )}
    </div>
  );
}

export default MemorialGarden;
