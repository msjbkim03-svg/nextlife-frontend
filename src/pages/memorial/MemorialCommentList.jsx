import { useState } from "react";
import Button from "../../common/ui/Button";
import MemorialPortrait from "./MemorialPortrait";
import s from "./MemorialRoom.module.css";

// 관람객 방명록 목록 (먼저 쓴 순, 8개씩 쪽 나눔)
// jumpToLast: 방금 글을 남겼으면 마지막 쪽(내 글이 있는 쪽)부터 보여 줌 (12/21)
const PAGE_SIZE = 8;

function MemorialCommentList({ list, onDelete, jumpToLast = false }) {
  const [busy, setBusy] = useState(false);
  const [askId, setAskId] = useState(null);
  const [page, setPage] = useState(() => (jumpToLast ? Math.max(1, Math.ceil(list.length / PAGE_SIZE)) : 1));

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
          return (
            <li key={c.commentId} className={s.guestItem}>
              {/* 쓴 사람 캐릭터: 하는 인생 → 마지막 인생 → 없으면 기본 캐릭터 (12/21) */}
              <MemorialPortrait
                gender={c.gender ?? undefined}
                age={c.age ?? 28}
                costume={{ hair: c.hair ?? null, top: c.top ?? null, hat: c.hat ?? null, ride: null }}
                className={s.guestFace}
              />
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
