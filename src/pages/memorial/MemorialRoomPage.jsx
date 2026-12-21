import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import client from "../../api/api";
import { buildFilm } from "../../engine/film/filmPlan";
import EndingFilm from "../../engine/film/EndingFilm";
import Button from "../../common/ui/Button";
import Chips from "../../common/ui/Chips";
import MemorialCommentList from "./MemorialCommentList";
import MemorialFuneral from "./MemorialFuneral";
import MemorialPortrait from "./MemorialPortrait";
import MemorialScene from "./MemorialScene";
import MemorialSide from "./MemorialSide";
import MemorialStory from "./MemorialStory";
import { QUICK, funeralText, toRoom } from "./memorialData";
import { exhibitWorks } from "./memorialFilm";
import useMemorialLive from "./useMemorialLive";
import { formatErrorMsg } from "../../utils/bannedMsg";
import { isLocalHost, shareUrl } from "../../utils/shareUrl";
import { KAKAO_JS_KEY, getKakaoBannerUrl, loadKakaoSdk } from "../../utils/kakaoShare";
import s from "./MemorialRoom.module.css";

// 인생 전시회 — 한 사람의 회고전 (B01)  주소: /memorial/:lifeId
const TABS = [
  { key: "hall", no: "01", label: "전시실" },
  { key: "film", no: "02", label: "상영관" },
  { key: "last", no: "03", label: "마지막 작품" },
  { key: "guest", no: "04", label: "방명록" },
];

const AUTO_SLIDE_MS = 3800; // 전시실 자동 슬라이드 간격

function initialTab(pathname) {
  if (pathname.endsWith("/video")) return "film";
  if (pathname.endsWith("/last")) return "last";
  if (pathname.endsWith("/guest")) return "guest";
  return "hall";
}

function SectionHead({ no, title, desc, right }) {
  return (
    <div className={s.sec}>
      <span className={s.secNo}>{no}</span>
      <div className={s.secBody}>
        <h2>{title}</h2>
        {desc && <p>{desc}</p>}
      </div>
      {right}
    </div>
  );
}

