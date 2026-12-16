import { useEffect, useState } from "react";
import MemorialPortrait from "./MemorialPortrait";
import MemorialScene from "./MemorialScene";
import { SLIDE_MS } from "./memorialData";
import s from "./MemorialRoom.module.css";

// 스토리 (예전 '사진첩') — 전시실 액자를 누르면 화면 위에 뜨는 세로 9:16 창
function MemorialStory({ room, film, works, start = 0, onClose, onFlower }) {
  const [idx, setIdx] = useState(start);
  const [hold, setHold] = useState(false);
  const [busy, setBusy] = useState(false); // 꽃 남기는 중 (연타 막기)

  const last = works.length - 1;
  const work = works[Math.min(idx, last)];
  const paused = hold;
  const prev = () => setIdx((i) => Math.max(0, i - 1));
  const next = () => (idx < last ? setIdx(idx + 1) : onClose());

  // 키보드: ← → 넘기기, Esc 닫기 (입력칸에 포커스가 있을 때는 무시)
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight") setIdx((i) => (i < last ? i + 1 : (onClose(), i)));
      if (e.key === "ArrowLeft") setIdx((i) => Math.max(0, i - 1));
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [last, onClose]);

  const flower = async () => {
    if (busy) return;
    setBusy(true);
    await onFlower();
    setBusy(false);
  };

  return (
    <div className={s.storyDim} role="dialog" aria-modal="true" aria-label={`${room.name} 스토리`} onClick={onClose}>
      <div className={s.story} onClick={(e) => e.stopPropagation()}>
        {/* 1. 진행 막대 */}
        <div className={s.bars}>
          {works.map((_, i) => (
            <span key={i} className={s.bar}>
              {i < idx && <b className={s.barFull} />}
              {i === idx && (
                <b
                  key={idx}
                  className={s.barRun}
                  style={{ animationDuration: `${SLIDE_MS}ms`, animationPlayState: paused ? "paused" : "running" }}
                  onAnimationEnd={next}
                />
              )}
            </span>
          ))}
        </div>

        {/* 2. 이름 줄 */}
        <div className={s.storyHead}>
          <MemorialPortrait gender={film?.film?.life?.gender} age={room.deathAge} costume={film?.wear} className={s.headFace} />
          <div className={s.headText}>
            <b>{room.name}</b>
            <span>{work.age}세 · {work.year}년 · 작품 {idx + 1}/{works.length}</span>
          </div>
          <button type="button" className={s.iconBtn} onClick={() => setHold(!hold)} aria-label={hold ? "다시 재생" : "잠깐 멈춤"}>
            {hold ? "▶" : "⏸"}
          </button>
          <button type="button" className={s.iconBtn} onClick={onClose} aria-label="스토리 닫기">✕</button>
        </div>

        {/* 3. 작품: 그림 + 제목 + 내용 */}
        <div className={s.stage}>
          {work.v ? (
            <MemorialScene key={idx} v={work.v} live={!paused} className={s.stageScene} />
          ) : (
            <div className={s.stageBlank}>{work.age}세</div>
          )}
          <h3 className={s.caption}>{work.text}</h3>
          <p className={s.captionSub}>{work.sub}</p>
          <button type="button" className={`${s.tap} ${s.tapLeft}`} onClick={prev} aria-label="이전 작품" />
          <button type="button" className={`${s.tap} ${s.tapRight}`} onClick={next} aria-label="다음 작품" />
        </div>

        {/* 4. 꽃다발 */}
        {room.opened && (
          <div className={s.storyFoot}>
            <span className={s.footNote}>{room.tributeCount}명이 꽃다발을 남겼어요</span>
            <button
              type="button"
              className={room.myCandle ? `${s.flowerBtn} ${s.flowerBtnDone}` : s.flowerBtn}
              onClick={flower}
              disabled={busy || room.myCandle}
            >
              💐 {room.myCandle ? "꽃을 남겼어요" : "꽃 남기기"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default MemorialStory;
