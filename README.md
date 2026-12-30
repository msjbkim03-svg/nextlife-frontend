# 환승인생 웹 화면 (Frontend)

아시아 48개 나라의 실제 통계로 한 사람의 일생을 살아 보는 웹 게임의 화면입니다. [www.nextlife.now](https://www.nextlife.now)에 배포했고, 지금은 상용화를 준비하고 있습니다. 제 개인 고도화(로그인 토큰, 채팅)를 팀원들의 고도화와 합친 버전입니다. 이 문서는 제가(김민승) 만든 기능을 중심으로 정리했습니다.

- **배포 주소**: https://www.nextlife.now
- **서버 저장소**: https://github.com/msjbkim03-svg/nextlife-backend

> **커밋 작성자 안내**: 이 저장소에서 `재영`으로 표시된 커밋은 모두 제가(김민승) 작성했습니다.

## 프로젝트 정보

| 항목 | 내용 |
|---|---|
| 기간 | 2026.11.16 ~ 12.09 (한국정보교육원 2차 팀 프로젝트), 이후 각자 고도화해서 합침 |
| 담당 | 3명 팀에서 요구사항 43개 중 21개 |
| 화면 | React 19, Vite 8, React Router 7, Axios |
| 실시간 통신 | STOMP over WebSocket |
| 배포 | Firebase Hosting |
| 수상 | 한국정보교육원 프로젝트 최우수상 |

## 내가 만든 화면

| 인생 전시회 | 전시실 |
|---|---|
| <img src="docs/exhibition.jpg" width="400" alt="인생 전시회 목록"> | <img src="docs/memorial-room.jpg" width="400" alt="전시실"> |

| 마을 채팅 | 코스튬 상점 |
|---|---|
| <img src="docs/village.png" width="400" alt="마을 채팅"> | <img src="docs/costume.png" width="400" alt="코스튬 상점"> |

| 로그인 | 회원가입 |
|---|---|
| <img src="docs/login.png" width="400" alt="로그인"> | <img src="docs/join.png" width="400" alt="회원가입"> |

| 기능 | 내용 | 코드 |
|---|---|---|
| 인생 전시회 | 목록, 자동으로 넘어가는 전시실, 방명록, 카카오톡 공유. 누가 꽃을 남기면 캐릭터가 꽃다발을 들고 걸어옴 | `src/pages/memorial` |
| 마을 채팅 | 말풍선, 접속자 이동, 끊기면 다시 연결, 장소별 대화 정원 안내 | `src/pages/chat` |
| 코스튬 상점 | 미리보기, 구매, 착용. 상품 그림 35종 중 28종 디자인 | `src/pages/costume` |
| 회원 | 가입, 로그인(구글, reCAPTCHA), 아이디·비밀번호 찾기 | `src/pages/login`, `join`, `find` |
| 마이페이지 | 정보 수정, 전생 기록, 특성 강화 | `src/pages/mypage` |
| 퀘스트 | 태어나기 전에 퀘스트 1~3개 고르기 | `src/pages/quest` |
| 관리자 | 회원 관리, 채팅·금칙어 관리 | `src/pages/admin/AdminMembers.jsx`, `AdminChat.jsx` |
| 토큰 재발급 | 요청 공통 처리와 로그인 유지 | `src/api/api.js` |

마을 배경과 이벤트, 메인·진행·결과 화면은 팀원이 만들었습니다.

## 문제와 해결

| 문제 | 해결 |
|---|---|
| 여러 요청이 동시에 만료되면 토큰을 여러 번 새로 받음 | 진행 중인 재발급 하나를 같이 기다리고, 받은 뒤 원래 요청을 한 번만 다시 보냄 |
| 탭 두 개가 같은 Refresh 쿠키를 동시에 써서 한쪽이 실패 | Web Locks API로 탭끼리 차례를 지키고, 다른 탭이 받아 둔 토큰이 있으면 그것을 사용 |
| 브라우저를 그냥 닫으면 마을에 캐릭터가 남음 | 창이 닫힐 때 `fetch`의 `keepalive`로 퇴장을 알림 |
| 전시를 빨리 넘기면 늦게 온 이전 응답이 화면을 덮음 | 지금 보는 전시 번호와 다른 응답은 버림 |

## 실행 방법

```bash
npm install
npm run dev      # http://localhost:5173
```

로컬 서버를 쓰려면 `.env.development.local`에 `VITE_API_URL=http://localhost:8080`을 적습니다. 없으면 배포 서버를 씁니다.

## 데이터 출처

UN World Population Prospects 2024 (CC BY 3.0 IGO), World Bank WDI (CC BY 4.0), UCDP/PRIO (CC BY 4.0), Gapminder (CC BY 4.0)

기획 참고: [80억 분의 1 (1in8b.life)](https://1in8b.life)