function MemorialRoomPage() {
  const { lifeId } = useParams();
  const navi = useNavigate();
  const location = useLocation();
  const isLogin = !!localStorage.getItem("token");

  const [room, setRoom] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeErr, setNoticeErr] = useState(false);
  const [film, setFilm] = useState(null);
  const [filmTick, setFilmTick] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [tab, setTab] = useState(() => initialTab(location.pathname));
  const [storyAt, setStoryAt] = useState(null);
  const [text, setText] = useState("");
  const [writeBusy, setWriteBusy] = useState(false);
  const [writeErr, setWriteErr] = useState("");
  const [flowerBusy, setFlowerBusy] = useState(false);
  const [givers, setGivers] = useState({});      // 꽃 수 → 그 꽃을 준 사람 캐릭터 모습 (꽃밭 방문객)

  // 01 전시실 자동 슬라이드 상태
  const [activeWork, setActiveWork] = useState(0);
  const [autoSlide, setAutoSlide] = useState(true);
  const [wallPaused, setWallPaused] = useState(false);
  const wallRef = useRef(null);
  const workRefs = useRef([]);

  // 지금 보고 있는 전시 번호 (12/21) — 다른 전시로 빨리 넘어갔을 때 늦게 온 예전 전시 응답을 버리려고
  const currentIdRef = useRef(lifeId);
  useEffect(() => { currentIdRef.current = lifeId; }, [lifeId]);

  // 1. 전시 불러오기
  const load = (view = false) => {
    const askedId = lifeId;
    client.get(`/api/memorials/${askedId}`, { params: { view } })
      .then((resp) => {
        if (currentIdRef.current !== askedId) return; // 그사이 다른 전시로 이동함
        setRoom(toRoom(resp.data));
        setLoadError(false);
      })
      .catch(() => { if (currentIdRef.current === askedId) setLoadError(true); });
  };

  // 다른 전시로 이동하면(lifeId 바뀜) 화면 상태 초기화 — effect 대신 그리기 중에 바로 (React 권장 방식)
  const [shownId, setShownId] = useState(lifeId);
  if (shownId !== lifeId) {
    setShownId(lifeId);
    setRoom(null);
    setFilm(null);
    setLoadError(false);
    setNotice("");
    setStoryAt(null);
    setPlaying(false);
    setActiveWork(0);
    setGivers({});
    setTab(initialTab(location.pathname));
  }

  // 전시 불러오기 (처음 + lifeId 바뀔 때)
  useEffect(() => {
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lifeId]);

  // 로그인 팝업으로 로그인/로그아웃 시 전시 · 필름 함께 다시 불러오기
  useEffect(() => {
    const onAuth = () => {
      load(false);
      setFilmTick((n) => n + 1);
    };
    window.addEventListener("auth-change", onAuth);
    return () => window.removeEventListener("auth-change", onAuth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lifeId]);

  // 다른 사람이 꽃을 남기면 실시간으로 꽃 수가 바뀜 (웹소켓)
  useMemorialLive(lifeId, setRoom, setGivers);

  // 카카오 SDK · 공유 배너 미리 준비
  useEffect(() => {
    if (!KAKAO_JS_KEY) return;
    loadKakaoSdk().then((k) => { if (k?.Share && isLocalHost()) getKakaoBannerUrl(k, null); });
  }, []);

  // 안내 문구는 3.5초 뒤 자동으로 숨김
  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  // 1-2. 엔딩 영상 재료
  useEffect(() => {
    let alive = true;
    client.get(`/api/memorials/${lifeId}/film`)
      .then((resp) => { if (alive) setFilm(resp.data); })
      .catch(() => { if (alive) setFilm(false); });
    return () => { alive = false; };
  }, [lifeId, filmTick]);

  // 1-3. 영상 순서표
  const plan = useMemo(() => {
    if (!film?.result || !film?.film) return null;
    try {
      return buildFilm(film.result, { ...film.film, wear: film.wear });
    } catch (e) {
      console.warn("전시 작품 순서표를 만들지 못했어요.", e);
      return null;
    }
  }, [film]);

  const exhibit = useMemo(() => (room && film !== null ? exhibitWorks(plan, film?.wear, room, film?.result) : null), [room, film, plan]);
  const works = exhibit?.works ?? [];

  // 작품 수가 줄어들어 번호가 넘치면 0번으로 보고 그림 (effect 없이 계산)
  const shownWork = activeWork < works.length ? activeWork : 0;

  // 01 전시실 자동 넘김 (마우스 올림 · 스토리/영상 재생 중에는 잠시 멈춤)
  useEffect(() => {
    if (tab !== "hall" || !autoSlide || wallPaused || storyAt !== null || playing || works.length <= 1) {
      return undefined;
    }
    const id = setInterval(() => {
      setActiveWork((i) => (i + 1) % works.length);
    }, AUTO_SLIDE_MS);
    return () => clearInterval(id);
  }, [tab, autoSlide, wallPaused, storyAt, playing, works.length]);

  // 활성 작품을 전시실 벽 가운데로 부드럽게 이동 (세로 스크롤은 건드리지 않음)
  useEffect(() => {
    if (tab !== "hall") return;
    const wall = wallRef.current;
    const card = workRefs.current[shownWork];
    if (!wall || !card) return;
    const targetLeft = card.offsetLeft + card.offsetWidth / 2 - wall.clientWidth / 2;
    wall.scrollTo({ left: Math.max(0, targetLeft), behavior: "smooth" });
  }, [shownWork, tab, works.length]);

  const moveWork = (delta) => {
    if (works.length === 0) return;
    setActiveWork((i) => ((i < works.length ? i : 0) + delta + works.length) % works.length);
  };

  const goLogin = () => navi("/login", { state: { message: "로그인하고 다시 해 주세요.", background: location } });

  // 전시 열기
  const openRoom = async (message) => {
    try {
      await client.post(`/api/memorials/${lifeId}/open`, { message });
      setNotice("");
      load();
      return { ok: true, error: "" };
    } catch (e) {
      if (e.response?.status === 401) { goLogin(); return { ok: false, error: "" }; }
      return { ok: false, error: formatErrorMsg(e, "전시를 열지 못했어요.") };
    }
  };

  // 전시 닫기
  const closeRoom = async () => {
    try {
      await client.delete(`/api/memorials/${lifeId}/open`);
      setNoticeErr(false); setNotice("전시를 닫았어요.");
      load();
    } catch (e) {
      if (e.response?.status === 401) return goLogin();
      setNoticeErr(true); setNotice("전시를 닫지 못했어요. 잠시 뒤 다시 해 주세요.");
    }
  };

  // 2. 꽃 남기기 (= 서버의 '촛불', 회원당 1번 — 남긴 뒤에는 다시 못 누름)
  const sendFlower = async () => {
    if (!isLogin) return goLogin();
    if (flowerBusy || !room?.opened || room.myCandle) return;
    setFlowerBusy(true);
    try {
      const resp = await client.post(`/api/memorials/${lifeId}/candle`);
      const count = Number(resp.data.tributeCount);
      // 꽃밭에 걸어올 캐릭터 = 내가 지금 하고 있는 인생 (없으면 null → 기본 캐릭터)
      if (Number.isFinite(count)) setGivers((g) => ({ ...g, [count]: resp.data.giver ?? null }));
      setRoom((prev) => (prev ? { ...prev, myCandle: true, tributeCount: Number.isFinite(count) ? count : prev.tributeCount + 1 } : prev));
    } catch (e) {
      if (e.response?.status === 401) return goLogin();
      if (e.response?.status === 400 && e.response?.data?.message === "이미 촛불을 켰어요.") {
        setRoom((prev) => (prev ? { ...prev, myCandle: true } : prev));
      } else {
        setNoticeErr(true);
        setNotice("꽃을 남기지 못했어요. 잠시 뒤 다시 해 주세요.");
      }
    } finally {
      setFlowerBusy(false);
    }
  };

  // 3. 관람객 방명록 남기기
  const sendComment = async (content) => {
    if (!isLogin) { goLogin(); return { ok: false, error: "" }; }
    try {
      await client.post(`/api/memorials/${lifeId}/comments`, { content });
      load();
      return { ok: true, error: "" };
    } catch (e) {
      if (e.response?.status === 401) { goLogin(); return { ok: false, error: "" }; }
      return { ok: false, error: formatErrorMsg(e, "방명록을 남기지 못했어요.") };
    }
  };

  const send = async () => {
    const content = text.trim();
    if (!content || writeBusy) return;
    setWriteBusy(true);
    setWriteErr("");
    const res = await sendComment(content);
    if (res?.ok) setText("");
    else if (res?.error) setWriteErr(res.error);
    setWriteBusy(false);
  };

  // 4. 내 방명록 지우기
  const deleteComment = async (commentId) => {
    try {
      await client.delete(`/api/memorials/comments/${commentId}`);
      load();
    } catch (e) {
      if (e.response?.status === 401) return goLogin();
      setNoticeErr(true); setNotice("방명록을 지우지 못했어요.");
    }
  };

  // 5. 카카오톡 공유
  const shareKakao = async () => {
    if (!room?.mine) return;
    const url = room.opened ? shareUrl(`/memorial/${lifeId}`) : shareUrl(`/result/${lifeId}?detail=1`);
    const title = room.opened ? `${room.name} 회고전 · 인생 전시회` : `${room.name}의 인생 기록`;
    const years = `${room.birthYear}–${room.deathYear} · ${room.deathAge}세`;
    const desc = room.message ? `“${room.message}” (${years})` : `${room.birthCountryName}에서 시작된 이야기 (${years})`;

    const kakao = await loadKakaoSdk();
    if (kakao?.Share) {
      const bannerUrl = isLocalHost()
        ? await getKakaoBannerUrl(kakao, null)
        : `${window.location.origin}/share-banner.jpg`;
      kakao.Share.sendDefault({
        objectType: "feed",
        content: {
          title,
          description: desc,
          ...(bannerUrl ? { imageUrl: bannerUrl, imageWidth: 800, imageHeight: 450 } : {}),
          link: { mobileWebUrl: url, webUrl: url },
        },
        ...(room.opened ? { social: { likeCount: room.tributeCount, commentCount: room.comments.length, viewCount: room.viewCount } } : {}),
        buttons: [
          { title: room.opened ? "💐 전시 보러 가기" : "💐 인생 보러 가기", link: { mobileWebUrl: url, webUrl: url } },
        ],
      });
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title, text: desc, url });
        return;
      } catch {
        // 공유 창을 닫은 경우 링크 복사로 이어짐
      }
    }
    try {
      await navigator.clipboard.writeText(`${title}\n${desc}\n${url}`);
      setNoticeErr(false); setNotice("공유 링크를 복사했어요! 카카오톡에 붙여넣어 공유해 보세요.");
    } catch {
      setNoticeErr(true); setNotice("링크를 복사하지 못했어요.");
    }
  };

  if (loadError) return <main className={`page ${s.page}`}><p className={s.empty}>전시를 불러오지 못했어요.</p></main>;
  if (!room) return <main className={`page ${s.page}`}><p className={s.empty}>전시실 불을 켜는 중…</p></main>;

  const canPlay = !!film && !!plan;
  const filmData = film ? { ...film.film, wear: film.wear } : null;
  const poster = works[0]?.v ?? null;

  // 마지막 작품 글
  const family = film?.film?.life?.family;
  const farewell = family ? funeralText(family) : null;
  const days = Math.round(room.deathAge * 365.25);

  return (
    <main className={`page ${s.page}`}>
      {/* 위 길 표시 */}
      <div className={s.crumb}>
        <Link to="/memorial">인생 전시회</Link>
        <span>›</span>
        <b>{room.name} 회고전</b>
      </div>

      {/* 상단 알림 토스트 */}
      {notice && (
        <p className={noticeErr ? `${s.notice} ${s.noticeErr}` : s.notice} role={noticeErr ? "alert" : "status"}>
          {notice}
        </p>
      )}

      {/* ── 전시장 본체 (표지 · 탭 · 섹션) ── */}
      <div className={s.museum}>
        {/* 회고전 표지 */}
        <MemorialSide
          room={room}
          film={film}
          works={works}
          onStory={(i) => works.length > 0 && setStoryAt(i)}
          onFlower={sendFlower}
          onOpen={openRoom}
          onCloseRoom={closeRoom}
          onRecord={() => navi(`/result/${lifeId}?detail=1`)}
          onShare={shareKakao}
          givers={givers}
        />

        {/* 탭: 누르면 이 칸 안에서 내용이 바뀜 */}
        <nav className={s.tabs} role="tablist" aria-label="전시 안내">
          {TABS.map((tb) => (
            <button
              key={tb.key}
              type="button"
              role="tab"
              aria-selected={tab === tb.key}
              className={tab === tb.key ? `${s.tab} ${s.tabOn}` : s.tab}
              onClick={() => setTab(tb.key)}
            >
              <b>{tb.no}</b> {tb.label}
              {tb.key === "guest" && <small>{room.comments.length}</small>}
            </button>
          ))}
        </nav>

        {/* 01 전시실: 자동 슬라이드 캐러셀 (현재 작품은 확대 + 포커스) */}
        {tab === "hall" && (
          <section className={s.tabPanel}>
            <SectionHead
              no="01"
              title="전시실"
              desc={exhibit ? `작품 ${works.length}점 · 자동으로 넘어가며, 가운데 작품을 누르면 스토리로 감상해요` : "작품을 거는 중…"}
              right={works.length > 1 && (
                <div className={s.wallNav}>
                  <button
                    type="button"
                    className={s.wallPlayBtn}
                    onClick={() => setAutoSlide((v) => !v)}
                    aria-label={autoSlide ? "자동 넘김 멈춤" : "자동 넘김 재생"}
                    title={autoSlide ? "자동 넘김 멈춤" : "자동 넘김 재생"}
                  >
                    {autoSlide ? "⏸" : "▶"}
                  </button>
                  <button type="button" onClick={() => moveWork(-1)} aria-label="이전 작품">‹</button>
                  <button type="button" onClick={() => moveWork(1)} aria-label="다음 작품">›</button>
                </div>
              )}
            />
            <div
              ref={wallRef}
              className={s.wall}
              onMouseEnter={() => setWallPaused(true)}
              onMouseLeave={() => setWallPaused(false)}
              onTouchStart={() => setWallPaused(true)}
              onTouchEnd={() => setWallPaused(false)}
            >
              {works.map((w, i) => {
                const isActive = i === shownWork;
                return (
                  <button
                    key={i}
                    ref={(el) => { workRefs.current[i] = el; }}
                    type="button"
                    className={`${s.work} ${isActive ? s.workActive : s.workSide}`}
                    aria-current={isActive ? "true" : undefined}
                    onClick={() => (isActive ? setStoryAt(i) : setActiveWork(i))}
                  >
                    <span className={s.frame}>
                      {w.v ? <MemorialScene v={w.v} live={isActive && !wallPaused} /> : <span className={s.frameBlank}>{w.age}세</span>}
                    </span>
                    <span className={s.plaque}>
                      <span className={s.plaqueTop}>
                        <b>제{i + 1}관{w.label ? ` · ${w.label}` : ""} · {w.age}세</b>
                        {isActive && <span className={s.plaqueHint}>스토리 ▶</span>}
                      </span>
                      <small>{w.text}</small>
                      <em>{w.year}년</em>
                    </span>
                  </button>
                );
              })}
            </div>
            {works.length > 1 && (
              <div className={s.slideDots} aria-label="작품 순서">
                {works.map((w, i) => (
                  <button
                    key={i}
                    type="button"
                    className={i === shownWork ? `${s.slideDot} ${s.slideDotOn}` : s.slideDot}
                    onClick={() => setActiveWork(i)}
                    aria-label={`${i + 1}번 작품 (${w.age}세)`}
                  />
                ))}
                <span className={s.slideCount}>{shownWork + 1} / {works.length}</span>
              </div>
            )}
          </section>
        )}

        {/* 02 상영관 */}
        {tab === "film" && (
          <section className={s.tabPanel}>
            <SectionHead no="02" title="상영관" desc={`${room.birthYear}년 첫 장면부터 ${room.deathYear}년 작별까지, 한 편의 영상으로`} />
            <button type="button" className={s.screen} onClick={() => canPlay && setPlaying(true)} disabled={!canPlay}>
              {poster && <MemorialScene v={poster} className={s.fill} />}
              <span className={s.play}>{canPlay ? "▶ 상영 시작" : film === null ? "필름을 준비하는 중…" : "상영할 필름이 없어요"}</span>
            </button>
          </section>
        )}

        {/* 03 마지막 작품: 다듬은 기억 피드 카드 */}
        {tab === "last" && (
          <section className={s.tabPanel}>
            <SectionHead no="03" title="마지막 작품" desc="이 회고전의 마지막 기록 한 장" />
            <article className={s.post}>
              <header className={s.postHead}>
                <MemorialPortrait gender={film?.film?.life?.gender} age={room.deathAge} costume={film?.wear} className={s.postFace} />
                <div className={s.postWho}>
                  <b>{room.name}</b>
                  <span>{room.deathYear}년 · {room.deathCountryName}</span>
                </div>
                <span className={s.postTag}>FINAL ARCHIVE</span>
              </header>

              <div className={s.postPic}>
                {exhibit?.farewell ? (
                  <MemorialScene v={exhibit.farewell} live />
                ) : (
                  <MemorialFuneral gender={film?.film?.life?.gender} age={room.deathAge} costume={film?.wear} />
                )}
              </div>

              <div className={s.postBody}>
                {/* 액션 바 */}
                <div className={s.postActs}>
                  <button
                    type="button"
                    className={`${s.postActBtn} ${room.myCandle ? s.postActDone : ""}`}
                    onClick={sendFlower}
                    disabled={flowerBusy || !room.opened || room.myCandle}
                    aria-label={room.myCandle ? "이미 꽃을 남겼어요" : "꽃 남기기"}
                  >
                    <span>💐</span>
                    <b>{room.myCandle ? "꽃을 남겼어요" : "꽃 남기기"}</b>
                    {room.opened && <small>{room.tributeCount}</small>}
                  </button>
                  <button
                    type="button"
                    className={s.postActBtn}
                    onClick={() => setTab("guest")}
                    aria-label="방명록으로 이동"
                  >
                    <span>💬</span>
                    <b>방명록</b>
                    <small>{room.comments.length}</small>
                  </button>
                  {room.mine && (
                    <button
                      type="button"
                      className={`${s.postActBtn} ${s.postActRight}`}
                      onClick={shareKakao}
                      aria-label="카카오톡 공유"
                    >
                      <span>↗</span>
                      <b>공유</b>
                    </button>
                  )}
                </div>

                {/* 작별 서사 */}
                <div className={s.postStory}>
                  <p className={s.postLead}>
                    <strong>{room.name}</strong> {farewell ? farewell.title : room.last.mourners || "이야기는 여기서 막을 내렸습니다."}
                  </p>
                  {farewell && <p className={s.postMore}>{farewell.people}</p>}
                  <div className={s.postMetaRow}>
                    <span>⏳ {room.deathAge}년 · 약 {days.toLocaleString()}일의 여정</span>
                    {(room.last.lines ?? []).map((l, idx) => <span key={idx}>🌏 {l}</span>)}
                  </div>
                </div>

                {/* 방명록 미리보기 */}
                {room.opened && room.comments.length > 0 && (
                  <div className={s.postComments}>
                    <div className={s.postCommentsHead}>
                      <span>최근 관람 소감</span>
                      {room.comments.length > 2 && (
                        <button type="button" className={s.postAll} onClick={() => setTab("guest")}>
                          {room.comments.length}개 모두 보기 ›
                        </button>
                      )}
                    </div>
                    {room.comments.slice(0, 2).map((c) => (
                      <p key={c.commentId}><b>{c.nickname}</b> {c.content}</p>
                    ))}
                  </div>
                )}

                <footer className={s.postFoot}>
                  <time className={s.postTime}>{room.birthYear} – {room.deathYear}</time>
                  <span className={s.postLoc}>{room.birthCountryName} → {room.deathCountryName}</span>
                </footer>
              </div>
            </article>
          </section>
        )}

        {/* 04 관람객 방명록: 글 목록을 위에, 작성 폼을 아래에 */}
        {tab === "guest" && (
          <section className={s.tabPanel}>
            <SectionHead
              no="04"
              title="관람객 방명록"
              desc={room.comments.length ? `${room.comments.length}개의 관람 소감이 남아 있어요` : "첫 관람 소감을 남겨 주세요"}
            />
            <div className={s.paper}>
              {!room.opened ? (
                <p className={s.muted}>전시가 열리면 방명록을 남길 수 있어요.</p>
              ) : (
                <>
                  {/* 위: 정돈된 방명록 글 목록 */}
                  <MemorialCommentList key={room.comments[0]?.commentId ?? "none"} list={room.comments} onDelete={deleteComment} />

                  {/* 아래: 방명록 남기기 영역 */}
                  <div className={s.composer}>
                    <div className={s.composerHead}>
                      <b>관람 소감 남기기</b>
                      {isLogin && <span className={s.charCount}>{text.length} / 100</span>}
                    </div>
                    {isLogin ? (
                      <>
                        <Chips items={QUICK.map((q) => ({ value: q, label: q }))} selected={text} onPick={(v) => { setText(v); setWriteErr(""); }} />
                        <div className={s.write}>
                          <input
                            className="input"
                            value={text}
                            maxLength={100}
                            placeholder="전시를 본 소감을 한 줄로 남겨 보세요 (100자)"
                            onChange={(e) => { setText(e.target.value); if (writeErr) setWriteErr(""); }}
                            onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && send()}
                          />
                          <Button type="primary" disabled={writeBusy || !text.trim()} onClick={send}>
                            {writeBusy ? "남기는 중…" : "남기기"}
                          </Button>
                        </div>
                        {writeErr && <p className={s.writeErr} role="alert">{writeErr}</p>}
                      </>
                    ) : (
                      <p className={s.muted}>
                        <Link to="/login" state={{ background: location }} className="gold">로그인</Link>하면 방명록을 남길 수 있어요.
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          </section>
        )}
        {/* 전시장 출구 (박스 안 하단 통합 푸터) */}
        <footer className={s.exit}>
          <p>다음 전시의 주인공은 어느 나라, 어떤 집에서 태어날까요?</p>
          <div className={s.exitActs}>
            <Button type="primary" className={`${s.bsBtn} ${s.ctaPrimary}`} onClick={() => navi("/")}>내 인생 시작하기</Button>
            <Button className={`${s.bsBtn} ${s.subAction}`} onClick={() => navi("/memorial")}>다른 전시 보러 가기 ›</Button>
          </div>
        </footer>
      </div>

      {/* 스토리 */}
      {storyAt !== null && works.length > 0 && (
        <MemorialStory room={room} film={film} works={works} start={storyAt} onClose={() => setStoryAt(null)} onFlower={sendFlower} />
      )}

      {/* 상영관 */}
      {playing && canPlay && (
        <EndingFilm lifeId={room.lifeId} result={film.result} filmData={filmData} onClose={() => setPlaying(false)} />
      )}
    </main>
  );
}

export default MemorialRoomPage;
