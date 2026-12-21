// 관리자 화면 공통 도구
// 서버가 보낸 에러 문구 꺼내기 (400·404 는 문자열로 옴, 없으면 기본 문구)
export function errMsg(err, fallback) {
  const m = err.response?.data;
  return typeof m === 'string' && m ? m : fallback;
}

// 새 이벤트 기본값 (서버 등록 기본값과 같게) - EventForm 에서 옮겨 옴 (컴포넌트 파일은 컴포넌트만 내보내기)
export const EMPTY_EVENT = {
  eventId: '', eventType: 'LIFE', templateId: '', varValue: '', title: '', baseText: '',
  histEventId: '', histTypeCode: '', intensity: '',
  minAge: '', maxAge: '', gender: '', minWealth: '', maxWealth: '',
  requiredExpId: '', excludedExpId: '', isOnce: 'N',
  effectScale: '1', probability: '', effWealthRate: '',
  isChoice: 'N', aiNarrate: 'N', isReviewed: 'Y',
};

// 정지 끝나는 때 안내 (회원 관리 · 신고 관리 · 정지 창이 같이 씀)
// '영구' → "영구 정지", '2026-12-28 14:00' → "2026-12-28 14:00까지"
export const banText = (until) => (until === "영구" ? "영구 정지" : `${until}까지`);
