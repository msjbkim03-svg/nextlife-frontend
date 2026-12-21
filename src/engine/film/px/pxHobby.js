// 취미 장면 16가지 - 엔딩 크레딧 장면(pxScenes · pxScenes2)과 같은 픽셀 그림 방식 (256 × 144 칸)
//   삶 화면 가족 칸 아래 '취미' 그림에 씀: <FilmScene v={{ scene: 'hobby', arg: 취미 코드, … }} t={…} />
//   취미 코드는 엔진 HOB- 코드 (sport · music · dance · screen · sns · games · reading · fishing · cooking · garden · hiking · travel · art · karaoke · calli · gym)
//   장면마다: ① 그 장소다운 배경 여러 겹 ② 나(착장 그대로)가 그 취미를 하는 몸짓 ③ 작은 움직임(음표 · 김 · 물결 · 빛 · 땀)
//   시간 t(ms)로만 움직여서 같은 t면 늘 같은 그림 (6초 주기로 되풀이해도 자연스럽게)
import { W, H, mix, dk, lt, rng, seg, ease, lerp, wave } from './pxCore';
import { actor, grip, handsMid, room, frame, clock, plant, rug, shelf, lamp, hills, treeAt, bench, bwin, roof } from './pxArt';
import { skyBands, sun, cloud, birds, bloom, castOf, extra, paletteOf, skyCols, bubble, icon, sparkle } from './pxScenes';
import { table, chair, steam, confetti } from './pxScenes2';

const OUT = '#2e2a33';
const cl3 = (c) => [lt(c.far, 0.55), '#fff8f0', mix(c.far, '#ffffff', 0.25)];
const loop = (t, per = 6000) => ((t % per) + per) % per;
const NOTE = ['..##', '..#.', '..#.', '###.', '##..'];

// 바깥 배경: 하늘 · 해 · 구름 · 새 · 먼 산 (G = 땅 높이)
function outside(px, t, c, o = {}) {
  const G = o.G ?? 112;
  skyBands(px, skyCols(c), G - 8);
  sun(px, o.sx ?? 208, o.sy ?? 38, 11, '#fff2d6', '#ffe8c0');
  const cc = cl3(c);
  cloud(px, ((t * 0.004) % 330) - 44, 12, 44, cc[0], cc[1], cc[2]);
  cloud(px, ((t * 0.003 + 160) % 330) - 44, 28, 30, cc[0], cc[1], cc[2]);
  if (o.birds !== false) birds(px, t, 3, dk(c.far, 0.35), 22);
  // 산 아래 ~ 땅 사이 빈 줄이 없게 가까운 들판 색으로 먼저 채움 (12/16: 운동 장면 땅 위에 띠가 보였음)
  const hy = o.hy ?? G - 18;
  px.rect(0, Math.min(G - 8, hy + 4), W, G - Math.min(G - 8, hy + 4) + 1, c.near);
  if (o.hills !== false) hills(px, c, false, hy);
  return G;
}
// 실내 배경: 방(벽지 · 창 · 마루) + 구석 그늘
function inside(px, t, c, o = {}) {
  const G = o.G ?? 112;
  room(px, { wall: o.wall || '#f4e8d8', floor: o.floor || '#c8a27c', paper: o.paper || 'dot', win: o.win || [[24, 18]], night: !!o.night, sky: o.sky || skyCols(c).slice(1, 3), curtain: o.curtain || '#e8a8a0', t, G });
  return G;
}
// 떠오르는 음표 (색 · 흔들림)
function notes(px, x, y, t, n = 3, cols = ['#4a7ac0', '#d8587a', '#e8a030']) {
  for (let i = 0; i < n; i++) {
    const q = ((t * 0.00045 + i / n) % 1);
    const xx = Math.round(x + q * 26 + wave(t + i * 400, 900, 3));
    const yy = Math.round(y - q * 34);
    px.alpha(Math.sin(q * Math.PI), () => icon(px, NOTE, xx, yy, cols[i % cols.length]));
  }
}
// 작은 반짝이 여러 개
function twinkles(px, t, pts, col = '#fff4b0') { pts.forEach(([x, y], i) => sparkle(px, x, y, t + i * 230, col)); }

// ───────── 1. 운동 (공차기): 공원 운동장 · 골대 · 공이 골망으로 → 친구가 손 들고 환호 ─────────
function sport(px, t, v) {
  const c = paletteOf(v); const k = castOf(v); t = loop(t);
  const G = outside(px, t, c, { G: 106, hy: 86 });
  // 잔디 운동장 (줄무늬 · 흰 선)
  for (let y = G; y < H; y++) px.rect(0, y, W, 1, Math.floor((y - G) / 6) % 2 ? '#7fb862' : '#8cc46e');
  px.hl(0, W, G, '#5f9a4a');
  px.hl(0, W, G + 22, '#f6f6ee'); px.ring(128, G + 22, 10, '#f6f6ee', 4);
  // 골대 (오른쪽, 그물)
  const gx = 206;
  px.rect(gx, G - 30, 2, 34, '#ffffff'); px.rect(gx + 34, G - 30, 2, 34, '#ffffff'); px.rect(gx, G - 31, 36, 2, '#ffffff');
  for (let x = gx + 3; x < gx + 34; x += 3) px.alpha(0.55, () => px.vl(x, G - 29, G + 2, '#e8e8e0'));
  for (let y = G - 27; y < G + 3; y += 3) px.alpha(0.55, () => px.hl(gx + 2, gx + 33, y, '#e8e8e0'));
  treeAt(px, 18, G - 2, c, 1.1, false, 'sp1'); treeAt(px, 46, G - 4, c, 0.8, false, 'sp2'); bench(px, 82, G + 2);
  // 나: 공을 몰다가(0~1.6초) 차고(1.6초) 손 들기
  const kick = t > 1500 && t < 1900;
  const mx = Math.round(lerp(70, 128, ease(seg(t, 0, 1500))));
  const r = actor(px, t, 0, k.me, mx, G + 18, { walk: t < 1500, pose: kick ? 'walk1' : t > 2200 ? 'up' : undefined, gaze: 1 });
  // 공 (발 앞 → 포물선 → 그물에 걸려 출렁)
  const q = seg(t, 1600, 2500);
  let bx; let by;
  if (t < 1600) { bx = mx + 6 + Math.abs(Math.round(wave(t, 300, 2))); by = G + 16; }
  else if (q < 1) { bx = lerp(mx + 6, gx + 22, q); by = G + 16 - Math.sin(q * Math.PI) * 30 - q * 8; }
  else { bx = gx + 22 + Math.round(wave(t, 400, 1)); by = G - 2; }
  px.disc(Math.round(bx), Math.round(by), 3, '#ffffff'); px.px(Math.round(bx) - 1, Math.round(by) - 1, OUT); px.px(Math.round(bx) + 1, Math.round(by) + 1, OUT); px.px(Math.round(bx) + 1, Math.round(by) - 2, OUT);
  if (q > 0 && q < 1) px.alpha(0.4, () => { px.px(Math.round(bx) - 5, Math.round(by) + 2, '#ffffff'); px.px(Math.round(bx) - 9, Math.round(by) + 4, '#ffffff'); });
  // 골키퍼 친구 (몸 날림) · 응원 친구
  actor(px, t, 3, extra(1, { age: Math.max(10, v.age ?? 20) }), gx + 18, G + 6, { pose: t > 2000 && t < 2600 ? 'up' : 'stand', gaze: -1, bob: t > 2000 && t < 2600 ? -2 : 0 });
  actor(px, t, 4, extra(2, { age: Math.max(10, v.age ?? 20) }), 32, G + 20, { pose: t > 2500 ? (Math.floor(t / 220) % 2 ? 'up' : 'wave1') : 'stand', gaze: 1 });
  if (t > 2500) { bubble(px, 'star', r.x + 3, r.headY); confetti(px, t, 2500, 18, 'spc'); }
}

