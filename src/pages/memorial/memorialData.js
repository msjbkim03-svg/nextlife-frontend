// 인생 전시회 공통 데이터·함수 (전시 목록 · 전시실 · 스토리가 같이 씀)
// 끝난 인생 하나 = 회고전 하나.  서버 API 이름(/api/memorials)은 그대로 씀
//   추모관 열기 → 전시 열기 / 촛불 → 🌼 국화 / 방명록 → 관람객 방명록
//   사진첩 → 스토리 / 영상 → 상영관 / 마지막 순간 → 마지막 작품

// 관람객 방명록 자주 쓰는 말 (누르면 입력칸에 들어감)
export const QUICK = ["전시 잘 보고 갑니다", "편히 쉬세요", "멋진 삶이었어요", "오래 기억할게요", "고마웠어요"];

// 스토리 장면 하나가 보이는 시간 (ms) — 지나면 다음 장면으로
export const SLIDE_MS = 7000; // 제목 + 내용을 읽을 시간이 있게 7초

// 서버 응답에서 비어 있을 수 있는 목록은 빈 값으로 채우기 (.length · .map 에러 막기)
export function toRoom(d) {
  return {
    ...d,
    happiness: d.happiness ?? [],
    leftThings: d.leftThings ?? [],
    events: d.events ?? [],
    photos: d.photos ?? [],
    comments: d.comments ?? [],
    last: d.last ?? {},
  };
}

// 나이 → 묶음 이름 (예전 사진첩 화면이 씀, 지금은 안 씀)
export function groupName(age) {
  if (age < 13) return "어린 시절";
  if (age < 20) return "10대";
  return `${Math.floor(age / 10) * 10}대`;
}

// 묶음 이름 → 연도 범위 (예: 2026 – 2038)
export function groupRange(name, birthYear, deathYear) {
  let from, to;
  if (name === "어린 시절") { from = 0; to = 12; }
  else if (name === "10대") { from = 13; to = 19; }
  else { from = parseInt(name, 10); to = from + 9; }
  return `${birthYear + from} – ${Math.min(birthYear + to, deathYear)}`;
}

// 받침 보고 '이' / '가' 고르기 (한글 아니면 영어 모음으로 끝날 때만 '가')
function iga(word) {
  const c = word.charAt(word.length - 1);
  if (c >= "가" && c <= "힣") return (c.charCodeAt(0) - 0xac00) % 28 === 0 ? "가" : "이";
  return /[aeiouy]/i.test(c) ? "가" : "이";
}

// 자녀·손주 수 말 (1 → 한 명, 그 밖 → N명)
const count = (n) => (n === 1 ? "한 명" : `${n}명`);

// 마지막 작품의 작별 문장 (누가 곁에서 작별했는지)
// family = 엔딩 영상 재료의 가족 줄 (film.film.life.family, 떠난 나이 기준)
// 예: "배우자 William, 자녀 한 명, 손주 4명, 형제자매들이 마지막 인사를 건넸습니다."
export function funeralText(family) {
  const rows = family ?? [];
  const find = (role) => rows.find((r) => r.role === role);
  const who = [];

  // 부모님 (일찍 떠났다면 아직 살아 계신 분)
  const mom = find("어머니")?.alive;
  const dad = find("아버지")?.alive;
  if (mom && dad) who.push("부모님");
  else if (mom) who.push("어머니");
  else if (dad) who.push("아버지");

  const spouse = find("배우자");
  if (spouse) who.push(spouse.name ? `배우자 ${spouse.name}` : "배우자");

  const kids = rows.filter((r) => r.role === "아들" || r.role === "딸").length;
  if (kids > 0) who.push(`자녀 ${count(kids)}`);

  const grand = parseInt(/^(\d+)명/.exec(find("손주")?.info ?? "")?.[1], 10);
  if (grand > 0) who.push(`손주 ${count(grand)}`);

  // 형제자매: 줄이 있고(사이 말이 있으면 있다는 뜻) 95세 미만 한 명이라도 있으면
  const sib = find("형제자매");
  if (sib?.bond && sib.info && sib.info !== "없음") {
    const ages = (sib.info.match(/(\d+)세/g) ?? []).map((a) => parseInt(a, 10));
    if (ages.length === 0 || ages.some((a) => a < 95)) who.push("형제자매들");
  }

  // 친구: 곁에 남은 사람이 있을 때만
  const fr = find("친구");
  if (fr?.alive && fr.info) {
    const m = /^곁에 남은 오랜 친구 (한 명|\d+명)/.exec(fr.info);
    if (m) who.push(`오랜 친구 ${m[1]}`);
    else who.push(fr.info.includes(",") ? "오랜 친구들" : "오랜 친구 한 명");
  }

  if (who.length === 0) return { title: "조용히 마지막 장면을 맞았습니다.", people: "곁에서 작별을 고한 사람은 없었습니다." };
  const last = who[who.length - 1];
  return {
    title: "가까운 사람들 곁에서 마지막 장면을 맞았습니다.",
    people: `${who.join(", ")}${iga(last)} 마지막 인사를 건넸습니다.`,
  };
}
