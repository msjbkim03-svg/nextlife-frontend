import Figure from "../../engine/village/Figure";
import { lookOf } from "../../engine/village/costumeData";
import s from "./MemorialRoom.module.css";

// 책 표지 그림 (동그란 창 안의 주인공) - 책 표지 카드 · 도서관 목록 책이 같이 씀
// 마을 캐릭터 그림(Figure)을 세상을 떠난 나이의 모습 + 그 생에 입은 코스튬(C21)으로
// 예: <MemorialPortrait gender="F" age={82} costume={{ hair: "HAIR_02", top: null, hat: null }} />
// showRide = true 면 탈것까지 그림 → 동그란 창에 들어가게 그림을 작게
function MemorialPortrait({ gender, age, costume, className = "", showRide = false }) {
  const wear = costume && typeof costume === "object" ? costume : null;
  const withRide = showRide && !!wear?.ride;
  return (
    <div className={`${s.portraitBox} ${withRide ? s.portraitRide : ""} ${className}`}>
      {/* 탈것을 안 그릴 때는 머리 · 옷 · 모자만 */}
      <Figure look={lookOf({ gender, age, costume: wear && !withRide ? { ...wear, ride: null } : costume })} />
    </div>
  );
}

export default MemorialPortrait;
