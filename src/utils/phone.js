// 전화번호 모양 바꾸기 (회원가입 · 마이페이지 · 개인정보 수정이 같이 씀)
// 숫자만 남기고 010-1234-5678 모양으로 하이픈을 넣어 줌
//   '01012345678' → '010-1234-5678'
//   '0101234'     → '010-1234'      (입력 중간에도 자연스럽게)
//   '0111234567'  → '011-123-4567'  (12/21: 010 이 아닌 10자리 옛 번호는 3-3-4)
export function formatPhone(value) {
  const d = (value || "").replace(/[^0-9]/g, "").slice(0, 11);
  if (d.length < 4) return d;
  if (d.length < 8) return d.slice(0, 3) + "-" + d.slice(3);
  if (d.length === 10 && !d.startsWith("010")) return d.slice(0, 3) + "-" + d.slice(3, 6) + "-" + d.slice(6);
  return d.slice(0, 3) + "-" + d.slice(3, 7) + "-" + d.slice(7);
}
