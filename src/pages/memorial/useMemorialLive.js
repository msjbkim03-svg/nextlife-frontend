import { useEffect } from "react";
import { Client } from "@stomp/stompjs";

// 인생 전시회 꽃 알림 실시간 듣기 (웹소켓, 채팅과 같은 서버 주소 /ws)
//   듣기 /topic/memorial/{인생 번호} → { lifeId, tributeCount, action: "give", giver }
//     giver = 꽃 준 사람이 지금 하고 있는 인생의 캐릭터 모습 { gender, age, hair, top, hat } (없으면 null)
//   누가(나든 다른 사람이든) 꽃을 남기면 서버가 바로 보내 줌
//   → room.tributeCount 만 새 숫자로 바꿈 → 꽃밭(MemorialGarden)이 숫자 차이를 보고 방문객 애니메이션을 보여 줌
// 컴퓨터 생각 순서
//   1. 전시 화면이 열리면 웹소켓 연결 (끊기면 3초 뒤 다시 연결)
//   2. 연결되면 이 전시 주소를 구독 (로그인 안 해도 들을 수 있음)
//   3. 알림이 오면 → 지금 보고 있는 전시가 맞는지 확인
//      → 꽃을 준 거면 givers[새 꽃 수] = 꽃 준 사람 모습 (꽃밭에 그 캐릭터가 걸어옴)
//      → 꽃 수만 바꿈 (내 꽃 여부 myCandle 은 그대로)
//   4. 화면을 떠나거나 다른 전시로 가면 연결 끊기
// 예: useMemorialLive(lifeId, setRoom, setGivers);
// 웹소켓 주소: VITE_WS_URL 이 있으면 그것, 없으면 API 주소(VITE_API_URL)의 http → ws + /ws (PlayPage 와 같은 방식)
// → 로컬에서 VITE_API_URL=http://localhost:8080 만 적어도 채팅이 배포 서버가 아니라 로컬 서버로 감
const WS_URL = import.meta.env.VITE_WS_URL || (import.meta.env.VITE_API_URL || "https://dev1.nextlife.now").replace(/^http/, "ws") + "/ws";

function useMemorialLive(lifeId, setRoom, setGivers) {
  useEffect(() => {
    const id = Number(lifeId);
    if (!Number.isInteger(id) || id <= 0) return undefined;

    const stomp = new Client({
      brokerURL: WS_URL,
      reconnectDelay: 3000,
      onConnect: () => {
        stomp.subscribe(`/topic/memorial/${id}`, (frame) => {
          let data;
          try {
            data = JSON.parse(frame.body);
          } catch {
            return; // 모양이 이상한 알림은 무시
          }
          const count = Number(data?.tributeCount);
          if (Number(data?.lifeId) !== id || !Number.isFinite(count) || count < 0) return;
          if (data.action === "give" && setGivers) {
            setGivers((g) => ({ ...g, [count]: data.giver ?? null }));
          }
          setRoom((prev) => (prev && Number(prev.lifeId) === id && prev.tributeCount !== count
            ? { ...prev, tributeCount: count }
            : prev));
        });
      },
    });
    stomp.activate();
    return () => { stomp.deactivate(); };
  }, [lifeId, setRoom, setGivers]);
}

export default useMemorialLive;
