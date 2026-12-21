// R01 플레이 중 신고 창 (말하기 아래 [신고] 버튼 → 화면 가운데에 뜸)
// 회원 신고: 지금 같은 나라 마을에 있는 회원 고르기 → 사유 고르기 → (내용) → 신고
// 버그 신고: 문제 종류 고르기 → 상황 적기 → 신고
// 사용법: {open && <ReportModal onClose={…} players={chat.others} countryCode="KOR" />}
//         (열 때마다 새로 그려져서 입력값이 처음 상태로 돌아감)
import { useState } from "react";
import client from "../../api/api";
import Modal from "../../common/ui/Modal";
import Button from "../../common/ui/Button";
import styles from "./ReportModal.module.css";

// 서버(ReportService)의 사유 목록과 글자까지 똑같아야 함
const MEMBER_REASONS = ["욕설·비하", "도배·광고", "음란·불쾌한 말", "사칭·사기", "기타"];
const BUG_REASONS = ["화면이 이상해요", "진행이 멈춰요", "문장·숫자가 이상해요", "기타"];
const MAX_DETAIL = 200;

function ReportModal({ onClose, players = [], countryCode }) {
  const [tab, setTab] = useState("MEMBER");   // MEMBER 회원 신고 / BUG 버그 신고
  const [target, setTarget] = useState(null); // 고른 회원 { id, name, age }
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  // 신고할 수 있는 사람: 회원만(비회원은 번호가 음수), 같은 사람은 한 번만
  // 고른 사람이 그사이 장소를 떠나도 목록에 남겨 둠
  const list = [];
  const seen = new Set();
  for (const p of players) {
    if (!(p.id > 0) || seen.has(p.id)) continue;
    seen.add(p.id);
    list.push({ id: p.id, name: p.name, age: p.age });
  }
  if (target && !seen.has(target.id)) list.unshift(target);

  const changeTab = (t) => {
    setTab(t);
    setReason("");
    setError("");
  };

  const submit = async () => {
    if (busy) return;
    if (tab === "MEMBER" && !target) return setError("신고할 사람을 골라 주세요.");
    if (!reason) return setError(tab === "MEMBER" ? "신고 사유를 골라 주세요." : "어떤 문제인지 골라 주세요.");
    if (tab === "MEMBER" && reason === "기타" && !detail.trim()) return setError("기타 사유는 내용을 적어 주세요.");
    if (tab === "BUG" && detail.trim().length < 5) return setError("어떤 상황이었는지 5자 이상 적어 주세요.");

    setBusy(true);
    setError("");
    try {
      const resp = await client.post("/api/reports", {
        reportType: tab,
        targetId: tab === "MEMBER" ? target.id : null,
        reason,
        detail: detail.trim(),
        countryCode,
      });
      setDone(resp.data?.message || "신고를 접수했어요. 관리자가 확인할게요.");
    } catch (err) {
      if (err.response?.status === 401) setError("로그인한 회원만 신고할 수 있어요.");
      else setError(err.response?.data?.message || "신고하지 못했어요. 잠시 뒤에 다시 해 주세요.");
    } finally {
      setBusy(false);
    }
  };

  const reasons = tab === "MEMBER" ? MEMBER_REASONS : BUG_REASONS;

  return (
    <Modal open title="신고하기" onClose={busy ? undefined : onClose}>
      {done ? (
        <div className={styles.done}>
          <p>{done}</p>
          <div className={styles.actions}>
            <Button type="primary" onClick={onClose}>닫기</Button>
          </div>
        </div>
      ) : (
        <div className={styles.body}>
          <div className="chips">
            <button type="button" className={tab === "MEMBER" ? "chip on" : "chip"} onClick={() => changeTab("MEMBER")}>회원 신고</button>
            <button type="button" className={tab === "BUG" ? "chip on" : "chip"} onClick={() => changeTab("BUG")}>버그 신고</button>
          </div>

          {tab === "MEMBER" && (
            <section>
              <h4 className={styles.label}>누구를 신고할까요?</h4>
              {list.length === 0 ? (
                <p className={styles.empty}>지금 같은 마을에 신고할 수 있는 회원이 없어요.</p>
              ) : (
                <ul className={styles.users}>
                  {list.map((u) => (
                    <li key={u.id}>
                      <button type="button"
                        className={styles.user + (target?.id === u.id ? " " + styles.picked : "")}
                        onClick={() => setTarget(u)}>
                        <span className={styles.name}>{u.name}</span>
                        {u.age != null && <span className={styles.age}>{u.age}살</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section>
            <h4 className={styles.label}>{tab === "MEMBER" ? "신고 사유" : "어떤 문제인가요?"}</h4>
            <div className="chips">
              {reasons.map((r) => (
                <button key={r} type="button" className={reason === r ? "chip on" : "chip"} onClick={() => setReason(r)}>{r}</button>
              ))}
            </div>
          </section>

          <section>
            <h4 className={styles.label}>
              {tab === "MEMBER" ? "자세한 내용 (선택)" : "어떤 상황이었나요?"}
              <span className={styles.count}>{detail.length}/{MAX_DETAIL}</span>
            </h4>
            <textarea className={"input " + styles.detail} value={detail} maxLength={MAX_DETAIL}
              onChange={(e) => setDetail(e.target.value)}
              placeholder={tab === "MEMBER" ? "어떤 말이나 행동이 있었는지 적어 주세요." : "예: 30살에 결혼 선택지를 누르니 화면이 멈췄어요."} />
          </section>

          {error && <p className={styles.error} role="alert">{error}</p>}

          <div className={styles.actions}>
            <Button onClick={onClose} disabled={busy}>취소</Button>
            <Button type="danger" onClick={submit} disabled={busy}>{busy ? "보내는 중…" : "신고하기"}</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

export default ReportModal;
