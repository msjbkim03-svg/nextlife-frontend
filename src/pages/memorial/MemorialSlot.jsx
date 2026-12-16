import s from "./MemorialRoom.module.css";

// 그림(표지 · 삽화 · 움직이는 그림)을 아직 못 받았을 때 대신 보이는 빈 칸
// 예: <MemorialSlot label="삽화" className={s.wideSlot} />
function MemorialSlot({ label, className = "" }) {
  return (
    <div className={`${s.slot} ${className}`}>
      <span>{label}</span>
    </div>
  );
}

export default MemorialSlot;