// ───────── 2. 음악 (기타 연주): 저녁 방 · 의자에 앉아 기타 · 앰프 · 포스터 · 음표 ─────────
//   왼손(화면 왼쪽 팔)은 기타 몸통 앞에서 줄을 튕기고, 오른손(화면 오른쪽 팔)은 옆으로 뻗어 넥을 쥠
function music(px, t, v) {
  const c = paletteOf(v); const k = castOf(v); t = loop(t);
  const G = inside(px, t, c, { wall: '#efe2f0', floor: '#a8845e', paper: 'stripe', win: [[170, 16, 36, 30]], sky: ['#f0a6a0', '#ffd8b8'], curtain: '#9b6fd0' });
  px.rect(40, 22, 22, 30, '#2e2a40'); px.rect(42, 24, 18, 26, '#e8584c'); px.disc(51, 33, 5, '#ffd37a'); px.rect(44, 42, 14, 2, '#ffffff'); px.rect(46, 46, 10, 1, '#ffffff');
  frame(px, 72, 28, 12, 10, 2); lamp(px, 226, G, true);
  rug(px, 112, G + 12, 44, '#c46a8a');
  // 앰프 (울림판 · 불빛) · 선
  px.rect(150, G - 18, 22, 20, '#3a3440'); px.rect(151, G - 17, 20, 2, '#5a5460');
  px.disc(161, G - 7, 6, '#2a2630'); px.disc(161, G - 7, 4 + (Math.floor(t / 180) % 2), '#4a4652'); px.disc(161, G - 7, 1, '#6a6670');
  px.px(153, G - 14, Math.floor(t / 300) % 2 ? '#e8584c' : '#7a2a2a'); px.px(156, G - 14, '#6ad0a0');
  // 의자 · 나
  chair(px, 108, G + 4, '#8a5a3b', 1);
  const bob = Math.floor(t / 260) % 2 ? -1 : 0;
  const r = actor(px, t, 0, k.me, 108, G + 2, { pose: 'sit+holdL+reachR', gaze: 1, bob, noShadow: true });
  const [hl, hr] = r.hands;
  // 기타: 몸통은 튕기는 손 바로 아래(무릎 위), 넥은 몸통에서 쥔 손을 지나 헤드까지
  const bx = hl[0] + 1; const by = hl[1] + 2;
  const ang = Math.atan2(hr[1] - (by - 3), hr[0] - (bx + 4));
  const nx = (d) => Math.round(bx + 4 + Math.cos(ang) * d); const ny = (d) => Math.round(by - 3 + Math.sin(ang) * d);
  const L = Math.hypot(hr[0] - (bx + 4), hr[1] - (by - 3)) + 4;
  px.line(nx(0), ny(0) + 1, nx(L), ny(L) + 1, '#4a2a18'); px.line(nx(0), ny(0), nx(L), ny(L), '#8a5a3b');
  px.rect(nx(L) - 1, ny(L) - 2, 4, 3, '#3a2418'); px.px(nx(L), ny(L) - 2, '#d8d8d8'); px.px(nx(L) + 2, ny(L) - 1, '#d8d8d8');
  px.disc(bx, by, 6, '#7a3e1e'); px.disc(bx, by, 5, '#c8783a'); px.disc(bx + 4, by - 3, 4, '#7a3e1e'); px.disc(bx + 4, by - 3, 3, '#c8783a');
  px.disc(bx + 1, by - 1, 2, '#3a2418'); px.hl(bx - 3, bx + 1, by + 3, '#a85e2a'); px.px(bx - 3, by - 3, '#e8a060');
  px.rect(bx - 2, by + 2, 4, 1, '#3a2418');
  px.alpha(0.65, () => px.line(bx - 1, by + 1, nx(L - 1), ny(L - 1), '#f6f0e0'));
  // 줄 떨림 (튕길 때) · 손을 기타 위에 다시
  const pluck = Math.floor(t / 130) % 3 === 0;
  if (pluck) px.alpha(0.6, () => px.line(bx - 2, by, nx(6), ny(6) - 1, '#fff8d0'));
  grip(px, r, 0); grip(px, r, 1);
  notes(px, r.x + 10, r.headY - 2, t, 4);
  twinkles(px, t, [[188, 24], [198, 36], [180, 40]]);
}

// ───────── 3. 춤: 작은 무대 · 바닥 타일 색이 바뀜 · 조명 기둥 · 반짝이 · 친구 둘 ─────────
function dance(px, t, v) {
  const k = castOf(v); t = loop(t);
  const G = 108;
  // 어두운 무대 벽 · 커튼
  px.bands(0, G, ['#2a2244', '#3a2a5a', '#4a2f66']);
  for (let x = 0; x < 30; x += 3) { px.rect(x, 0, 3, G, x % 6 ? '#8a2a4a' : '#a83a5a'); px.rect(W - 3 - x, 0, 3, G, x % 6 ? '#8a2a4a' : '#a83a5a'); }
  px.rect(0, 0, W, 8, '#6a1a3a'); for (let x = 0; x < W; x += 8) px.rect(x, 8, 4, 3, '#6a1a3a');
  // 미러볼 (돌며 반짝)
  px.vl(128, 0, 12, '#bbbbbb'); px.disc(128, 18, 6, '#c8c8d8');
  for (let i = 0; i < 6; i++) px.px(124 + ((i * 3 + Math.floor(t / 120)) % 9), 14 + ((i * 5) % 9), '#ffffff');
  for (let i = 0; i < 10; i++) { const a = (t / 900 + i * 0.63); px.alpha(0.6, () => px.px(Math.round(128 + Math.cos(a) * (40 + i * 9)), Math.round(40 + Math.sin(a * 1.3) * 22 + i * 3), ['#ffffff', '#ffd37a', '#9fd6f6'][i % 3])); }
  // 조명 기둥 (좌우로 쓸어 감)
  [['#ff7eb6', 0], ['#7ad6ff', 1.7], ['#ffd37a', 3.1]].forEach(([col, ph], i) => {
    const x = 128 + Math.round(Math.sin(t / 1100 + ph) * 70);
    px.alpha(0.16, () => { for (let j = 0; j < G; j++) px.rect(x - 4 - j * 0.18 + i * 40 - 40, j, 8 + j * 0.36, 1, col); });
  });
  // 바닥 타일 (박자마다 색 바뀜)
  const beat = Math.floor(t / 420);
  const T = ['#ff7eb6', '#7ad6ff', '#ffd37a', '#9a7aff', '#6ad0a0'];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 16; i++) {
    const col = T[(i + j * 3 + beat) % 5];
    px.rect(i * 16, G + j * 9, 16, 9, (i + j + beat) % 3 ? mix(col, '#2a2244', 0.55) : col);
    px.hl(i * 16, i * 16 + 15, G + j * 9, '#1c1426');
  }
  // 나 (박자마다 팔을 바꿈 · 폴짝) + 양옆 친구
  const P = ['up', 'wave1', 'clap1', 'wave2'];
  const hop = -Math.abs(Math.round(wave(t, 840, 3)));
  const r = actor(px, t, 0, k.me, 128, G + 22, { pose: P[beat % 4], gaze: 0, bob: hop });
  actor(px, t, 1, extra(4, { age: Math.max(12, v.age ?? 20) }), 84, G + 20, { pose: P[(beat + 1) % 4], gaze: 1, bob: -Math.abs(Math.round(wave(t + 200, 840, 2))) });
  actor(px, t, 2, extra(7, { age: Math.max(12, v.age ?? 20) }), 172, G + 20, { pose: P[(beat + 2) % 4], gaze: -1, bob: -Math.abs(Math.round(wave(t + 400, 840, 2))) });
  if (beat % 3 === 0) bubble(px, 'note', r.x + 4, r.headY);
  twinkles(px, t, [[60, 30], [196, 26], [100, 50], [160, 44], [40, 70], [220, 64]], '#ffffff');
}

// ───────── 4. 텔레비전·영화: 밤 거실 · 소파에 앉아 팝콘 통을 두 손으로 · 화면 빛이 얼굴에 일렁 ─────────
function screen(px, t, v) {
  const c = paletteOf(v); const k = castOf(v); t = loop(t);
  const G = inside(px, t, c, { wall: '#e8dccb', floor: '#9a7a5a', night: true, win: [[200, 18, 32, 26]], sky: ['#1b2a62', '#3a3a7a'] });
  // 텔레비전 (장식장 위) - 장면이 바뀌며 색이 바뀜
  px.rect(28, G - 16, 70, 16, '#6a4a34'); px.rect(28, G - 16, 70, 2, '#8a6244'); px.rect(32, G - 11, 28, 8, '#5a3e2c'); px.rect(64, G - 11, 30, 8, '#5a3e2c');
  px.rect(36, G - 56, 54, 38, '#1c1c22'); px.rect(38, G - 54, 50, 34, '#0e0e14');
  const sc = Math.floor(t / 1500) % 4;
  const SC = [['#ffb59a', '#5a8ad0'], ['#2a3a6a', '#ffd37a'], ['#7ab65a', '#f6f0e0'], ['#e8584c', '#ffd8b8']];
  px.bands(G - 54, G - 20, [SC[sc][0], mix(SC[sc][0], SC[sc][1], 0.5)], 38, 50);
  if (sc === 0) { px.disc(70, G - 40, 5, '#fff2d6'); px.ridge([[38, G - 26], [56, G - 34], [74, G - 28], [88, G - 32]], '#5a6a8a', G - 20); }
  if (sc === 1) { for (let i = 0; i < 8; i++) px.px(42 + i * 6, G - 50 + ((i * 7) % 14), '#ffffff'); px.disc(60, G - 36, 6, '#ffd37a'); }
  if (sc === 2) { px.rect(54, G - 40, 6, 14, '#3a2c26'); px.disc(57, G - 43, 3, '#f2c9a0'); px.rect(68, G - 38, 6, 12, '#c9544a'); px.disc(71, G - 41, 3, '#f2c9a0'); }
  if (sc === 3) { for (let i = 0; i < 5; i++) px.rect(42 + i * 9, G - 30 - ((i * 5 + Math.floor(t / 200)) % 14), 6, 4, '#ffd37a'); }
  px.rect(58, G - 18, 10, 2, '#2a2a30');
  const fl = 0.14 + (Math.floor(t / 140) % 3) * 0.03;
  px.alpha(fl, () => { for (let j = 0; j < 60; j++) px.rect(90 + j * 0.2, G - 50 + j * 0.9, 80 + j * 1.2, 1, SC[sc][1]); });
  // 소파 (등받이 · 쿠션 · 팔걸이) - 나는 방석 위에 앉음
  const sy = G - 6; // 앉는 자리 (발 높이)
  px.rect(116, sy - 26, 88, 12, '#4a6ab0'); px.hl(116, 203, sy - 26, '#6a8ad0');
  px.rect(186, sy - 24, 12, 8, '#f2c27a'); px.rect(122, sy - 24, 12, 8, '#e98aa6');
  px.rect(118, sy - 14, 84, 10, '#5a7ac0'); px.hl(118, 201, sy - 14, '#7a9ae0');
  const r = actor(px, t, 0, k.me, 158, sy - 2, { pose: 'sit+hold', gaze: -1, noShadow: true, bob: t % 2400 < 300 ? -1 : 0 });
  px.rect(118, sy - 4, 84, 6, '#3f5ea0'); px.rect(112, sy - 20, 7, 22, '#3f5ea0'); px.rect(201, sy - 20, 7, 22, '#3f5ea0');
  px.rect(122, sy + 2, 3, 4, OUT); px.rect(196, sy + 2, 3, 4, OUT);
  // 팝콘 통: 두 손이 통 위 테두리를 쥠 (줄무늬 · 위로 넘치는 팝콘)
  const [mx, my] = handsMid(r);
  const bx = mx - 4; const by = my;
  px.rect(bx, by, 8, 6, '#ffffff'); for (let i = 1; i < 8; i += 3) px.rect(bx + i, by, 1, 6, '#e8584c'); px.hl(bx, bx + 7, by + 5, '#d8d0c8');
  for (let i = 0; i < 4; i++) px.disc(bx + 1 + i * 2, by - 1 - (i % 2), 1, '#fff6d8'); px.px(bx + 3, by - 2, '#ffe8a0');
  grip(px, r, 0); grip(px, r, 1);
  // 팝콘 하나가 입으로 (손에서 튀어 오름)
  const pq = seg(t % 2000, 600, 1100);
  if (pq > 0 && pq < 1) px.disc(Math.round(mx - pq * 2), Math.round(by - 2 - Math.sin(pq * Math.PI) * 9 - pq * 4), 1, '#fff6d8');
  px.alpha(0.16, () => px.disc(r.x - 2, r.headY + 4, 10, SC[sc][1]));
  if (sc === 1 && t % 1500 > 600) bubble(px, 'bang', r.x + 3, r.headY);
}

