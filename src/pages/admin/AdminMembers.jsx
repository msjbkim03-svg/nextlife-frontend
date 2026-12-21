import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import client from "../../api/api";
import AdminNav from "./AdminNav";
import Panel from "../../common/ui/Panel";
import Button from "../../common/ui/Button";
import Badge from "../../common/ui/Badge";
import Modal from "../../common/ui/Modal";
import { formatPhone } from "../../utils/phone";
import SanctionModal from "./SanctionModal";
import { banText } from "./adminUtil";
import styles from "./AdminMembers.module.css";

// A01 관리자 회원 관리  주소: /admin/members (관리자만)
// 검색(아이디·닉네임·이메일 + 상태) → 목록 10명씩 → 강제 탈퇴(확인 창)
// 상태: 접속 중이면 초록 "온라인", 아니면 "오프라인", 탈퇴는 빨강 (15초마다 새로 불러옴)
// 정지: 채팅 정지 · 활동 정지 (1·3·7·30일·영구), [정지] 버튼 → 정지 창(SanctionModal)에서 걸기 · 풀기

function AdminMembers() {
  const navi = useNavigate();

  // 입력칸 값 (치는 중) / 검색 버튼을 눌렀을 때의 값 (실제로 서버에 보내는 값)
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState({ keyword: "", status: "" });

  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);       // 서버 응답 { total, page, size, list }
  const [error, setError] = useState("");
  const [target, setTarget] = useState(null);   // 탈퇴 확인 창에 띄울 회원 (null 이면 창 닫힘)
  const [message, setMessage] = useState("");
  const [reload, setReload] = useState(0);      // 숫자를 바꾸면 목록을 다시 불러옴
  const [busy, setBusy] = useState(false);      // 탈퇴 요청 보내는 중 (연타 막기)
  const [banTarget, setBanTarget] = useState(null); // 정지 창에 띄울 회원 (null 이면 창 닫힘)

  // 1. 검색 조건·페이지가 바뀌거나 탈퇴 처리 뒤에 목록 다시 불러오기
  // (12/21) 페이지를 빨리 넘기거나 15초 새로 고침과 겹쳐도 늦게 온 예전 응답은 버림
  useEffect(() => {
    let alive = true;
    client.get("/api/admin/members", { params: { ...search, page } })
      .then((resp) => {
        if (!alive) return;
        setData(resp.data);
        setError("");
      })
      .catch((err) => {
        if (!alive) return;
        if (err.response?.status === 401) {
          navi("/login", { state: { message: "로그인이 필요해요." } });
          return;
        }
        setError(err.response?.status === 403 ? "관리자만 볼 수 있어요." : "회원 목록을 불러오지 못했어요.");
      });
    return () => { alive = false; };
  }, [search, page, reload, navi]);

  // 2. 15초마다 목록을 다시 불러와서 온라인·오프라인을 새로 고침
  useEffect(() => {
    const timer = setInterval(() => setReload((n) => n + 1), 15000);
    return () => clearInterval(timer);
  }, []);

  // 3. 검색 버튼 (또는 Enter) → 1페이지부터
  const handleSearch = (e) => {
    if (e?.preventDefault) e.preventDefault();
    setSearch({ keyword: keyword.trim(), status });
    setPage(1);
  };

  // 4. 확인 창의 [탈퇴시키기]
  const withdraw = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await client.post(`/api/admin/members/${target.memberId}/withdraw`);
      setMessage(`${target.nickname} 님을 탈퇴 처리했어요.`);
      // '활동 중' 필터의 마지막 페이지에서 마지막 1명을 탈퇴시켰으면 이전 페이지로 이동
      if (search.status === "ACTIVE" && data?.list?.length === 1 && page > 1) {
        setPage((p) => p - 1);
      } else {
        setReload((n) => n + 1);
      }
    } catch (err) {
      setMessage(err.response?.data?.message || "탈퇴 처리하지 못했어요.");
    } finally {
      setTarget(null);
      setBusy(false);
    }
  };

  // 처음부터 못 불러왔을 때만 화면 전체를 안내로 (목록을 한 번 받은 뒤 검색이 실패하면 목록 위에 문구만)
  if (error && !data) return <div className="page col"><AdminNav /><p>{error}</p></div>;
  if (!data) return <div className="page col"><AdminNav /><p className="sub">불러오는 중…</p></div>;

  // 페이지 번호 [1] [2] [3] …
  const lastPage = Math.max(1, Math.ceil(data.total / data.size));
  const pages = [];
  for (let i = 1; i <= lastPage; i++) pages.push(i);

  return (
    <div className={"page col " + styles.admin}>
      <AdminNav />
      <h1>회원 관리</h1>

      <Panel title={`회원 ${data.total}명`}>
        {/* 검색 */}
        <form className={styles.search} onSubmit={handleSearch}>
          <input
            className="input"
            placeholder="아이디, 닉네임, 이메일"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
          <select className={styles.select} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">전체</option>
            <option value="ACTIVE">가입 회원</option>
            <option value="WITHDRAWN">탈퇴</option>
          </select>
          <Button type="primary" onClick={handleSearch}>검색</Button>
        </form>

        {message && <p className={styles.message}>{message}</p>}
        {error && <p className={styles.error}>{error}</p>}

        {/* 목록 */}
        {data.list.length === 0 ? (
          <p className="sub">조건에 맞는 회원이 없어요.</p>
        ) : (
          <div className={styles.tableWrap}><table className={styles.table}>
            <thead>
              <tr>
                <th>번호</th><th>아이디</th><th>닉네임</th><th>이메일</th><th>전화번호</th>
                <th>권한</th><th>포인트</th><th>인생</th><th>상태</th><th>정지</th><th>가입일</th><th></th>
              </tr>
            </thead>
            <tbody>
              {data.list.map((m) => (
                <tr key={m.memberId} className={m.status === "WITHDRAWN" ? styles.out : ""}>
                  <td>{m.memberId}</td>
                  <td>{m.loginId}</td>
                  <td>{m.nickname}</td>
                  <td>{m.email}</td>
                  <td>{m.phone ? formatPhone(m.phone) : "-"}</td>
                  <td>{m.memberRole === "ADMIN" ? <Badge color="gold">관리자</Badge> : "회원"}</td>
                  <td>{m.point}P</td>
                  <td>{m.lifeCount}번</td>
                  <td>
                    {m.status === "WITHDRAWN" ? (
                      <Badge color="red">탈퇴</Badge>
                    ) : m.online ? (
                      <Badge color="green"><span className={styles.dot} />온라인</Badge>
                    ) : (
                      <Badge><span className={`${styles.dot} ${styles.off}`} />오프라인</Badge>
                    )}
                  </td>
                  <td>
                    {/* 지금 걸려 있는 정지 (마우스를 올리면 끝나는 때) */}
                    {!m.chatBan && !m.playBan && "-"}
                    {m.chatBan && <span title={banText(m.chatBan)}><Badge color="yellow">채팅 {m.chatBan === "영구" ? "영구" : "정지"}</Badge></span>}
                    {m.playBan && <span title={banText(m.playBan)}><Badge color="red">활동 {m.playBan === "영구" ? "영구" : "정지"}</Badge></span>}
                  </td>
                  <td>{m.joinDate}</td>
                  <td>
                    {/* 활동 중인 일반 회원만 정지·탈퇴 버튼 (관리자·이미 탈퇴한 회원은 없음, 서버에서도 한 번 더 막음) */}
                    {m.status === "ACTIVE" && m.memberRole !== "ADMIN" && (
                      <div className={styles.rowActions}>
                        <Button size="sm" onClick={() => { setMessage(""); setBanTarget(m); }}>정지</Button>
                        <Button size="sm" type="danger" onClick={() => { setMessage(""); setTarget(m); }}>
                          강제 탈퇴
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}

        {/* 페이지 번호 */}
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

      {/* 정지 창 (채팅 정지 · 활동 정지 걸기 · 풀기) */}
      {banTarget && (
        <SanctionModal
          key={banTarget.memberId}
          member={banTarget}
          onClose={() => setBanTarget(null)}
          onDone={(msg) => { setBanTarget(null); setMessage(msg); setReload((n) => n + 1); }}
        />
      )}

      {/* 강제 탈퇴 확인 창 */}
      <Modal open={target !== null} title="강제 탈퇴" onClose={() => setTarget(null)}>
        {target && (
          <>
            <p><b>{target.nickname}</b> ({target.loginId}) 님을 탈퇴 처리할까요?</p>
            <p className="sub">탈퇴하면 이 회원은 바로 로그인할 수 없고 전화번호는 지워져요. 인생 기록과 추모관 글은 남아요.</p>
            <div className={styles.actions}>
              <Button onClick={() => setTarget(null)}>취소</Button>
              <Button type="danger" disabled={busy} onClick={withdraw}>{busy ? "처리하는 중…" : "탈퇴시키기"}</Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}

export default AdminMembers;
