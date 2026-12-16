// 예전 '마지막 순간' 탭 자리 (인생 전시회로 바뀌면서 탭이 없어짐, 12/16)
// App.jsx 의 하위 주소(/memorial/:lifeId/...)가 아직 이 파일을 불러서 남겨 둠
// 전시실(MemorialRoomPage)이 한 화면에 다 보여 주므로 여기서는 아무것도 그리지 않음
// App.jsx 에서 하위 Route 를 지울 때 이 파일도 같이 지우면 됨
function MemorialLastTab() {
  return null;
}

export default MemorialLastTab;