// ───────── 5. 스마트폰·SNS: 카페 창가 · 의자에 앉아 오른손에 휴대폰 · 화면에서 하트 · 말풍선 · 알림이 퐁퐁 ─────────
function sns(px, t, v) {
  const c = paletteOf(v); const k = castOf(v); t = loop(t);
  const G = inside(px, t, c, { wall: '#f6ead8', floor: '#b8906a', paper: 'flower', win: [[22, 16, 60, 40]], curtain: '#7ab0a0' });
  px.rect(150, 16, 70, 12, '#3a5a4a'); px.rect(152, 18, 66, 8, '#4a7a5a'); for (let i = 0; i < 5; i++) px.rect(158 + i * 12, 20, 6, 4, '#f6f0e0');
  px.rect(150, 40, 80, 2, '#8a6244'); [0, 1, 2, 3, 4].forEach((i) => { px.rect(154 + i * 15, 33, 8, 7, ['#ffffff', '#e8a8a0', '#9fc7e0', '#ffd37a', '#ffffff'][i]); px.rect(162 + i * 15, 35, 2, 3, '#ffffff'); });
  plant(px, 238, G, t);
  // 둥근 탁자 · 커피 (김) · 나 (의자에 앉아 폰)
  table(px, 92, G - 20, 34, G, '#a87650');
  px.rect(112, G - 26, 7, 6, '#ffffff'); px.rect(119, G - 24, 2, 3, '#ffffff'); px.rect(113, G - 25, 5, 1, '#8a5a3b'); steam(px, 115, G - 28, t, 0.6);
  chair(px, 142, G + 2, '#8a5a3b', -1);
  const r = actor(px, t, 0, k.me, 142, G, { pose: 'sit+holdR', gaze: 0, noShadow: true, face: t % 2400 < 160 ? 'closed' : undefined });
  // 휴대폰: 손이 폰 아랫부분을 쥠, 화면은 얼굴 쪽으로 비스듬히 (밝은 화면 · 앱 줄)
  const [hx, hy] = r.hands[1];
  const phx = hx - 2; const phy = hy - 7;
  px.rect(phx, phy, 5, 8, '#2a2a30'); px.rect(phx + 1, phy + 1, 3, 6, '#9fe0ff'); px.hl(phx + 1, phx + 3, phy + 1, '#ffffff'); px.hl(phx + 1, phx + 2, phy + 3, '#ff8ab0'); px.hl(phx + 1, phx + 3, phy + 5, '#ffffff');
  px.alpha(0.18, () => px.disc(phx + 2, phy + 2, 5, '#bfe6ff'));
  grip(px, r, 1);
  // 퐁퐁 올라오는 하트 · 말풍선 · 별 · 알림 숫자
  const pops = [['heart', -6], ['dots', 4], ['heart', 10], ['star', -2], ['heart', 6]];
  pops.forEach(([kind, dx], i) => {
    const q = ((t * 0.0004 + i / pops.length) % 1);
    px.alpha(Math.sin(q * Math.PI), () => bubble(px, kind, phx + 10 + dx, phy - 14 - Math.round(q * 30)));
  });
  const n = 1 + (Math.floor(t / 700) % 9);
  px.disc(phx + 6, phy - 1, 2, '#e8584c'); px.px(phx + 6, phy - 1, '#ffffff'); if (n > 4) px.px(phx + 5, phy - 1, '#ffffff');
}

// ───────── 6. 비디오 게임: 밤 방 · 왼쪽 큰 텔레비전 속 게임(점프 · 동전 · 적) · 빈백에 앉아 두 손으로 패드 ─────────
function games(px, t, v) {
  const c = paletteOf(v); const k = castOf(v); t = loop(t);
  const G = inside(px, t, c, { wall: '#d8d8ec', floor: '#8a7a9a', night: true, win: [[208, 16, 30, 26]], sky: ['#141a40', '#2a2a6a'], paper: 'stripe', curtain: '#5a5a9a' });
  for (let x = 0; x < W; x += 2) px.px(x, 6, ['#ff7eb6', '#7ad6ff', '#9a7aff', '#6ad0a0'][Math.floor((x + t / 40) / 16) % 4]);
  frame(px, 150, 24, 16, 12, 1); shelf(px, 176, 40, t);
  // 텔레비전 장 · 큰 화면
  px.rect(14, G - 14, 100, 14, '#3a3448'); px.hl(14, 113, G - 14, '#5a546a'); px.rect(20, G - 9, 40, 6, '#2a2638'); px.rect(66, G - 9, 42, 6, '#2a2638');
  px.rect(22, G - 4, 8, 2, '#6a6a7a'); px.px(28, G - 4, Math.floor(t / 500) % 2 ? '#6ad0a0' : '#2a5a4a'); // 게임기 (불빛)
  px.rect(18, G - 72, 92, 56, '#141418'); px.rect(20, G - 70, 88, 52, '#6ab4f0');
  const sx = 20; const sy = G - 70; const SW = 88;
  px.bands(sy, sy + 40, ['#5aa4e8', '#8acaf8'], sx, SW);
  px.rect(sx + 8 + ((Math.floor(t / 60)) % 70), sy + 8, 12, 4, '#ffffff'); px.rect(sx + 10 + ((Math.floor(t / 60)) % 70), sy + 6, 7, 2, '#ffffff');
  px.rect(sx, sy + 40, SW, 12, '#7ab65a'); px.hl(sx, sx + SW - 1, sy + 40, '#4a8a3a'); for (let i = 0; i < SW; i += 8) px.rect(sx + i, sy + 44, 4, 3, '#5a9a4a');
  px.rect(sx + 54, sy + 30, 10, 10, '#c8783a'); px.rect(sx + 54, sy + 30, 10, 2, '#e8a060'); // 벽돌 블록
  const jt = (t % 1400) / 1400; const jy = jt < 0.5 ? Math.round(Math.sin(jt * 2 * Math.PI) * 14) : 0;
  px.rect(sx + 24, sy + 31 - jy, 6, 9, '#e8584c'); px.rect(sx + 25, sy + 28 - jy, 4, 3, '#f2c9a0'); px.rect(sx + 24, sy + 27 - jy, 6, 1, '#e8584c');
  const ex = sx + 80 - ((Math.floor(t / 40)) % 74);
  px.rect(ex, sy + 34, 7, 6, '#8a4a2a'); px.px(ex + 1, sy + 35, '#ffffff'); px.px(ex + 5, sy + 35, '#ffffff');
  [0, 1, 2].forEach((i) => { const cx = sx + 36 + i * 7; if (!(jt > 0.2 && jt < 0.4 && i === 0)) { px.disc(cx, sy + 18, 2, '#ffd37a'); px.px(cx, sy + 17, '#fff6c8'); } });
  px.rect(sx + 3, sy + 3, 18, 4, '#141418'); px.rect(sx + 4, sy + 4, 2 + (Math.floor(t / 500) % 14), 2, '#ffd37a');
  px.alpha(0.12, () => px.disc(64, G - 44, 60, '#9fd6f6'));
  // 빈백 · 나 (두 손으로 패드, 화면 쪽을 봄, 신나면 들썩) · 음료
  px.disc(170, G + 2, 16, '#9a7aff'); px.disc(170, G - 2, 13, '#b89aff'); px.alpha(0.3, () => px.disc(164, G - 6, 5, '#ffffff'));
  const jump = t % 3000 > 2200;
  const r = actor(px, t, 0, k.me, 170, G + 4, { pose: 'sit+hold', gaze: -1, noShadow: true, bob: jump && Math.floor(t / 120) % 2 ? -1 : 0 });
  const [mx, my] = handsMid(r);
  // 패드: 손잡이 두 개(손이 쥔 곳) · 십자키 · 버튼
  px.rect(mx - 6, my - 3, 13, 5, OUT); px.rect(mx - 5, my - 2, 11, 3, '#e8e8f0'); px.rect(mx - 7, my, 4, 4, OUT); px.rect(mx + 4, my, 4, 4, OUT); px.rect(mx - 6, my, 2, 3, '#e8e8f0'); px.rect(mx + 5, my, 2, 3, '#e8e8f0');
  px.hl(mx - 4, mx - 2, my - 1, '#3a3a44'); px.px(mx - 3, my - 2, '#3a3a44'); px.px(mx - 3, my, '#3a3a44');
  px.px(mx + 2, my - 2, Math.floor(t / 160) % 2 ? '#e8584c' : '#8a3a3a'); px.px(mx + 3, my - 1, '#4a8ad0'); px.px(mx + 1, my - 1, '#6ad0a0');
  grip(px, r, 0); grip(px, r, 1);
  px.alpha(0.14, () => px.disc(r.x - 3, r.headY + 5, 9, '#9fd6f6'));
  px.rect(196, G - 6, 6, 8, '#e8584c'); px.rect(197, G - 7, 4, 1, '#c8c8c8');
  if (jump) bubble(px, 'star', r.x + 5, r.headY - 1);
}

