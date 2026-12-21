import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import client from "../../api/api";
import Button from "../../common/ui/Button";
import Chips from "../../common/ui/Chips";
import MemorialFlag from "./MemorialFlag";
import MemorialPortrait from "./MemorialPortrait";
import s from "./MemorialRoom.module.css";

// 인생 전시회 — 지금 열린 전시 목록 (B01)  주소: /memorial
// 들어오는 곳: 위 헤더 메뉴, 메인 "방금 끝난 인생" 칸
// 열린 전시(끝난 인생)를 새로 열린 순 · 꽃다발 많은 순으로 12개씩 보여 주고, 누르면 그 전시실(/memorial/:lifeId)로
//   첫 페이지 맨 앞 전시는 '이번 주 개막' 큰 카드로
const SORTS = [
  { value: "recent", label: "새로 열린 전시" },
  { value: "tribute", label: "꽃다발 많은 전시" },
];

function MemorialListPage() {
  const navi = useNavigate();
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("recent");
  const [data, setData] = useState(null);           // { total, size, list }
  const [loadError, setLoadError] = useState(false);

  // 페이지·정렬이 바뀔 때마다 서버에 다시 물어봄
  useEffect(() => {
    let alive = true;
    client.get("/api/memorials", { params: { page, sort } })
      .then((resp) => {
        if (!alive) return;
        setData({ ...resp.data, list: resp.data.list ?? [] });
        setLoadError(false);
      })
      .catch(() => { if (alive) setLoadError(true); });
    return () => { alive = false; };
  }, [page, sort]);

  const changeSort = (next) => {
    setSort(next);
    setPage(1);
  };

  const list = data?.list ?? [];
  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;
  const pages = [];
  for (let i = 1; i <= lastPage; i++) pages.push(i);

  // 전시 카드 하나 (big = 맨 앞 큰 카드)
  const exhibit = (c, big = false) => (
    <button key={c.lifeId} className={`${s.ex} ${big ? s.exBig : ""}`} onClick={() => navi(`/memorial/${c.lifeId}`)}>
      <span className={s.exWall}>
        {big && <span className={s.exBadge}>{sort === "recent" ? "이번 주 개막" : "가장 많은 꽃다발을 받은 전시"}</span>}
        <span className={s.exFrame}>
          <span className={s.exMat}>
            <MemorialPortrait gender={c.gender} age={c.deathAge} costume={{ hair: c.hair, top: c.top, hat: c.hat, ride: c.ride }}
              className={s.exFace} showRide />
          </span>
        </span>
      </span>
      <span className={s.exInfo}>
        <b className={s.exTitle}>{c.name} 회고전</b>
        <span className={s.exSub}>{c.birthYear} – {c.deathYear} · {c.deathAge}세 · <MemorialFlag cc={c.birthCountry} />{c.birthCountryName}</span>
        {c.message && <span className={s.exMsg}>“{c.message}”</span>}
        <span className={s.exFoot}>
          <span>💐 {c.tributeCount}</span>
          <span>관람객 {c.viewCount}</span>
          <span className={s.exBy}>{c.nickname}</span>
        </span>
      </span>
    </button>
  );

  return (
    <main className={`page ${s.page}`}>
      <div className={s.listHead}>
        <div>
          <h1 className={s.listTitle}>인생 전시회</h1>
          <p className="sub">끝난 인생 하나하나가 회고전으로 열려요. 전시실을 둘러보고 꽃다발과 방명록을 남겨 보세요.</p>
        </div>
        <Chips items={SORTS} selected={sort} onPick={changeSort} />
      </div>

      {loadError ? (
        <p className={s.empty}>전시 목록을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.</p>
      ) : !data ? (
        <p className={s.empty}>전시장 불을 켜는 중…</p>
      ) : list.length === 0 ? (
        <p className={s.empty}>아직 열린 전시가 없어요. 인생을 끝까지 살고 내 전시를 열어 보세요.</p>
      ) : (
        <div className={s.exGrid}>
          {list.map((c, i) => exhibit(c, page === 1 && i === 0))}
        </div>
      )}

      {/* 페이지 번호 */}
      {!loadError && lastPage > 1 && (
        <div className={s.pager}>
          <Button size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>‹</Button>
          {pages.map((p) => (
            <Button key={p} size="sm" type={p === page ? "primary" : undefined} onClick={() => setPage(p)}>{p}</Button>
          ))}
          <Button size="sm" disabled={page === lastPage} onClick={() => setPage(page + 1)}>›</Button>
        </div>
      )}
    </main>
  );
}

export default MemorialListPage;
