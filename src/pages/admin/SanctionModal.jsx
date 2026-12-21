// 관리자 정지 창 (A01 회원 관리 · A05 신고 관리가 같이 씀)
// 채팅 정지 / 활동 정지 고르기 → 기간 1·3·7·30일·영구 → 사유(선택) → [정지하기]
// 지금 걸려 있는 정지가 있으면 위에 보여 주고 [해제] 가능
// 사용법: <SanctionModal member={{ memberId, nickname, chatBan, playBan }} reportId={신고 번호 또는 없음}
//                       onClose={…} onDone={(문구) => 목록 다시 불러오기} />
//         정지할 회원이 있을 때만 그리고 key 에 회원 번호를 넣음 → 다른 회원으로 열면 입력값이 처음 상태로
import { useState } from "react";
import client from "../../api/api";
import Modal from "../../common/ui/Modal";
import Button from "../../common/ui/Button";
import Badge from "../../common/ui/Badge";
import { banText } from "./adminUtil";
import styles from "./SanctionModal.module.css";

const TYPES = [
  { value: "CHAT", label: "채팅 정지", desc: "마을에서 말하기만 막혀요. 플레이는 할 수 있어요." },
  { value: "PLAY", label: "활동 정지", desc: "로그인과 플레이가 모두 막히고, 접속 중이면 바로 로그아웃돼요." },
];
const DAYS = [
  { value: 1, label: "1일" },
  { value: 3, label: "3일" },
  { value: 7, label: "7일" },
  { value: 30, label: "30일" },
  { value: 0, label: "영구" },
];

function SanctionModal({ member, reportId, onClose, onDone }) {
  const [type, setType] = useState("CHAT");
  const [days, setDays] = useState(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const apply = async () => {
    if (busy) return;
    if (days === null) return setError("기간을 골라 주세요.");
    setBusy(true);
    setError("");
    try {
      await client.post(`/api/admin/members/${member.memberId}/sanction`, {
        type, days, reason: reason.trim(), reportId: reportId ?? null,
      });
      const t = TYPES.find((x) => x.value === type).label;
      const d = DAYS.find((x) => x.value === days).label;
      onDone(`${member.nickname} 님을 ${t} (${d}) 했어요.`);
    } catch (err) {
      setError(err.response?.data?.message || "정지하지 못했어요.");
      setBusy(false);
    }
  };

  const release = async (t) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await client.post(`/api/admin/members/${member.memberId}/release`, { type: t });
      onDone(`${member.nickname} 님의 ${TYPES.find((x) => x.value === t).label}를 풀었어요.`);
    } catch (err) {
      setError(err.response?.data?.message || "정지를 풀지 못했어요.");
      setBusy(false);
    }
  };

  const desc = TYPES.find((x) => x.value === type).desc;

  return (
    <Modal open title={`${member.nickname} 님 정지`} onClose={busy ? undefined : onClose}>
      <div className={styles.body}>
        {/* 지금 걸려 있는 정지 */}
        {(member.chatBan || member.playBan) && (
          <div className={styles.now}>
            {member.chatBan && (
              <div className={styles.nowRow}>
                <Badge color="yellow">채팅 정지</Badge>
                <span>{banText(member.chatBan)}</span>
                <Button size="sm" onClick={() => release("CHAT")} disabled={busy}>해제</Button>
              </div>
            )}
            {member.playBan && (
              <div className={styles.nowRow}>
                <Badge color="red">활동 정지</Badge>
                <span>{banText(member.playBan)}</span>
                <Button size="sm" onClick={() => release("PLAY")} disabled={busy}>해제</Button>
              </div>
            )}
          </div>
        )}

        <section>
          <h4 className={styles.label}>종류</h4>
          <div className="chips">
            {TYPES.map((t) => (
              <button key={t.value} type="button" className={type === t.value ? "chip on" : "chip"} onClick={() => setType(t.value)}>{t.label}</button>
            ))}
          </div>
          <p className={styles.desc}>{desc}</p>
        </section>

        <section>
          <h4 className={styles.label}>기간</h4>
          <div className="chips">
            {DAYS.map((d) => (
              <button key={d.value} type="button" className={days === d.value ? "chip on" : "chip"} onClick={() => setDays(d.value)}>{d.label}</button>
            ))}
          </div>
          {((type === "CHAT" && member.chatBan) || (type === "PLAY" && member.playBan)) && (
            <p className={styles.desc}>이미 걸려 있는 {TYPES.find((x) => x.value === type).label}는 새 기간으로 바뀌어요.</p>
          )}
        </section>

        <section>
          <h4 className={styles.label}>사유 (선택)</h4>
          <input className="input" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)}
            placeholder="예: 채팅 욕설 신고 3건" />
        </section>

        {error && <p className={styles.error} role="alert">{error}</p>}

        <div className={styles.actions}>
          <Button onClick={onClose} disabled={busy}>취소</Button>
          <Button type="danger" onClick={apply} disabled={busy}>{busy ? "처리하는 중…" : "정지하기"}</Button>
        </div>
      </div>
    </Modal>
  );
}

export default SanctionModal;
