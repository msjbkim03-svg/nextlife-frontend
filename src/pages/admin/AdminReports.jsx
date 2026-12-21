import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import client from "../../api/api";
import AdminNav from "./AdminNav";
import Panel from "../../common/ui/Panel";
import Button from "../../common/ui/Button";
import Badge from "../../common/ui/Badge";
import Modal from "../../common/ui/Modal";
import SanctionModal from "./SanctionModal";
import { banText } from "./adminUtil";
import styles from "./AdminMembers.module.css";
import my from "./AdminReports.module.css";

// A05 관리자 신고 관리  주소: /admin/reports (관리자만)
// 플레이 중 [신고] 로 들어온 회원 신고 · 버그 신고 목록 (10개씩, 30초마다 새로 불러옴)
// 회원 신고: [정지] → 정지 창 (정지하면 그 신고는 자동으로 처리 완료) · [반려]
// 버그 신고: [확인 완료] · [반려]

const STATUS = {
  WAIT: <Badge color="gold">대기</Badge>,
  DONE: <Badge color="green">처리</Badge>,
  REJECT: <Badge>반려</Badge>,
};

function AdminReports() {
  const navi = useNavigate();

  const [type, setType] = useState("");
  const [status, setStatus] = useState("WAIT"); // 처음에는 대기 중인 신고만
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [banTarget, setBanTarget] = useState(null); // { member, reportId } 정지 창
  const [detail, setDetail] = useState(null);       // 내용 전체 보기 창

  // 1. 조건·페이지가 바뀌거나 처리한 뒤 목록 다시 불러오기
  useEffect(() => {
    client.get("/api/admin/reports", { params: { type, status, page } })
      .then((resp) => {
        setData(resp.data);
        setError("");
      })
      .catch((err) => {
        if (err.response?.status === 401) {
          navi("/login", { state: { message: "로그인이 필요해요." } });
          return;
        }
        setError(err.response?.status === 403 ? "관리자만 볼 수 있어요." : "신고 목록을 불러오지 못했어요.");
      });
  }, [type, status, page, reload, navi]);

  // 2. 30초마다 새 신고 확인
  useEffect(() => {
    const timer = setInterval(() => setReload((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  // 3. 처리 · 반려
  const changeStatus = async (r, next) => {
    if (busy) return;
    setBusy(true);
    try {
      await client.post(`/api/admin/reports/${r.reportId}/status`, { status: next });
      setMessage(`${r.reportId}번 신고를 ${next === "DONE" ? "처리" : "반려"}했어요.`);
      afterChange();
    } catch (err) {
      setMessage(err.response?.data?.message || "처리하지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  // 대기 목록의 마지막 페이지에서 마지막 1개를 처리했으면 이전 페이지로
  const afterChange = () => {
    if (status === "WAIT" && data?.list?.length === 1 && page > 1) setPage((p) => p - 1);
    else setReload((n) => n + 1);
  };

  if (error && !data) return <div className="page col"><AdminNav /><p>{error}</p></div>;
  if (!data) return <div className="page col"><AdminNav /><p className="sub">불러오는 중…</p></div>;

  const lastPage = Math.max(1, Math.ceil(data.total / data.size));
  const pages = [];
  for (let i = 1; i <= lastPage; i++) pages.push(i);

  return (
    <div className={"page col " + styles.admin}>
      <AdminNav />
      <h1>신고 관리</h1>

      <Panel title={`신고 ${data.total}건`}>
        {/* 조건 */}
        <div className={styles.search}>
          <select className={styles.select} value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">전체 종류</option>
            <option value="MEMBER">회원 신고</option>
            <option value="BUG">버그 신고</option>
          </select>
          <select className={styles.select} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="WAIT">대기</option>
            <option value="DONE">처리</option>
            <option value="REJECT">반려</option>
            <option value="">전체 상태</option>
          </select>
        </div>

        {message && <p className={styles.message}>{message}</p>}
        {error && <p className={styles.error}>{error}</p>}

        {data.list.length === 0 ? (
          <p className="sub">조건에 맞는 신고가 없어요.</p>
        ) : (
          <div className={styles.tableWrap}><table className={styles.table}>
            <thead>
              <tr>
                <th>번호</th><th>종류</th><th>신고한 회원</th><th>대상</th><th>사유</th><th>내용</th>
                <th>나라</th><th>일시</th><th>상태</th><th></th>
              </tr>
            </thead>
            <tbody>
              {data.list.map((r) => {
                const canBan = r.reportType === "MEMBER" && r.targetStatus === "ACTIVE" && r.targetRole !== "ADMIN";
                return (
                  <tr key={r.reportId}>
                    <td>{r.reportId}</td>
                    <td>{r.reportType === "MEMBER" ? <Badge color="red">회원</Badge> : <Badge color="blue">버그</Badge>}</td>
                    <td>{r.reporterNick}</td>
                    <td>
                      {r.reportType === "MEMBER" ? (
                        <>
                          {r.targetNick}{r.targetStatus === "WITHDRAWN" && " (탈퇴)"}
                          {r.chatBan && <span title={banText(r.chatBan)}> <Badge color="yellow">채팅 정지</Badge></span>}
                          {r.playBan && <span title={banText(r.playBan)}> <Badge color="red">활동 정지</Badge></span>}
                        </>
                      ) : "-"}
                    </td>
                    <td>{r.reason}</td>
                    <td>
                      {r.detail ? (
                        <button type="button" className={my.detail} onClick={() => setDetail(r)} title="눌러서 전체 보기">{r.detail}</button>
                      ) : "-"}
                    </td>
                    <td>{r.countryCode || "-"}</td>
                    <td>{r.createdAt}</td>
                    <td>{STATUS[r.status]}</td>
                    <td>
                      {r.status === "WAIT" && (
                        <div className={styles.rowActions}>
                          {canBan && (
                            <Button size="sm" type="danger" disabled={busy} onClick={() => {
                              setMessage("");
                              setBanTarget({
                                member: { memberId: r.targetId, nickname: r.targetNick, chatBan: r.chatBan, playBan: r.playBan },
                                reportId: r.reportId,
                              });
                            }}>정지</Button>
                          )}
                          {r.reportType === "BUG" && (
                            <Button size="sm" type="primary" disabled={busy} onClick={() => changeStatus(r, "DONE")}>확인 완료</Button>
                          )}
                          {r.reportType === "MEMBER" && !canBan && (
                            <Button size="sm" disabled={busy} onClick={() => changeStatus(r, "DONE")}>처리</Button>
                          )}
                          <Button size="sm" disabled={busy} onClick={() => changeStatus(r, "REJECT")}>반려</Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}

        {lastPage > 1 && (
          <div className={styles.pager}>
            <Button size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>‹</Button>
            {pages.map((p) => (
              <Button key={p} size="sm" type={p === page ? "primary" : undefined} onClick={() => setPage(p)}>{p}</Button>
            ))}
            <Button size="sm" disabled={page === lastPage} onClick={() => setPage(page + 1)}>›</Button>
          </div>
        )}
      </Panel>

      {/* 정지 창 (정지하면 이 신고는 서버에서 처리 완료로 바뀜) */}
      {banTarget && (
        <SanctionModal
          key={banTarget.reportId}
          member={banTarget.member}
          reportId={banTarget.reportId}
          onClose={() => setBanTarget(null)}
          onDone={(msg) => { setBanTarget(null); setMessage(msg); afterChange(); }}
        />
      )}

      {/* 내용 전체 보기 */}
      <Modal open={detail !== null} title={detail ? `${detail.reportId}번 신고 내용` : ""} onClose={() => setDetail(null)}>
        {detail && (
          <>
            <p className="sub">{detail.reporterNick} → {detail.targetNick || "버그"} · {detail.reason} · {detail.createdAt}</p>
            <p className={my.full}>{detail.detail}</p>
            <div className={styles.actions}>
              <Button onClick={() => setDetail(null)}>닫기</Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}

export default AdminReports;
