import { useState } from "react";
import Button from "../../common/ui/Button";
import s from "./MemorialRoom.module.css";

// 관람객 방명록 목록 (최신순, 8개씩 쪽 나눔)
const PAGE_SIZE = 8;

function MemorialCommentList({ list, onDelete }) {
  const [busy, setBusy] = useState(false);
  const [askId, setAskId] = useState(null);
  const [page, setPage] = useState(1);

  const lastPage = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const shown = Math.min(page, lastPage);
  const pageList = list.slice((shown - 1) * PAGE_SIZE, shown * PAGE_SIZE);
  const pages = [];
  for (let i = 1; i <= lastPage; i++) pages.push(i);

  const remove = async (commentId) => {
    if (busy) return;
    setBusy(true);
    await onDelete(commentId);
    setAskId(null);
    setBusy(false);
  };

  if (list.length === 0) {
    return (
      <div className={s.guestEmpty}>
        <p>아직 남긴 방명록이 없어요.</p>
        <span>아래 입력칸에서 첫 관람 소감을 남겨 보세요.</span>
      </div>
    );
  }

  return (
    <div className={s.guestWrap}>
      <ul className={s.guestList}>
        {pageList.map((c) => {
          const initial = (c.nickname || "?").trim().charAt(0).toUpperCase();
          return (
            <li key={c.commentId} className={c.mine ? `${s.guestItem} ${s.guestMine}` : s.guestItem}>
              <span className={s.guestAvatar} aria-hidden="true">{initial}</span>
              <div className={s.guestBody}>
                <div className={s.guestMeta}>
                  <b className={s.guestName}>{c.nickname}</b>
                  {c.mine && <span className={s.guestBadge}>내 글</span>}
                  <time className={s.guestDate}>{c.createdAt}</time>
                  {c.mine && (
                    <span className={s.bubbleActs}>
                      {askId === c.commentId ? (
                        <>
                          <button type="button" className={s.miniBtn} disabled={busy} onClick={() => setAskId(null)}>취소</button>
                          <button type="button" className={`${s.miniBtn} ${s.miniDanger}`} disabled={busy} onClick={() => remove(c.commentId)}>삭제</button>
                        </>
                      ) : (
                        <button type="button" className={s.miniBtn} disabled={busy} onClick={() => setAskId(c.commentId)}>지우기</button>
                      )}
                    </span>
                  )}
                </div>
                <p className={s.guestText}>{c.content}</p>
              </div>
            </li>
          );
        })}
      </ul>

      {lastPage > 1 && (
        <div className={s.pager}>
          <Button size="sm" disabled={shown === 1} onClick={() => { setPage(shown - 1); setAskId(null); }}>‹</Button>
          {pages.map((p) => (
            <Button key={p} size="sm" type={p === shown ? "primary" : undefined} onClick={() => { setPage(p); setAskId(null); }}>{p}</Button>
          ))}
          <Button size="sm" disabled={shown === lastPage} onClick={() => { setPage(shown + 1); setAskId(null); }}>›</Button>
        </div>
      )}
    </div>
  );
}

export default MemorialCommentList;