// ───────── 7. 독서: 오후 서재 · 책장 · 안락의자에 앉아 두 손으로 책 · 스탠드 · 차 김 · 책장이 넘어감 ─────────
function reading(px, t, v) {
  const c = paletteOf(v); const k = castOf(v); t = loop(t);
  const G = inside(px, t, c, { wall: '#f0e2cc', floor: '#a8805c', paper: 'stripe', win: [[160, 16, 40, 34]], curtain: '#7a9a6a' });
  shelf(px, 22, 40, t); shelf(px, 56, 40, t + 900);
  clock(px, 120, 22, t); frame(px, 214, 30, 14, 11, 0);
  for (let i = 0; i < 8; i++) { const q = ((t * 0.0002 + i / 8) % 1); px.alpha(0.6 * Math.sin(q * Math.PI), () => px.px(170 + i * 4 + Math.round(wave(t + i * 300, 1800, 3)), 54 + Math.round(q * 40), '#fff6d8')); }
  rug(px, 150, G + 14, 50, '#b86a4a');
  // 안락의자 (등받이 · 단추) → 나 → 앉는 판 · 팔걸이 (몸 앞)
  px.rect(128, G - 36, 44, 24, '#5a8a6a'); px.hl(128, 171, G - 36, '#7aaa8a'); [136, 150, 164].forEach((x) => px.px(x, G - 28, '#2e4a38'));
  const r = actor(px, t, 0, k.me, 150, G - 8, { pose: 'sit+hold', gaze: 0, noShadow: true, face: t % 3000 > 2600 ? 'closed' : undefined });
  px.rect(126, G - 10, 48, 6, '#4a7a5a'); px.hl(126, 173, G - 10, '#6a9a7a');
  px.rect(120, G - 24, 9, 22, '#3f6a4e'); px.rect(171, G - 24, 9, 22, '#3f6a4e'); px.hl(120, 128, G - 24, '#5a8a6a'); px.hl(171, 179, G - 24, '#5a8a6a');
  px.rect(124, G - 2, 3, 6, OUT); px.rect(173, G - 2, 3, 6, OUT);
  // 책: 두 손이 아래 양끝을 받침 (표지 · 펼친 쪽 · 넘어가는 쪽)
  const [mx, my] = handsMid(r);
  const bx = mx - 7; const by = my - 6;
  px.rect(bx - 1, by + 1, 16, 9, '#6a3a2a');
  px.rect(bx, by, 7, 9, '#fbf5e6'); px.rect(bx + 7, by, 7, 9, '#f4ecd8'); px.vl(bx + 7, by, by + 8, '#c9b994');
  for (let i = 0; i < 3; i++) { px.hl(bx + 1, bx + 5, by + 2 + i * 2, '#b8a888'); px.hl(bx + 9, bx + 12, by + 2 + i * 2, '#b8a888'); }
  const fq = seg(t % 2400, 1600, 2100);
  if (fq > 0 && fq < 1) { const w = Math.round(6 * Math.cos(fq * Math.PI)); px.rect(bx + 7 + Math.min(0, w), by - 1, Math.abs(w) || 1, 9, '#ffffff'); }
  grip(px, r, 0); grip(px, r, 1);
  // 협탁 · 스탠드 · 찻잔
  px.rect(188, G - 22, 22, 3, '#8a6244'); px.rect(190, G - 19, 2, 19, '#6a4a34'); px.rect(206, G - 19, 2, 19, '#6a4a34');
  lamp(px, 202, G - 22, true);
  px.rect(191, G - 27, 6, 5, '#ffffff'); px.rect(197, G - 25, 2, 2, '#ffffff'); px.rect(192, G - 26, 4, 1, '#c88a4a'); steam(px, 193, G - 30, t, 0.6);
  // 졸린 고양이 (발치)
  const cx = 104; px.rect(cx - 6, G + 2, 12, 5, '#e8a860'); px.rect(cx + 4, G - 1, 5, 4, '#e8a860'); px.px(cx + 5, G - 2, '#e8a860'); px.px(cx + 8, G - 2, '#e8a860'); px.hl(cx - 4, cx + 2, G + 3, '#c8884a');
  px.vl(cx - 7, G + 1 + Math.round(wave(t, 1500, 1)), G + 5, '#e8a860');
  if (t % 3000 > 2600) bubble(px, 'dots', r.x + 3, r.headY);
}

// ───────── 8. 낚시: 노을 호수 · 선착장 끝에 앉아 팔을 뻗어 낚싯대 · 찌가 까딱 → 입질에 대 끝이 휨 → 물고기가 튀어 오름 ─────────
function fishing(px, t, v) {
  const c = paletteOf(v); const k = castOf(v); t = loop(t);
  const G = outside(px, t, c, { G: 84, hy: 70, sx: 64, sy: 48 });
  const wc = c.water || '#9fc7e0';
  px.bands(G, H, [lt(wc, 0.2), wc, dk(wc, 0.18)]);
  for (let i = 0; i < 26; i++) { const R = rng('fw' + i); const x = Math.floor(R() * W); const y = G + 4 + Math.floor(R() * 50); px.alpha(0.6, () => px.hl(x + Math.round(wave(t + i * 200, 1600, 3)), x + 5 + Math.round(wave(t + i * 200, 1600, 3)), y, lt(wc, 0.45))); }
  px.alpha(0.35, () => { for (let j = 0; j < 30; j++) px.hl(56 - j, 72 + j, G + 2 + j * 2, '#fff2d6'); });
  for (let x = 0; x < W; x += 12) treeAt(px, x + 4, G, c, 0.55, false, 'fsh' + x);
  for (let i = 0; i < 18; i++) { const x = 206 + i * 3; px.vl(x, H - 30 - (i % 4) * 3 + Math.round(wave(t + i * 100, 2000, 1)), H - 14, '#6a8a4a'); px.rect(x, H - 32 - (i % 4) * 3, 1, 3, '#8a6a3a'); }
  // 선착장 (판자 · 기둥 · 물그림자)
  const D = 112;
  px.rect(0, D, 120, 5, '#a8784e'); for (let x = 0; x < 120; x += 8) px.vl(x, D, D + 4, '#8a5a3b'); px.hl(0, 119, D, '#c9a074');
  [10, 50, 90].forEach((x) => { px.rect(x, D + 5, 4, 20, '#7a5236'); px.alpha(0.3, () => px.rect(x, D + 25, 4, 8, '#7a5236')); });
  // 양동이 · 나 (선착장 끝에 서서 오른팔을 앞으로 뻗어 대를 쥠, 챔질 땐 왼손으로 릴을 감음)
  px.rect(70, D - 8, 9, 8, '#6a8ac0'); px.hl(70, 78, D - 8, '#9ab4e0'); px.line(70, D - 8, 74, D - 13, '#5a5a6a'); px.line(74, D - 13, 78, D - 8, '#5a5a6a');
  const bite = t > 3500 && t < 4200; const hook = t >= 4200 && t < 5200;
  const r = actor(px, t, 0, k.me, 100, D, { pose: hook ? 'sit+reachR+holdL' : 'sit+reachR', gaze: 1, noShadow: true, face: hook ? 'shock' : undefined });
  const [hx, hy] = r.hands[1];
  // 낚싯대: 손잡이 끝은 손보다 조금 아래 뒤, 손을 지나 대 끝까지 (입질 · 챔질 때 끝이 휨)
  const butt = [hx - 5, hy + 4];
  const bend = bite ? 3 + Math.round(wave(t, 240, 2)) : hook ? -4 : 0;
  const tip = [hx + 44, hy - 34 + bend * 2];
  const mid = [Math.round(hx + 22), Math.round(hy - 18 + bend)];
  px.line(butt[0], butt[1], hx, hy, '#3a2418', 2);
  px.line(hx, hy, mid[0], mid[1], '#5a3a26'); px.line(mid[0], mid[1], tip[0], tip[1], '#7a5236');
  px.rect(hx - 3, hy - 1, 3, 3, '#c8c8d0'); px.px(hx - 2, hy, '#8a8a92'); // 릴
  grip(px, r, 1);
  // 찌 (입질이면 쏙 들어감) · 물결 · 줄 (챔질 땐 물고기 입까지)
  const fx = 178; const fy = G + 30 + Math.round(wave(t, 900, 1)) + (bite ? 3 : 0);
  px.alpha(0.5, () => px.ring(fx + 1, fy + 2, 3 + (Math.floor(t / 300) % 3) + (bite ? 2 : 0), lt(wc, 0.5), 30));
  if (!hook) {
    px.alpha(0.85, () => px.line(tip[0], tip[1], fx + 1, fy - 2, '#f6f0e0'));
    px.rect(fx, fy - 2, 3, 2, '#e8584c'); px.rect(fx, fy, 3, 1, '#ffffff');
  } else {
    // 챔질: 물고기가 물 위로 튀어 오르며 끌려옴 (머리 = 왼쪽, 줄이 입에 걸림)
    const q = seg(t, 4200, 5200);
    const x = Math.round(lerp(fx - 2, fx - 16, q)); const y = Math.round(fy - 4 - Math.sin(q * Math.PI) * 18);
    px.alpha(0.85, () => px.line(tip[0], tip[1], x, y + 1, '#f6f0e0'));
    px.rect(x, y, 9, 4, '#9ab4c8'); px.rect(x + 9, y - 1, 2, 2, '#9ab4c8'); px.rect(x + 9, y + 3, 2, 2, '#9ab4c8'); px.px(x + 1, y + 1, OUT); px.hl(x + 1, x + 7, y, '#d8e8f0'); px.hl(x + 2, x + 7, y + 3, '#7a94a8');
    px.alpha(0.6, () => { px.px(x - 2, y + 5, '#ffffff'); px.px(x + 12, y + 6, '#ffffff'); px.px(x + 5, y + 8, '#ffffff'); });
    bubble(px, 'bang', r.x + 3, r.headY);
  }
}

