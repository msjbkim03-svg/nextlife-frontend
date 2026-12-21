import { useCallback, useEffect, useRef, useState } from "react";
import MemorialScene from "./MemorialScene";
import s from "./MemorialRoom.module.css";

// 가장 빛나는 순간(예전 이름: 마지막 작품) 고르기 칸 (전시 열 때 한 번만, 12/21)
//   맨 앞 = 작별 장면(예전처럼 장례식, value null), 그 뒤 = 전시실 작품들(value = 작품 번호)
//   스크롤바 대신 양옆 ‹ › 버튼으로 넘김 (끝에 닿으면 그쪽 버튼은 숨김)
// 예: <MemorialFinalPicker works={works} farewell={farewell} value={pick} onChange={setPick} />
function MemorialFinalPicker({ works = [], farewell = null, value = null, onChange, disabled = false }) {
  const gridRef = useRef(null);
  const [edge, setEdge] = useState({ prev: false, next: false });

  // 지금 스크롤 위치로 ‹ › 보일지 정함
  const check = useCallback(() => {
    const g = gridRef.current;
    if (!g) return;
    setEdge({ prev: g.scrollLeft > 4, next: g.scrollLeft + g.clientWidth < g.scrollWidth - 4 });
  }, []);

  // 작품 수가 바뀌거나 창 크기가 바뀌면 다시 확인
  useEffect(() => {
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, [check, works.length]);

  // 한 번 누르면 보이는 폭의 80% 만큼 넘김
  const slide = (dir) => {
    const g = gridRef.current;
    if (g) g.scrollBy({ left: dir * g.clientWidth * 0.8, behavior: "smooth" });
  };

  const items = [
    { key: "farewell", idx: null, label: "작별 장면", sub: "기본", v: farewell, text: "작별 장면" },
    ...works.map((w, i) => ({ key: i, idx: i, label: w.label || `${w.age}세`, sub: `${w.year}년 · ${w.age}세`, v: w.v, text: w.text })),
  ];

  return (
    <div className={s.pickWrap}>
      {edge.prev && (
        <button type="button" className={`${s.pickNav} ${s.pickPrev}`} onClick={() => slide(-1)} aria-label="앞 작품 보기">‹</button>
      )}
      <div className={s.pickGrid} ref={gridRef} onScroll={check} role="radiogroup" aria-label="가장 빛나는 순간 고르기">
        {items.map((it) => {
          const on = value === it.idx;
          return (
            <button
              key={it.key}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              className={`${s.pickItem} ${on ? s.pickOn : ""}`}
              onClick={() => onChange(it.idx)}
              title={it.text}
            >
              <span className={s.pickPic}>
                {it.v ? <MemorialScene v={it.v} /> : <span className={s.pickText}>{it.text}</span>}
                {on && <span className={s.pickCheck} aria-hidden="true">✓</span>}
              </span>
              <b>{it.label}</b>
              <small>{it.sub}</small>
            </button>
          );
        })}
      </div>
      {edge.next && (
        <button type="button" className={`${s.pickNav} ${s.pickNext}`} onClick={() => slide(1)} aria-label="뒤 작품 보기">›</button>
      )}
    </div>
  );
}

export default MemorialFinalPicker;
