// 인생 전시회가 팀원 엔딩 영상(C22)의 장면을 끌어다 쓰는 함수들
// plan = buildFilm(result, 재료) 결과 (MemorialRoomPage 가 한 번만 만들어서 넘겨 줌)

// 장면 그림에 그 생에 입은 옷 입히기
export function withWear(v, wear) {
  return wear ? { ...v, costume: wear } : v;
}

// 장면 이름표 (전시실 명판에 씀, 엔딩 크레딧 · 결과 화면과 같은 이름)
const SCENE_LABEL = {
  born: "탄생", school: "입학", univ: "대학", grad: "졸업", date: "청혼", wedding: "결혼", newborn: "아이", hosp: "병원",
  loss: "이별", fly: "이주", flee: "피란", rain: "시련", news: "역사", home: "내 집", award: "경사", party: "은퇴",
  prison: "수감", work: "일", village: "그해", last: "마지막",
};

// 그해 행복(0~100) → 내용 문장 끝 (덧붙일 문장이 없는 장면에 씀)
function moodLine(h) {
  if (h == null) return "";
  if (h >= 75) return " 아주 행복했던 해였다.";
  if (h >= 55) return " 웃을 일이 많았던 해였다.";
  if (h >= 35) return " 그럭저럭 하루하루를 보낸 해였다.";
  if (h >= 20) return " 마음이 무거웠던 해였다.";
  return " 버티는 것만으로도 벅찼던 해였다.";
}

// 내용 한 줄: 영상 순서표가 붙여 둔 두 번째 줄이 있으면 그것, 없으면 '○○년, ○○세. + 그해 기분'
function subOf(sub, age, year, y) {
  return sub || `${year}년, ${age}세.${moodLine(y?.happiness)}`;
}

// 전시 작품 목록 (= 스토리 장면) + 마지막 작품(작별 장면)
//   plan 이 있으면: 영상 장면(태어남 · 큰 사건 · 마지막) 하나하나가 작품 한 점
//   plan 이 없으면: 인생 기록 글만으로 (그림 없이 글자 작품)
// 작품 하나: { age, year, text(제목), sub(내용 한 줄), label(장면 이름표), v(그림) }
// 결과: { works: [...], farewell: v 또는 null }
export function exhibitWorks(plan, wear, room, result) {
  const works = [];
  let farewell = null;

  // 나이 → 그해 기록 (빨리 찾으려고 한 번만 만들어 둠)
  const byAge = {};
  (result?.years ?? []).forEach((y) => { byAge[y.age] = y; });
  const yearOf = (age) => byAge[age] || byAge[age - 1] || null; // 그해 기록이 없으면 한 해 전

  if (plan) {
    plan.seg.filter((x) => x.v).forEach((x) => {
      if (x.kind === "funeral") { farewell = withWear(x.v, wear); return; } // 작별 장면은 '마지막 작품'으로 따로
      let age = plan.age;
      let text = "";
      let sub = null;
      if (x.kind === "title") {
        age = 0;
        text = `${room.birthYear}년, ${room.birthCountryName}에서 태어났다.`;
        sub = x.f?.t && x.f.t !== text ? x.f.t : null; // '아버지는 … 어머니는 …' 집 소개 줄
      } else if (x.kind === "moment") {
        age = x.f.a;
        text = x.f.t;
        sub = x.f.sub || null; // 영상 순서표가 붙여 둔 두 번째 줄 ('그 뒤로 31년, 이 일이 …')
      } else if (x.kind === "death") {
        text = plan.died;
        sub = `${room.deathYear}년, ${room.deathAge}세의 마지막 장면.`;
      }
      const year = room.birthYear + age;
      works.push({ age, year, text, sub: subOf(sub, age, year, yearOf(age)), label: SCENE_LABEL[x.v.scene] || null, v: withWear(x.v, wear) });
    });
  } else {
    const born = { age: 0, text: `${room.birthYear}년, ${room.birthCountryName}에서 태어났다.` };
    [born, ...room.events].forEach((e) => {
      const year = room.birthYear + e.age;
      works.push({ age: e.age, year, text: e.text, sub: subOf(null, e.age, year, yearOf(e.age)), label: null, v: null });
    });
  }
  return { works, farewell };
}