// ───────── 9. 요리: 부엌 · 조리대 뒤에 서서 오른손으로 팬 손잡이를 쥠 (팬은 몸 오른쪽 화구 위) · 불꽃 · 재료가 뒤집혀 날아오름 · 도마 · 냄비 김 ─────────
function cooking(px, t, v) {
  const c = paletteOf(v); const k = castOf(v); t = loop(t);
  const G = inside(px, t, c, { wall: '#f2ece0', floor: '#c8b8a0', paper: 'dot', win: [[34, 16, 34, 26]], curtain: '#f2c27a' });
  for (let y = 46; y < G - 30; y += 6) for (let x = 0; x < W; x += 6) px.rect(x, y, 5, 5, (x / 6 + y / 6) % 2 ? '#e8f2f4' : '#f6faf8');
  px.rect(100, 10, 120, 26, '#c8a07a'); for (let i = 0; i < 4; i++) { px.rect(103 + i * 29, 13, 26, 20, '#b88a64'); px.px(127 + i * 29, 23, '#f2c230'); }
  [[86, 40], [92, 42], [98, 40]].forEach(([x, y], i) => { px.vl(x, y, y + 10, '#8a8a92'); px.rect(x - 1 - (i % 2), y + 10, 3 + (i % 2) * 2, 3, '#a8a8b0'); });
  px.rect(124, 40, 62, 6, '#c8ccd2'); px.rect(130, 46, 50, 2, '#a8acb2'); // 후드
  // 나: 조리대 뒤 (조리대가 허리 아래를 가림), 팔을 내린 손이 팬 손잡이 끝
  const toss = seg(t % 1800, 900, 1500);
  const lift = toss > 0 && toss < 0.35 ? 2 : 0;
  const r = actor(px, t, 0, k.me, 116, G - 4, { pose: 'stand', gaze: 1, face: toss > 0.3 && toss < 0.9 ? 'shock' : undefined });
  const [hx, hy] = r.hands[1];
  const top = hy + 2; // 조리대 윗면 = 손 바로 아래
  px.rect(0, top, W, G + 16 - top, '#e8e2d6'); px.rect(0, top - 2, W, 3, '#9aa0a8'); px.hl(0, W, top - 2, '#c0c6ce');
  for (let x = 8; x < W; x += 30) { px.rect(x, top + 6, 24, G + 12 - top - 6, '#dcd4c6'); px.px(x + 11, top + 10, '#8a8a92'); }
  px.rect(0, G + 14, W, 2, '#b8b0a0');
  // 레인지 (팬 화구 · 냄비 화구) · 냄비 (뚜껑 · 김) · 도마 (당근 · 양파) · 칼
  const panL = hx + 6; const potX = panL + 26;
  px.rect(panL - 4, top - 3, potX + 22 - (panL - 4), 2, '#2a2a32');
  const flame = (x) => { for (let j = 0; j < 5; j++) { const h = 2 + ((Math.floor(t / 90) + j + x) % 3); px.rect(x - 4 + j * 2, top - 3 - h, 1, h, j % 2 ? '#ffb43a' : '#4a8aff'); } };
  flame(panL + 8); flame(potX + 8);
  px.rect(potX, top - 15, 16, 11, '#c8c8d0'); px.rect(potX - 2, top - 16, 20, 2, '#a8a8b0'); px.rect(potX + 5, top - 18, 6, 2, '#8a8a92'); px.hl(potX + 1, potX + 14, top - 12, '#e0e0e6'); steam(px, potX + 8, top - 20, t, 0.7, 4);
  px.rect(52, top - 4, 30, 3, '#d8a86a'); px.hl(52, 81, top - 4, '#e8c08a'); for (let i = 0; i < 4; i++) px.disc(58 + i * 4, top - 6, 1, '#f08a3a'); px.disc(76, top - 6, 2, '#f2e6d0'); px.px(76, top - 8, '#7ab65a');
  px.rect(86, top - 2, 9, 1, '#c8c8d0'); px.rect(95, top - 2, 4, 1, '#3a2c26');
  px.alpha(0.2, () => px.disc(panL + 8, top - 5, 6, '#ffb43a')); // 불빛 (팬 뒤)
  // 프라이팬: 손잡이(손 → 오른쪽) · 팬 (뒤집을 때 손잡이째 살짝 들림)
  const panY = top - 6 - lift;
  px.line(hx, hy - lift, panL, panY + 1, '#4a3428'); px.line(hx, hy - lift + 1, panL, panY + 2, '#2a1e18');
  px.rect(panL, panY, 16, 3, '#2a2a30'); px.hl(panL + 1, panL + 15, panY, '#5a5a62'); px.hl(panL + 1, panL + 14, panY + 3, '#1c1c20');
  const fq = Math.sin(toss * Math.PI);
  [['#f2c84a', 3], ['#e8584c', 7], ['#7ab65a', 11], ['#f2e6d0', 5]].forEach(([col, dx], i) => px.rect(panL + dx, Math.round(panY - 2 - fq * (7 + i * 3)), 2, 2, col));
  grip(px, r, 1);
  steam(px, panL + 8, panY - 4, t, 0.5, 3);
  if (t % 1800 > 1500) bubble(px, 'heart', r.x + 3, r.headY);
}

// ───────── 10. 텃밭 가꾸기: 뒤뜰 밭이랑 · 팔을 뻗어 물뿌리개를 기울임 → 물줄기 · 새싹이 자람 · 나비 · 허수아비 ─────────
function garden(px, t, v) {
  const c = paletteOf(v); const k = castOf(v); t = loop(t);
  const G = outside(px, t, c, { G: 96, hy: 80 });
  px.rect(0, 52, 40, G - 52, '#f6ead6'); roof(px, -4, 44, 52, 38, c.roofC); bwin(px, 12, 62, 12, 10, false, true);
  for (let x = 44; x < W; x += 8) { px.rect(x, G - 14, 3, 14, '#f2ead8'); px.px(x + 1, G - 15, '#f2ead8'); }
  px.hl(44, W, G - 10, '#e0d6c4'); px.hl(44, W, G - 5, '#e0d6c4');
  px.rect(0, G, W, H - G, '#9a6a44');
  for (let j = 0; j < 4; j++) { const y = G + 6 + j * 11; px.rect(0, y, W, 6, '#b8845a'); px.hl(0, W, y, '#c99a6e'); px.hl(0, W, y + 6, '#7a5236'); }
  const pour = t % 3000 < 2400;
  const grow = seg(t, 600, 3600);
  // 새싹 (물 닿는 곳이 자람) · 상추
  for (let j = 0; j < 4; j++) for (let i = 0; i < 12; i++) {
    const x = 10 + i * 21 + (j % 2) * 10; const y = G + 6 + j * 11;
    const near = Math.abs(x - 136) < 22 && j < 3;
    const h = near ? Math.round(1 + grow * 4) : 2 + ((i + j) % 3);
    if (j === 3) { px.disc(x, y - 2, 3, '#6ab65a'); px.px(x - 1, y - 4, '#8ad070'); }
    else { px.vl(x, y - h, y, '#5a9a4a'); px.px(x - 1, y - h, '#7ac060'); px.px(x + 1, y - h + 1, '#7ac060'); if (h > 3) { px.px(x - 2, y - h + 1, '#8ad070'); px.px(x + 2, y - h, '#8ad070'); } }
  }
  px.vl(224, G - 30, G + 6, '#8a5a3b'); px.hl(212, 236, G - 22, '#8a5a3b'); px.rect(218, G - 26, 12, 12, '#e8584c'); px.disc(224, G - 32, 4, '#f2d8a0'); px.rect(218, G - 37, 12, 3, '#c9a24a'); px.rect(220, G - 40, 8, 3, '#c9a24a');
  const r = actor(px, t, 0, k.me, 104, G + 17, { pose: pour ? 'reachR' : 'stand', gaze: 1 });
  const [hx, hy] = r.hands[1];
  // 물뿌리개: 손이 위 손잡이를 쥠, 통은 손 아래 매달림, 부을 때 앞으로 기울어 주둥이가 내려감
  const tilt = pour ? 1 : 0;
  const cx = hx - 3; const cy = hy + 2 + (pour ? 0 : 1);
  px.line(hx - 3, hy + 2, hx, hy, '#3e8a7a'); px.line(hx, hy, hx + 3, hy + 2 + tilt, '#3e8a7a'); // 손잡이 고리
  px.rect(cx, cy, 8, 6, '#5ab0a0'); px.hl(cx, cx + 7, cy, '#7ad0c0'); px.hl(cx, cx + 7, cy + 5, '#3e8a7a'); px.rect(cx + 2, cy + 2, 4, 2, '#7ad0c0');
  const sp = pour ? [cx + 15, cy + 6] : [cx + 13, cy - 3];
  px.line(cx + 7, cy + 2, sp[0], sp[1], '#5ab0a0'); px.rect(sp[0], sp[1] - 1, 2, 3, '#4a9a8a');
  grip(px, r, 1);
  if (pour) for (let i = 0; i < 10; i++) { const q = ((t * 0.003 + i / 10) % 1); px.px(Math.round(sp[0] + 2 + q * 6 + (i % 3) - 1), Math.round(sp[1] + 1 + q * q * 28), '#9fd6f6'); }
  [[170, 60, '#ffd37a'], [80, 70, '#f6a5bd']].forEach(([x0, y0, col], i) => {
    const x = Math.round(x0 + wave(t + i * 500, 3000, 22)); const y = Math.round(y0 + wave(t + i * 300, 1400, 6));
    const f = Math.floor(t / 120 + i) % 2;
    px.px(x, y, OUT); px.rect(x - 2, y - 1 - f, 2, 2, col); px.rect(x + 1, y - 1 - f, 2, 2, col);
  });
  if (grow > 0.6) twinkles(px, t, [[126, G + 2], [140, G + 12], [150, G + 4]], '#ffffff');
}

