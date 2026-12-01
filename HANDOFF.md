# HANDOFF: KAIST RPG

KAIST 대전 본원 3D 오픈월드 RPG. 관악 RPG(yj-yu/gwanak-rpg, 서울대)와 같은 방법(OSM + 고도 타일 → campus.json → three.js)으로 2026-11-30에 시작했다. 지금은 뼈대와 초기 작업 단계. 그래픽은 그래픽 담당이 Astra로 맡는다(`docs/GRAPHICS.md`).

## 지금 상태
- 공개 주소: https://yj-yu.github.io/kaist-rpg/ (main push → `.github/workflows/pages.yml` 배포)
- three.js r160 UMD(`three.min.js`), 빌드 도구 없음, 모듈은 `<script>`로 붙는 순수 JS.
- 들어 있는 것: 지형(고도 161x161), 바닥 그림(OSM 면, 길), 건물 675채(캠퍼스 안 171, 번호 97), 나무 InstancedMesh, 걷기/달리기/충돌, 3인칭 카메라, 휴대폰 막대, 건물 카드(E), 경험치와 레벨, 칭호, 탐험 퀘스트 10개, 알쓸신잡, 미니맵, 영어판(`?lang=en`), 품질 단계(`?gfx=low|mid|high`). 그리기 호출 약 12번.

## 파일
| 파일 | 내용 |
| --- | --- |
| `index.html` | 껍데기. 스크립트 순서: three, config, i18n, world, player, rpg, ui, main |
| `world.js` | `KRPG.buildWorld(D)`: 렌더러, 지형, 바닥 캔버스, 건물(벽 메시 1 + 지붕 메시 1), 나무, 빛, 건물 찾기 격자 |
| `player.js` | 캐릭터, 입력(키보드, 마우스, 터치), 충돌, 카메라, 위치 저장 `kaist.pos`, 이벤트 버스 `KRPG.on/emit` |
| `rpg.js` | XP, 레벨 곡선, 칭호, 퀘스트(건물 자료에서 자동 생성), 방문 처리. 저장 `kaist.rpg.v1` |
| `ui.js` | HUD, 퀘스트 칸, 미니맵, 알림, 건물 카드, 도움말 |
| `main.js` | 부팅 순서. 끝나면 `window.__g = KRPG` |
| `i18n.js` | `I18N.L(ko,en)`, `I18N.data(obj)` |
| `content/facts.json` | 학교 이야기와 건물 종류별 장면(ko + en) |
| `lore.js` | 장소에 붙은 로어. 건물 카드에 덧붙이고, 건물이 아닌 자리는 가까이 가면 발견. 로어 수첩(L). 저장 `kaist.lore.v1` |
| `poster-wall.js` | 신학관과 스포츠 컴플렉스 사이 내리막길의 벽과 동아리 포스터(제보받은 동아리 이름 4개와 지어낸 포스터 4개). 그리기 호출 2번, 보행 충돌은 `K.buildingAt` 보행 판정에 덧붙임 |
| `design-chairs.js` | 산업디자인학과동(N25) 앞 나무 의자 여섯 개(지어낸 모양). 그리기 호출 1번, 자리는 남쪽 벽 앞 LOTTE-KAIST 디자인센터 쪽 끝 |
| `n10-forecourt.js` | 교양분관(N10) 남쪽 앞마당(신학관에서 오는 쪽) 소품: 출입문, 벤치, 책상, 가로등, 관목, 벽돌 화단, 자전거 거치대, 그리고 실습동(N9)까지 보도를 덮는 지붕. 그리기 호출 1번 |
| `content/lore.json` | 로어 자료. `true`(출처 있는 사실)와 `tale`(지어낸 이야기), 건물 번호 `d` 또는 좌표 `c`에 붙인다. 출처 정리는 `docs/CONTENT.md` |
| `campus.json` | 지도 자료(tools/build_campus.py 생성물, 손으로 고치지 않음) |
| `tools/site.json` | 학교 설정: 원점, 범위(bbox), 캠퍼스 경계 OSM id |
| `tools/fetch_osm.py` | OSM API /map 타일 + Terrarium z15 고도 타일 받기 → data/raw(깃에 안 올림) |
| `tools/build_campus.py` | campus.json 만들기(건물 이름에서 "(E3)" 번호 분리, 종류 정규식, 고도 튀는 값 보정) |
| `tests/run.js`, `tests/boot.js` | Playwright 스모크(데스크톱, 휴대폰 영어판) |

## 멀티플레이

Node 서버는 게임 파일과 `/ws`를 같은 주소에서 제공합니다. GitHub Pages에서 별도 서버를 기본값으로 연결하려면 저장소의 Actions 변수 `KAIST_SERVER`에 공개 WSS 주소를 지정하고 Pages를 배포합니다. [서버 실행과 검증](server/README.md)

`net.js`는 원격 플레이어, 방 접속과 재접속, 주먹 타격과 체력을 처리합니다. `campus-session.js`는 보행자, 주변 차량, 오리의 상태를 방에 전달합니다. 방을 맡은 브라우저가 주변 AI를 진행하고 운전 중인 차량은 운전자가 조작합니다. 경험치, 퀘스트, 수배와 알바 진행은 각 플레이어의 게임에서 관리합니다.

## campus.json 스키마 (관악 RPG와 같음)
`origin [lon,lat]`, `bounds [x0,z0,x1,z1]`, `hm {n, v}`(북서에서 동쪽으로, 줄은 남쪽으로), `b` 건물 `{n,en,d,fl,h,hs,p,c,k,in,mat,col,rcol,osm}`, `r` 길 `{t,n,p,tu}`, `a` 면 `{t,n,p}`, `poi {t,n,en,c}`, `campus` 경계 다각형, `attr`.
저장 파일은 건물 번호(`d`)나 `osm` id로 건물을 가리킨다(배열 순서에 기대지 않기).

## 다음 할 일 (관악 RPG에서 효과 본 것 순서대로)
1. 그래픽: 랜드마크 전용 모델(본관 E14, 학술문화관 E9, 오리연못, 정문), 외벽 텍스처, 밤 창문, 하늘과 해 위치(대전 36.37N) — 그래픽 담당
2. 오리연못 거위, 오리 NPC와 "거위에게 길 비켜 주기" 같은 가벼운 이벤트
3. 셔틀(캠퍼스 순환), 식당 메뉴, 수업 시간표(공개 자료만)
4. 역할 고르기(학생, 대학원생, 교직원, 방문객)와 역할별 퀘스트
5. PWA(sw.js, manifest), 첫 화면 용량 예산 검사(tools/loadsize.js) — 관악 RPG에서 가져오기
