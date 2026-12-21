import { useState } from "react";
import Button from "../../common/ui/Button";
import MemorialFinalPicker from "./MemorialFinalPicker";
import MemorialFlag from "./MemorialFlag";
import MemorialGarden from "./MemorialGarden";
import MemorialPortrait from "./MemorialPortrait";
import { lookOf } from "./memorialData";
import s from "./MemorialRoom.module.css";

// 깔끔한 2026 스타일 인라인 아이콘 (OS 이모지 대신 균일한 라인 아이콘)
function IconFlower() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="10" r="2.2" />
      <path d="M12 7.8c0-2.1 1.4-3.8 2.8-3.3 1.4.5 1.3 2.7-.4 4" />
      <path d="M12 7.8c0-2.1-1.4-3.8-2.8-3.3-1.4.5-1.3 2.7.4 4" />
      <path d="M14.2 10c2.1 0 3.8 1.4 3.3 2.8-.5 1.4-2.7 1.3-4-.4" />
      <path d="M9.8 10c-2.1 0-3.8 1.4-3.3 2.8.5 1.4 2.7 1.3 4-.4" />
      <path d="M12 12.4V20" />
      <path d="M12 16.5c1.8 0 3.2-1 3.5-2.5" />
    </svg>
  );
}
function IconPlay() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
      <path d="M7.5 5.6c0-.9 1-1.4 1.8-.9l9.6 6.4c.7.4.7 1.4 0 1.8l-9.6 6.4c-.8.5-1.8 0-1.8-.9V5.6Z" />
    </svg>
  );
}
function IconBook() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z" />
      <path d="M8 7h8M8 11h6" />
    </svg>
  );
}
function IconShare() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 5h5v5" />
      <path d="M10 14 19 5" />
      <path d="M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4" />
    </svg>
  );
}