// ───────── 11. 등산·산책: 산길을 걸어 올라 꼭대기 깃발 → 구름바다 · 새 (오른손에 등산 지팡이, 등에 배낭) ─────────
function hiking(px, t, v) {
  const c = paletteOf(v); const k = castOf(v); t = loop(t);
  skyBands(px, skyCols(c), 120);
  sun(px, 210, 30, 11, '#fff2d6', '#ffe8c0');
  birds(px, t, 4, dk(c.far, 0.35), 18);
  px.ridge([[0, 70], [40, 52], [80, 66], [130, 46], [180, 64], [220, 50], [256, 62]], mix(c.far, '#ffffff', 0.45), H);
  px.ridge([[0, 86], [50, 72], [100, 84], [150, 70], [200, 82], [256, 74]], mix(c.far, '#ffffff', 0.2), H);
  const cc = cl3(c);
  for (let i = 0; i < 6; i++) cloud(px, ((t * 0.006 + i * 54) % 330) - 44, 86 + (i % 2) * 6, 50, cc[0], cc[1], cc[2]);
  const rock = mix(c.near, '#8a7a6a', 0.4);
  px.ridge([[60, H], [120, 70], [150, 62], [176, 72], [240, H]], rock, H);
  px.ridge([[60, H], [120, 70], [134, 66], [110, H]], lt(rock, 0.15), H);
  for (let i = 0; i < 6; i++) treeAt(px, 70 + i * 30 + (i % 2) * 6, 120 + (i % 3) * 6, { ...c, leaf: '#4e7a44' }, 0.6, false, 'hk' + i);
  const path = [[100, 122], [128, 110], [112, 98], [136, 84], [144, 70]]; // 지그재그 길 (취미 띠 안에 다 들어오게 낮게)
  for (let i = 0; i < path.length - 1; i++) { px.line(path[i][0], path[i][1], path[i + 1][0], path[i + 1][1], '#e8d8b8'); px.line(path[i][0] + 1, path[i][1], path[i + 1][0] + 1, path[i + 1][1], '#e8d8b8'); }
  px.vl(150, 44, 63, '#5a4a3a'); const fw = Math.floor(t / 200) % 2;
  px.rect(151, 44, 10 + fw, 6, '#e8584c'); px.rect(151, 47, 10 - fw, 3, '#c8443a');
  // 나 (길 따라 올라감 → 꼭대기에서 지팡이를 든 채 다른 손을 흔듦)
  const q = seg(t, 0, 4200);
  const seg4 = Math.min(3, Math.floor(q * 4)); const f = q * 4 - seg4;
  const [x0, y0] = path[seg4]; const [x1, y1] = path[seg4 + 1];
  const top = q >= 1;
  const mx = top ? 140 : Math.round(lerp(x0, x1, f)); const my = top ? 70 : Math.round(lerp(y0, y1, f));
  const gz = x1 > x0 ? 1 : -1;
  // 배낭: 몸 뒤 (사람보다 먼저 그려 어깨 옆으로 보임) · 어깨끈
  px.rect(mx - (gz > 0 ? 9 : -4), my - 18, 6, 9, '#c9784e'); px.hl(mx - (gz > 0 ? 9 : -4), mx - (gz > 0 ? 4 : -9), my - 18, '#e8986a'); px.rect(mx - (gz > 0 ? 8 : -5), my - 13, 4, 2, '#a85e3a');
  const r = actor(px, t, 0, k.me, mx, my, { walk: !top, pose: top ? (Math.floor(t / 300) % 2 ? 'wave1' : 'wave2') : undefined, gaze: top ? 0 : gz });
  // 지팡이: 걸을 땐 오른손에서 앞쪽 땅까지, 꼭대기에선 왼손에 세워 짚음
  const hi = top ? 0 : 1; const [hx, hy] = r.hands[hi];
  const foot = top ? [hx - 1, my] : [hx + 3 * gz, my];
  px.line(hx, hy - 2, foot[0], foot[1], '#6a4a2a'); px.px(hx, hy - 3, '#e8584c');
  // 배낭 어깨끈 (몸 앞으로 보이는 두 줄)
  px.vl(r.x - 3, r.headY + 15, r.headY + 18, '#a85e3a'); px.vl(r.x + 3, r.headY + 15, r.headY + 18, '#a85e3a');
  grip(px, r, hi);
  if (top) { bubble(px, 'star', r.x + 3, r.headY); twinkles(px, t, [[128, 52], [170, 48], [160, 36]]); }
}

// ───────── 12. 여행: 공항 창 너머 비행기가 뜸 · 왼손으로 캐리어 손잡이를 쥐고 끌며 걸음 · 출발 안내판 ─────────
function travel(px, t, v) {
  const c = paletteOf(v); const k = castOf(v); t = loop(t);
  const G = 112;
  skyBands(px, skyCols(c), 84);
  sun(px, 60, 40, 10, '#fff2d6', '#ffe8c0');
  const cc = cl3(c); cloud(px, ((t * 0.004) % 330) - 44, 14, 40, cc[0], cc[1], cc[2]);
  px.rect(0, 74, W, 10, mix(c.ground, '#9a9aa8', 0.4)); for (let x = 0; x < W; x += 18) px.rect(x, 79, 9, 1, '#ffffff');
  const q = seg(t, 600, 4200);
  const ax = Math.round(lerp(-30, 300, q)); const ay = Math.round(76 - Math.max(0, q - 0.35) * 70);
  if (q > 0 && q < 1) {
    px.rect(ax, ay - 5, 28, 5, '#f6f6f6'); px.rect(ax + 24, ay - 4, 6, 3, '#f6f6f6'); px.px(ax + 29, ay - 3, '#c8c8d0');
    px.rect(ax, ay - 11, 5, 6, '#e8584c'); px.rect(ax + 10, ay - 3, 10, 2, '#c8c8d0');
    for (let i = 0; i < 5; i++) px.px(ax + 8 + i * 3, ay - 4, '#6aa0d0');
    if (q > 0.35) px.alpha(0.5, () => px.line(ax - 2, ay - 2, ax - 30, ay + 14, '#ffffff'));
  }
  for (let x = 0; x < W; x += 64) { px.rect(x, 0, 4, 86, '#5a6a7a'); px.rect(x + 1, 0, 1, 86, '#8a9aaa'); }
  px.rect(0, 84, W, 4, '#5a6a7a');
  px.bands(88, H, ['#e8e2da', '#d8d0c6']); for (let x = 0; x < W; x += 20) px.vl(x, 88, H, '#cfc6ba');
  px.rect(176, 90, 64, 20, '#2a2a34'); px.rect(178, 92, 60, 4, '#ffd37a');
  for (let i = 0; i < 3; i++) { px.rect(180, 98 + i * 4, 20, 2, '#f6f0e0'); px.rect(206, 98 + i * 4, 10, 2, i === Math.floor(t / 800) % 3 ? '#6ad0a0' : '#8a8a9a'); px.rect(222, 98 + i * 4, 14, 2, '#f6f0e0'); }
  // 나 (오른쪽으로 걸음) · 캐리어 (바퀴가 바닥에 닿고, 손잡이 막대 끝을 왼손이 쥠) · 다른 여행객
  const feet = G + 20;
  const mx = 30 + ((t * 0.02) % 120);
  const r = actor(px, t, 0, k.me, Math.round(mx), feet, { walk: true, gaze: 1 });
  const [hx, hy] = r.hands[0];
  const sx = hx - 15; const sTop = feet - 12;
  px.line(hx, hy, sx + 8, sTop, '#4a4a56'); px.line(hx - 1, hy, sx + 7, sTop, '#6a6a78'); // 손잡이 막대
  px.rect(sx, sTop, 10, 11, '#4a8ad0'); px.hl(sx, sx + 9, sTop, '#6aa8e8'); px.vl(sx + 3, sTop + 2, sTop + 10, '#3a6aa8'); px.vl(sx + 7, sTop + 2, sTop + 10, '#3a6aa8'); px.rect(sx + 4, sTop + 4, 3, 3, '#ffd37a');
  px.disc(sx + 2, feet - 1, 1, OUT); px.disc(sx + 8, feet - 1, 1, OUT);
  grip(px, r, 0);
  actor(px, t, 2, extra(3, { age: 40 }), Math.round(230 - ((t * 0.015) % 80)), G + 16, { walk: true, gaze: -1 });
  if (q > 0.35 && q < 0.8) bubble(px, 'heart', r.x + 3, r.headY);
}