// 회고전 표지 (미술관 맨 위) — 왼쪽: 대표 회화 작품 / 오른쪽: 이름 · 소개 · 벤토 지표 카드 3개 · 버튼
//   안 열린 내 전시면 → 한 줄 소개 입력 + [전시 열기] (= 서버의 '추모관 열기')
//   열린 내 전시면 → [내 전시 닫기] (= 서버의 '추모관 닫기')
function MemorialSide({ room, film, works = [], farewell = null, givers, onStory, onFlower, onOpen, onRecord, onShare }) {
  const [message, setMessage] = useState("");
  const [finalWork, setFinalWork] = useState(null); // 마지막 작품 (null = 작별 장면, 12/21)
  const [openError, setOpenError] = useState(""); // 전시 열기 실패 안내 (금칙어 등)
  const [busy, setBusy] = useState(false); // 서버 처리 중 (연속 클릭 막기)
  const look = lookOf(room, film); // 주인공 모습 (모르면 null → 그리지 않음, 12/21)
  // 가장 빛나는 순간 후보: 그림 있는 작품(엔딩 영상 장면)만 (12/21)
  //   영상 재료를 못 받았으면 글 작품뿐인데, 그 번호는 나중에 영상 장면 목록과 달라지므로 고르지 못하게 함
  const pickable = works.some((w) => w.v) ? works : [];

  const run = async (action) => {
    if (busy) return;
    setBusy(true);
    await action();
    setBusy(false);
  };

  // 꽃 자리 벽에 걸 작품 3점: 전시실 작품 중 처음 · 가운데 · 마지막
  const withPic = works.filter((w) => w.v);
  const art = withPic.length === 0 ? [] : [withPic[0], withPic[Math.floor((withPic.length - 1) / 2)], withPic[withPic.length - 1]].map((w) => w.v);

  const submitOpen = () => {
    if (!message.trim()) return;
    run(async () => {
      const res = await onOpen(message.trim(), finalWork);
      if (res?.ok) {
        setMessage("");
        setOpenError("");
      } else if (res?.error) {
        setOpenError(res.error);
      }
    });
  };

  return (
    <section className={s.hero}>
      {/* 왼쪽: 미술관 벽에 걸린 진짜 회고전 대표 작품 (와이어 · 픽처 라이트 · 입체 액자 · 매트보드 · 회화 캔버스 · 벽면 캡션) */}
      <div className={s.heroArt}>
        <div className={s.galleryRig}>
          {/* 천장 레일에서 내려오는 미세 와이어 2줄 */}
          <span className={s.hangWire} aria-hidden="true" />
          <span className={s.hangWire} aria-hidden="true" />

          {/* 액자 위 미술관 픽처 라이트 (황동/브론즈 조명 바) */}
          <div className={s.galleryLamp} aria-hidden="true">
            <span className={s.lampArm} />
            <span className={s.lampBar} />
            <span className={s.lampBeam} />
          </div>

          {/* 3D 입체 미술관 액자 + 깊은 파스파르투 매트보드 + 회화 캔버스 */}
          <figure className={s.artworkWrap}>
            <div className={s.artworkFrame}>
              <div className={s.artworkMat}>
                <div className={s.artworkBevel}>
                  <div className={s.artworkCanvas}>
                    {/* 회화 배경 SVG (라이트: 노을빛 풍경 / 다크: 밤하늘 별빛 풍경 자동 전환) */}
                    <svg className={s.canvasBg} viewBox="0 0 160 200" preserveAspectRatio="none" aria-hidden="true">
                      <defs>
                        <linearGradient id={`artSky-${room.lifeId}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--art-sky-1)" />
                          <stop offset="58%" stopColor="var(--art-sky-2)" />
                          <stop offset="100%" stopColor="var(--art-sky-3)" />
                        </linearGradient>
                        <radialGradient id={`artGlow-${room.lifeId}`} cx="50%" cy="44%" r="42%">
                          <stop offset="0%" stopColor="var(--art-glow)" stopOpacity="0.9" />
                          <stop offset="100%" stopColor="var(--art-glow)" stopOpacity="0" />
                        </radialGradient>
                      </defs>
                      <rect width="160" height="200" fill={`url(#artSky-${room.lifeId})`} />
                      {/* 아치형 클래식 초상 빛무리 */}
                      <circle cx="80" cy="78" r="56" fill={`url(#artGlow-${room.lifeId})`} />
                      <circle cx="118" cy="42" r="14" fill="var(--art-orb)" opacity="0.85" />
                      {/* 은은한 구름 / 별빛 점 */}
                      <g fill="var(--art-speck)" opacity="0.65">
                        <rect x="24" y="24" width="2" height="2" />
                        <rect x="48" y="18" width="2" height="2" />
                        <rect x="92" y="26" width="2" height="2" />
                        <rect x="136" y="30" width="2" height="2" />
                        <rect x="34" y="54" width="2" height="2" />
                        <rect x="128" y="64" width="2" height="2" />
                      </g>
                      <g fill="var(--art-cloud)" opacity="0.55">
                        <rect x="16" y="42" width="32" height="4" rx="2" />
                        <rect x="22" y="38" width="20" height="4" rx="2" />
                        <rect x="96" y="58" width="38" height="4" rx="2" />
                        <rect x="106" y="54" width="22" height="4" rx="2" />
                      </g>
                      {/* 먼 산 · 언덕 실루엣 */}
                      <path d="M0 144 Q42 120 84 138 T160 132 L160 200 L0 200 Z" fill="var(--art-hill-1)" />
                      <path d="M0 156 Q48 138 98 152 T160 148 L160 200 L0 200 Z" fill="var(--art-hill-2)" />
                      {/* 캐릭터가 딛고 선 회화 바닥면 */}
                      <rect x="0" y="164" width="160" height="36" fill="var(--art-ground)" />
                      <ellipse cx="80" cy="174" rx="34" ry="6" fill="var(--art-shadow)" opacity="0.28" />
                    </svg>

                    {/* 캔버스 속 주인공 초상 */}
                    {look && (
                      <MemorialPortrait
                        gender={look.gender}
                        age={room.deathAge}
                        costume={look.costume}
                        showRide
                        className={s.heroFace}
                      />
                    )}

                    {/* 캔버스 결 + 우측 하단 작은 서명 연도 */}
                    <span className={s.canvasGrain} aria-hidden="true" />
                    <span className={s.canvasSign} aria-hidden="true">
                      {room.birthYear}–{room.deathYear}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* 액자 아래: 미술관 벽 캡션처럼 입구 한마디 (12/21 — 버튼과 자리 바꿈) */}
            {room.message && (
              <figcaption className={s.wallNote}>
                <span className={s.wallNoteEyebrow}>첫인사</span>
                <p className={s.wallNoteBody}>
                  <span className={s.wallNoteQ} aria-hidden="true">“</span>
                  {room.message}
                  <span className={s.wallNoteQ} aria-hidden="true">”</span>
                </p>
                <span className={s.wallNoteSign}>{room.name} 회고전 · CURATOR&apos;S NOTE</span>
              </figcaption>
            )}
          </figure>
        </div>
      </div>

      {/* 오른쪽: 전시 소개 · 통계 · 타임라인 · 액션 */}
      <div className={s.heroText}>
        <p className={s.eyebrow}>
          RETROSPECTIVE · 회고전
          <span className={room.opened ? s.live : s.ready}>{room.opened ? "전시 중" : "전시 준비 중"}</span>
        </p>
        <h1 className={s.heroTitle}>
          {room.name}
          <span className={s.heroYears}>{room.birthYear} – {room.deathYear}</span>
        </h1>

        {/* 정보 칩: 나이 · 나라 · 한 일 (12/21 다듬음) */}
        <ul className={s.heroChips}>
          {/* 향년: 작은 "향년" | 굵은 숫자 + 세 (12/21 다시) */}
          <li className={s.chipAge}>
            <span className={s.chipLabel}>향년</span>
            <span className={s.chipAgeNum}><b>{room.deathAge}</b>세</span>
          </li>
          {/* 나라: 마지막(세상을 떠난) 나라만 (12/21) */}
          <li className={s.chipCountry}>
            <MemorialFlag cc={room.deathCountry ?? film?.film?.life?.currentCountry} />
            <span>{room.deathCountryName}</span>
          </li>
          {room.summary && <li className={s.chipSum}>{room.summary}</li>}
        </ul>

        {/* 감상 버튼: 칩 바로 밑 (12/21 — 입구 한마디와 자리 바꿈) */}
        <div className={s.heroCtas}>
          <Button className={`${s.bsBtn} ${s.ctaStory}`} onClick={() => onStory(0)} disabled={works.length === 0}>
            <IconPlay />
            <span>스토리로 보기</span>
            {works.length > 0 && <span className={s.btnPillSub}>{works.length}</span>}
          </Button>
          <Button className={`${s.bsBtn} ${s.subAction}`} onClick={onRecord}>
            <IconBook />
            <span>인생 기록</span>
          </Button>
          {room.mine && (
            <Button className={`${s.bsBtn} ${s.subAction}`} onClick={onShare}>
              <IconShare />
              <span>카카오톡 공유</span>
            </Button>
          )}
        </div>

        {/* 헌화 꽃 정원 칸 — 꽃을 누르면 이 공간 안에 꽃이 하나씩 피어남 */}
        {room.opened && (
          <div className={s.flowerGarden} role="region" aria-label="관람객이 남긴 꽃 공간">
            <div className={s.gardenHead}>
              <div className={s.gardenTitle}>
                <span className={s.gardenIcon}><IconFlower /></span>
                <b>꽃이 피어나는 자리</b>
                <span className={s.gardenCount}>{room.tributeCount.toLocaleString()}송이</span>
              </div>
              {/* 꽃 남기기 (한 사람당 한 번 — 남긴 뒤에는 다시 못 누름) */}
              <Button
                type="primary"
                size="sm"
                className={`${s.gardenBtn} ${room.myCandle ? s.flowerDone : ""}`}
                disabled={busy || room.myCandle}
                onClick={() => run(onFlower)}
              >
                <IconFlower />
                <span>{room.myCandle ? "꽃을 남겼어요" : "꽃 남기기"}</span>
              </Button>
            </div>

            <div
              className={`${s.gardenCanvas} ${room.myCandle ? "" : s.gardenCanPlant}`}
              onClick={() => !busy && !room.myCandle && run(onFlower)}
              role="button"
              tabIndex={room.myCandle ? -1 : 0}
              aria-disabled={room.myCandle}
              onKeyDown={(e) => {
                if (!busy && !room.myCandle && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  run(onFlower);
                }
              }}
              aria-label={room.myCandle ? "이미 꽃을 남겼어요" : "눌러서 꽃다발 남기기"}
            >
              {/* 전시장 + 주인공 (꽃을 남기면 그 사람 캐릭터가 꽃다발을 들고 걸어옴) */}
              <MemorialGarden
                count={room.tributeCount}
                seed={room.lifeId || 1}
                gender={look?.gender}
                age={room.deathAge}
                costume={look?.costume}
                ready={!!look}
                givers={givers}
                art={art}
              />

              {!room.myCandle && <span className={s.gardenHint}>+ 눌러서 꽃다발 남기기</span>}
            </div>
          </div>
        )}

        {/* 안 열린 내 전시: 한 줄 소개 쓰고 열기 */}
        {!room.opened && room.mine && (
          <div className={s.openBox}>
            <p>아직 나만 볼 수 있는 전시예요. 가장 빛나는 순간을 고르고, 관람객에게 건넬 첫인사를 쓰고 전시를 열어 주세요.</p>
            {/* 마지막 작품 고르기 (12/21) — 열 때 한 번만 고름 (열린 뒤에는 못 바꿈) */}
            <p className={s.pickTitle}>
              가장 빛나는 순간 고르기 <small>전시를 연 뒤에는 바꿀 수 없어요</small>
            </p>
            <MemorialFinalPicker works={pickable} farewell={farewell} value={finalWork} onChange={setFinalWork} disabled={busy} />
            {pickable.length === 0 && (
              <p className={s.pickNote}>
                {film === null ? "작품을 불러오는 중이에요…" : "작품 그림을 불러오지 못해서 지금은 작별 장면만 고를 수 있어요."}
              </p>
            )}
            <div className={s.openRow}>
              <input
                className="input"
                value={message}
                maxLength={100}
                placeholder="첫인사 (100자)"
                onChange={(e) => { setMessage(e.target.value); if (openError) setOpenError(""); }}
                onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && submitOpen()}
              />
              <Button type="primary" disabled={busy || !message.trim()} onClick={submitOpen}>
                전시 열기
              </Button>
            </div>
            {openError && <p className={s.writeErr} role="alert">{openError}</p>}
          </div>
        )}

        {/* 열린 내 전시 닫기 → 전시장 맨 아래 오른쪽 빨간 버튼으로 옮김 (12/21, MemorialRoomPage) */}
      </div>
    </section>
  );
}

export default MemorialSide;