// ───────── 13. 그림 그리기: 작업실 · 이젤 캔버스에 풍경이 채워짐 · 왼손에 팔레트, 오른팔을 뻗어 붓 끝이 캔버스에 닿음 ─────────
function art(px, t, v) {
  const c = paletteOf(v); const k = castOf(v); t = loop(t);
  const G = inside(px, t, c, { wall: '#f6efe2', floor: '#c8b090', paper: 'dot', win: [[20, 14, 44, 40]], curtain: '#f2e6d0' });
  frame(px, 82, 22, 16, 12, 0); frame(px, 104, 26, 12, 10, 2);
  [['#e8584c', 40], ['#4a8ad0', 60], ['#f2c84a', 200], ['#7ab65a', 220]].forEach(([col, x]) => px.alpha(0.6, () => px.disc(x, G + 10, 2, col)));
  [['#e8584c', 210], ['#4a8ad0', 218], ['#f2c84a', 226], ['#7ab65a', 234]].forEach(([col, x]) => { px.rect(x, G - 8, 6, 8, col); px.rect(x + 1, G - 10, 4, 2, '#3a3440'); });
  px.rect(204, G - 2, 40, 2, '#8a6244');
  // 나 → 붓 끝 위치에 맞춰 이젤 (캔버스 왼쪽 아래 1/3 쯤에 붓이 닿게)
  const r = actor(px, t, 0, k.me, 112, G + 12, { pose: 'holdL+reachR', gaze: 1 });
  const [hx, hy] = r.hands[1];
  const ex = hx + 14; const ey = hy - 26;
  px.line(ex - 4, G + 12, ex + 12, ey, '#8a5a3b'); px.line(ex + 36, G + 12, ex + 20, ey, '#8a5a3b'); px.line(ex + 16, G + 12, ex + 16, ey + 10, '#7a4a2a');
  px.rect(ex - 2, ey + 40, 36, 2, '#8a5a3b');
  px.rect(ex, ey + 4, 32, 36, '#fffdf6'); px.rect(ex - 1, ey + 3, 34, 1, '#d8cfc2'); px.vl(ex - 1, ey + 4, ey + 39, '#e8e0d2');
  const p = seg(t, 200, 4600);
  if (p > 0.05) px.bands(ey + 4, ey + 4 + Math.round(20 * Math.min(1, p * 3)), ['#ffb59a', '#ffe0c8'], ex, 32);
  if (p > 0.3) px.disc(ex + 22, ey + 14, 4, '#fff2d6');
  if (p > 0.45) px.ridge([[ex, ey + 26], [ex + 10, ey + 18], [ex + 18, ey + 24], [ex + 26, ey + 16], [ex + 32, ey + 22]], '#9a7ab0', ey + 30);
  if (p > 0.65) px.rect(ex, ey + 28, 32, 12, '#8ac46e');
  if (p > 0.8) { px.vl(ex + 8, ey + 22, ey + 30, '#6a4a34'); px.disc(ex + 8, ey + 21, 3, '#5a9a4a'); }
  // 붓: 손에서 캔버스까지, 칠할 때 끝이 위아래로 (물감 색이 바뀜)
  const sw = Math.round(wave(t, 600, 4));
  const tipX = ex + 3; const tipY = hy - 3 + sw;
  const paint = ['#e8584c', '#9a7ab0', '#8ac46e'][Math.floor(t / 900) % 3];
  px.line(hx - 2, hy + 1, tipX - 2, tipY, '#8a5a3b'); px.rect(tipX - 2, tipY - 1, 3, 2, paint);
  if (p < 1) px.rect(tipX, tipY - 1, 2, 3, paint);
  // 팔레트: 왼손이 엄지 구멍을 쥠 (물감 네 점)
  const [px0, py0] = r.hands[0];
  px.disc(px0 - 3, py0 + 1, 5, '#d8a86a'); px.disc(px0 - 3, py0 + 1, 4, '#e8bc80');
  px.px(px0 - 6, py0, '#e8584c'); px.px(px0 - 4, py0 - 2, '#4a8ad0'); px.px(px0 - 6, py0 + 3, '#f2c84a'); px.px(px0 - 2, py0 + 4, '#7ab65a');
  grip(px, r, 0); grip(px, r, 1);
  px.rect(r.x - 4, r.headY - 2, 9, 2, '#c9544a'); px.px(r.x + 1, r.headY - 3, '#c9544a'); // 베레모
  if (p >= 1) { bubble(px, 'heart', r.x + 3, r.headY - 4); twinkles(px, t, [[ex + 4, ey], [ex + 30, ey + 2]]); }
}

// ───────── 14. 노래방: 네온 방 · 가사 화면(막대) · 미러볼 · 왼손 마이크를 입 앞에, 박자마다 오른손을 듦 · 친구 탬버린 ─────────
function karaoke(px, t, v) {
  const k = castOf(v); t = loop(t);
  const G = 110;
  px.bands(0, G, ['#2a1a40', '#3a2256', '#4a2a66']);
  px.rect(0, 10, W, 2, '#ff7eb6'); px.rect(0, 40, W, 1, '#7ad6ff');
  for (let i = 0; i < 14; i++) { const R = rng('ks' + i); px.px(Math.floor(R() * W), 14 + Math.floor(R() * 24), Math.floor(t / 300 + i) % 3 ? '#ffd37a' : '#ffffff'); }
  px.rect(60, 18, 136, 66, '#141420'); px.rect(62, 20, 132, 62, '#2a4a8a');
  px.bands(20, 82, ['#2a4a8a', '#5a7ac8', '#e8a0c0'], 62, 132);
  px.disc(170, 40, 8, '#fff2d6'); px.ridge([[62, 70], [100, 58], [140, 66], [194, 56]], '#3a3a7a', 82);
  const pr = (t % 3000) / 3000;
  [[74, 64, 108], [84, 72, 88]].forEach(([x, y, w], i) => { px.rect(x, y, w, 3, '#ffffff'); px.rect(x, y, Math.round(w * Math.min(1, Math.max(0, pr * 2 - i))), 3, '#ffd37a'); });
  px.vl(30, 0, 8, '#aaaaaa'); px.disc(30, 14, 5, '#c8c8d8');
  for (let i = 0; i < 8; i++) { const a = t / 700 + i * 0.8; px.px(Math.round(30 + Math.cos(a) * (30 + i * 12)), Math.round(50 + Math.sin(a) * 20), ['#ff7eb6', '#7ad6ff', '#ffd37a'][i % 3]); }
  px.rect(0, G - 6, W, H - G + 6, '#3a2a4a'); px.rect(0, G + 8, W, 3, '#5a3a6a');
  px.rect(150, G - 4, 60, 6, '#8a6a9a'); px.rect(160, G - 10, 5, 6, '#ffd37a'); px.rect(172, G - 9, 5, 5, '#7ad6ff'); px.rect(161, G - 11, 3, 1, '#ffffff');
  const up = Math.floor(t / 450) % 2;
  px.alpha(0.2, () => px.disc(112, G + 4, 18, '#ff7eb6'));
  const r = actor(px, t, 0, k.me, 112, G + 24, { pose: up ? 'holdL+wave1' : 'holdL', gaze: 1, bob: -Math.abs(Math.round(wave(t, 900, 2))) });
  // 마이크: 손이 손잡이를 쥐고, 머리(그물)는 손 위 = 턱 앞 · 선
  const [mx, my] = r.hands[0];
  px.rect(mx - 1, my - 4, 2, 5, '#2a2a34'); px.disc(mx, my - 5, 2, '#a8a8b8'); px.px(mx - 1, my - 6, '#e0e0ea');
  px.alpha(0.7, () => px.line(mx, my + 1, mx - 6, G + 24, '#1c1426'));
  grip(px, r, 0);
  notes(px, r.x + 4, r.headY - 2, t, 4, ['#ffd37a', '#7ad6ff', '#ff7eb6']);
  const fa = extra(5, { age: Math.max(15, v.age ?? 25) }); const fb = extra(6, { age: Math.max(15, v.age ?? 25) });
  const beat = Math.floor(t / 220) % 2;
  const ra = actor(px, t, 1, fa, 186, G + 20, { pose: beat ? 'reachL+holdR' : 'holdR', gaze: -1 });
  // 탬버린: 친구 오른손(몸 앞)에 쥐고 흔듦 (쇠방울 반짝)
  const [tx, ty] = ra.hands[1];
  px.ring(tx, ty - 3 + beat, 4, '#e8b030', 40); px.ring(tx, ty - 3 + beat, 3, '#c89020', 40);
  [[-3, -5], [3, -5], [-3, -1], [3, -1]].forEach(([dx, dy]) => px.px(tx + dx, ty + dy + beat, beat ? '#ffffff' : '#d8d8e0'));
  grip(px, ra, 1);
  actor(px, t, 2, fb, 222, G + 20, { pose: Math.floor(t / 300) % 2 ? 'up' : 'clap1', gaze: -1 });
  if (Math.floor(t / 1500) % 2) bubble(px, 'heart', ra.x + 3, ra.headY);
}

// ───────── 15. 서예: 한지 창 방 · 낮은 상 앞에 앉아 오른손으로 붓을 세워 쥠 → 화선지에 획이 하나씩 · 먹 · 벼루 ─────────
function calli(px, t, v) {
  const k = castOf(v); t = loop(t);
  const G = 108;
  px.rect(0, 0, W, G, '#efe4cc');
  px.rect(150, 10, 90, 62, '#7a5236'); px.rect(153, 13, 84, 56, '#fbf6e8');
  for (let x = 153; x < 237; x += 12) px.vl(x, 13, 68, '#a07a54'); for (let y = 13; y < 69; y += 11) px.hl(153, 236, y, '#a07a54');
  px.alpha(0.18, () => { for (let j = 0; j < 40; j++) px.rect(150 - j * 1.2, 72 + j, 90, 1, '#fff6d8'); });
  px.rect(40, 10, 26, 56, '#e8dcc4'); px.rect(38, 8, 30, 3, '#5a3a26'); px.rect(38, 66, 30, 3, '#5a3a26');
  px.vl(46, 16, 40, '#2a2420'); px.hl(44, 49, 22, '#2a2420'); px.vl(56, 18, 34, '#2a2420'); px.hl(53, 59, 28, '#2a2420');
  px.line(44, 56, 60, 46, '#5a3a26'); [[48, 52], [54, 49], [58, 47]].forEach(([x, y]) => bloom(px, x, y, '#f29ab0'));
  px.rect(58, 58, 4, 4, '#c8443a');
  px.rect(0, G, W, H - G, '#d8b884'); for (let y = G + 3; y < H; y += 5) px.hl(0, W, y, '#c8a874'); px.hl(0, W, G, '#a8885a');
  // 방석 · 나 (상 뒤에 앉음) → 상이 무릎 아래를 가림
  px.rect(98, G - 2, 28, 4, '#8a3a4a'); px.hl(98, 125, G - 2, '#a85a6a');
  const write = Math.floor(t / 250) % 2;
  const r = actor(px, t, 0, k.me, 112, G, { pose: 'sit+holdR', gaze: 0, noShadow: true });
  const [hx, hy] = r.hands[1];
  const tt = hy + 4; // 상 윗면
  px.rect(78, tt, 74, 3, '#6a3a26'); px.hl(78, 151, tt, '#8a5a3a'); px.rect(78, tt + 3, 74, 3, '#4a2a1a'); px.rect(82, tt + 6, 4, G + 6 - tt - 6, '#4a2a1a'); px.rect(144, tt + 6, 4, G + 6 - tt - 6, '#4a2a1a');
  px.rect(90, tt - 1, 46, 1, '#fffdf4'); px.hl(90, 135, tt - 1, '#ffffff');
  px.rect(138, tt - 3, 11, 3, '#2a2a2e'); px.rect(140, tt - 2, 5, 1, '#141418'); px.rect(146, tt - 6, 2, 4, '#1c1c20');
  // 붓: 손에 세워 쥐고, 털 끝이 화선지에 닿음 (쓸 때 좌우로 조금)
  const bx = hx + (write ? 1 : 0);
  px.vl(bx, hy - 4, hy + 1, '#8a5a3b'); px.px(bx, hy - 5, '#c8443a'); px.rect(bx, hy + 2, 1, tt - 2 - hy, '#d8d0c0'); px.px(bx, tt - 2, '#1c1820');
  grip(px, r, 1);
  steam(px, 142, tt - 4, t, 0.3, 2);
  // 화선지 위 글씨 (위에서 본 것처럼 크게: 오른쪽 아래 확대 칸)
  const zx = 182; const zy = 76;
  px.rect(zx - 2, zy - 2, 60, 30, '#a07a54'); px.rect(zx, zy, 56, 26, '#fffdf4');
  const p = seg(t, 400, 4600);
  const strokes = [[[zx + 8, zy + 6], [zx + 8, zy + 20]], [[zx + 4, zy + 10], [zx + 14, zy + 10]], [[zx + 22, zy + 5], [zx + 30, zy + 21]], [[zx + 30, zy + 5], [zx + 22, zy + 21]], [[zx + 40, zy + 7], [zx + 50, zy + 7]], [[zx + 45, zy + 7], [zx + 45, zy + 21]], [[zx + 40, zy + 21], [zx + 51, zy + 21]]];
  strokes.forEach(([[x1, y1], [x2, y2]], i) => {
    const q = Math.min(1, Math.max(0, p * strokes.length - i));
    if (q <= 0) return;
    const xe = lerp(x1, x2, q); const ye = lerp(y1, y2, q);
    px.line(x1, y1, xe, ye, '#1c1820'); px.line(x1 + 1, y1, xe + 1, ye, '#1c1820'); px.px(x1 - 1, y1, '#3a3438');
  });
  if (p >= 1) px.rect(zx + 48, zy + 14, 5, 5, '#c8443a');
}

// ───────── 16. 헬스: 체육관 · 거울 · 아령 선반 · 두 손으로 바벨 봉을 쥐고 컬 (허리 ↔ 가슴) · 땀 · 친구 박수 ─────────
function gym(px, t, v) {
  const k = castOf(v); t = loop(t);
  const G = 110;
  px.rect(0, 0, W, G, '#d8dce4'); px.rect(0, 0, W, 6, '#a8b0bc');
  // 거울 (취미 띠에 거울 속 내가 다 보이게 조금 낮게)
  px.rect(20, 30, 120, 58, '#8a9aaa'); px.rect(22, 32, 116, 54, '#cfe0ea');
  for (let i = 0; i < 4; i++) px.alpha(0.5, () => px.line(30 + i * 28, 84, 48 + i * 28, 34, '#ffffff'));
  clock(px, 160, 40, t);
  px.rect(178, 34, 24, 32, '#e8584c'); px.rect(181, 37, 18, 26, '#2a2a34'); px.rect(184, 42, 12, 3, '#ffd37a'); px.rect(186, 48, 8, 10, '#f2c9a0');
  px.rect(210, G - 30, 40, 3, '#3a3a44'); px.rect(210, G - 16, 40, 3, '#3a3a44'); px.rect(212, G - 30, 2, 30, '#3a3a44'); px.rect(246, G - 30, 2, 30, '#3a3a44');
  for (let i = 0; i < 4; i++) { px.rect(214 + i * 8, G - 35, 2, 5, '#2a2a30'); px.rect(219 + i * 8, G - 35, 2, 5, '#2a2a30'); px.hl(215 + i * 8, 219 + i * 8, G - 33, '#8a8a92'); px.rect(214 + i * 8, G - 21, 6, 5, ['#e8584c', '#4a8ad0', '#f2c84a', '#7ab65a'][i]); }
  px.rect(0, G, W, H - G, '#3a3a44'); for (let x = 0; x < W; x += 24) px.vl(x, G, H, '#2a2a34'); px.hl(0, W, G, '#5a5a66');
  // 바벨: 두 손 높이에 봉 (내림 = 허리 · 듦 = 가슴), 원판은 양끝 - 팔이 짧은 픽셀 사람이라 머리 위로 들면 봉이 얼굴을 가려서 컬로
  const ph = Math.floor(t / 900) % 2; // 0.9초마다 들고 · 내림
  const pose = ph ? 'hold' : 'stand';
  const bar = (r) => {
    const y = Math.round((r.hands[0][1] + r.hands[1][1]) / 2);
    px.rect(r.x - 26, y, 53, 2, '#8a8a92'); px.hl(r.x - 26, r.x + 26, y, '#c8c8d0');
    [-24, 19].forEach((dx) => { px.rect(r.x + dx, y - 6, 6, 14, '#2a2a30'); px.rect(r.x + dx + 1, y - 5, 1, 12, '#5a5a66'); });
    grip(px, r, 0); grip(px, r, 1);
  };
  // 거울 속 나 (흐리게)
  px.alpha(0.35, () => { const rm = actor(px, t, 0, k.me, 80, 84, { pose, gaze: 0, noShadow: true }); bar(rm); });
  const r = actor(px, t, 0, k.me, 128, G + 22, { pose, gaze: 0, face: ph ? 'closed' : undefined });
  bar(r);
  if (ph && t % 900 > 300) bubble(px, 'sweat', r.x + 7, r.headY);
  px.alpha(0.25, () => px.rect(r.x - 30, G + 23, 61, 2, '#000000'));
  const fr = actor(px, t, 1, extra(1, { age: Math.max(18, v.age ?? 25) }), 186, G + 20, { pose: Math.floor(t / 250) % 2 ? 'clap1' : 'stand', gaze: -1 });
  if (ph && t % 900 > 500) bubble(px, 'bang', fr.x + 3, fr.headY);
}

const HOBBIES = { sport, music, dance, screen, sns, games, reading, fishing, cooking, garden, hiking, travel, art, karaoke, calli, gym };

// 장면 하나: v.arg = 취미 코드 (모르는 코드는 산책)
export function hobby(px, t, v) {
  const fn = HOBBIES[v.arg] || hiking;
  fn(px, t, v);
}

export const HOBBY_CODES = Object.keys(HOBBIES);

// 삶 화면 취미 띠: 장면(256 × 144)에서 세로 HOBBY_BAND 칸만 잘라 보여 줌, 장면마다 잘라 낼 윗줄 (사람 · 소품 · 움직임이 다 들어오게)
export const HOBBY_BAND = 84;
export const HOBBY_FOCUS = {
  sport: 56, music: 46, dance: 58, screen: 40, sns: 38, games: 38, reading: 36, fishing: 44,
  cooking: 40, garden: 48, hiking: 40, travel: 54, art: 48, karaoke: 58, calli: 34, gym: 54,
};
