# 그래픽 작업 안내 (Astra 등 외부 도구로 작업할 때)

게임 로직과 그래픽이 부딪히지 않게, 그래픽은 아래 고리(window.KRPG)로 붙이면 된다. 새 파일(예: `gfx-buildings.js`)을 만들고 `index.html`의 `main.js` 앞에 `<script>` 한 줄을 더한다.

## 좌표
- 미터 단위, 원점은 `tools/site.json`의 origin(127.3610E, 36.3700N). **x = 동쪽, z = 남쪽, y = 위**.
- 땅 높이: `KRPG.hAt(x, z)` (해발에서 `KRPG.BASE`를 뺀 값). 위경도 → 게임 좌표: `x = (lon - 127.361) * 111320 * cos(36.37°)`, `z = -(lat - 36.37) * 110574`.
- 건물: `KRPG.buildings[]` = `{ i, b, p, c, y0, top, box }`
  - `b` = campus.json 원본(`n` 이름, `en`, `d` 건물 번호 E3/N1, `fl` 층, `h` 높이, `k` 종류 lecture/lab/dorm/food/library/club/admin/other, `in` 캠퍼스 안?)
  - `p` 바닥 다각형(반시계, [x,z]), `c` 중심, `y0` 벽 아래 높이, `top` 지붕 높이

## 고리
```js
KRPG.onBuilt(K => {          // 세계가 다 세워진 직후 한 번
  K.scene, K.camera, K.renderer, K.sun, K.hemi   // three.js r160 객체(UMD, window.THREE)
  K.ground          // 지형 메시, K.groundCanvas/K.groundTexture 바닥 그림(캔버스)
  K.buildingMeshes  // { walls, roofs, facade } 캠퍼스 밖 건물의 벽과 지붕, 창문 재질
  K.buildingMeshes.campus // 교내 외벽, 인스턴스 창호, 간판 메시 목록
  K.trees           // { trunk, leaf } InstancedMesh
  K.tier            // "low" | "mid" | "high" (?gfx=low 로 강제)
});
KRPG.onFrame(dt => { ... });  // 매 프레임, 렌더 직전
KRPG.player.setLook(obj3d);   // 내 캐릭터 모양 바꾸기(발이 y=0, 앞이 +z)
```

## 캠퍼스 지면과 도로

`K.hAt(x,z)`는 렌더링한 DEM 삼각면의 높이(m)다. 캐릭터·차량처럼 도로 위에 놓는 물체에는 `K.walkHeightAt(x,z)`를 쓴다. `K.roadAt(x,z)`는 해당 위치의 통행면 정보 `{type,surfaceY,bridge,waterCrossing}` 또는 `null`을 반환한다. 다리 위 캐릭터는 상판의 통행면을 따른다. 징검다리와 수면에 걸친 산책로에서는 `waterCrossing`으로 보행 가능 여부를 구분한다. 물 위의 물체에는 연못과 하천의 표면을 반환하는 `K.waterAt(x,z)`를 쓴다. 땅과 섬에서는 `null`이다.

도로·보도·주차장 경계를 그릴 때는 지면과 동일한 격자와 대각선에서 다각형을 나누는 `K.drapeGround(convexPolygon, emit)`을 사용한다. 각 점은 게임의 `[x,z]` 좌표다. 연석, 보도 줄눈, 차선은 미터 단위로 정의한다. 게임 카메라에서 같은 촬영 방향으로 비교한 위치와 근거는 [도로·보도 조사](realism-ground.md), 원본 데이터와 라이선스는 [그래픽 출처](CREDITS.md)에 있다.

## 교내 건물 외관 수정

[동측](realism-east.md), [북측](realism-north.md), [서측](realism-west.md), [번호 없는 부속동](realism-annex.md)의 대조 자료에서 건물을 찾는다. 각 구역의 `realism-*.js`에서 OSM way 번호, 건물명 또는 동 번호로 외관을 지정한다. 한 번호에 두 동이 있으면 개별 OSM 번호나 이름을 쓴다.

기본 외벽은 외곽선과 층수로 구성한다. `detail(ctx)`에는 정면에서 보는 사람 기준 오른쪽이 +x, 위가 +y, 건물 안쪽이 +z인 좌표를 넘긴다. `ctx.polygon`은 정면 벽의 중점을 원점으로 한 외곽선이다. `ctx.groundAt(x,z)`는 해당 지점의 1층 기준 상대 표고다. 경사에 묻히는 정면을 보행로나 광장에 맞출 때는 `anchor: "front"`로 정면 앞의 지표고를 사용한다. 출입구 위치를 아는 건물에는 세계 좌표 `anchor: [x,z]`를 지정한다. 이 좌표의 보행면 높이가 입면의 1층 기준과 지붕 높이에 함께 반영된다. 기본 학생은 발바닥에서 머리 끝까지 1.75m다. 문짝의 높이는 위쪽 고정 유리와 구분해서 이 학생과 비교한다. 계단과 참에는 `ctx.tread`를 사용해 발바닥과 단의 윗면을 맞춘다. 지상부가 열린 차양이나 공중 연결부는 `openPassage: true`로 표시하고, 보행을 막는 지주는 `ctx.pier`로 그린다. 전체를 직접 그리는 건물은 `custom: true`와 `detail`을 함께 지정한다.

`openings`에서 창 간격(`bay`, m), 한 칸에서 창이 차지하는 폭(`width`), 한 층에서의 창턱과 창 상단 위치(`sill`, `head`, 0~1)를 정한다. `sash`는 단창(`single`), 두 짝(`pair`), 세 짝(`triple`), 윗창이 있는 두 짝(`transom`)을 지원한다. `elevations.S`처럼 방위별로 또는 `elevations.front`로 정면만 값을 덮어쓸 수 있다. `ctx.face`와 `ctx.box`의 마지막 인자로 재질(`paint`, `brick`, `stone`, `panel`, `glass`, `corrugated`)을 지정할 수 있다.

OSM 관계형 건물의 외곽이나 중정을 정정할 때는 출처와 함께 `footprint.outer`, `footprint.holes`를 세계 좌표로 기록한다. 건물 찾기, 충돌, 미니맵도 이 외곽선을 사용한다. 건물 카드와 기존 저장 데이터는 원본 건물 ID로 연결된다. `node tests/run.js tests/realism.js /tmp/kaist-test`로 자료 연결과 중정 충돌을 검사할 수 있다.

## 지켜 줄 것
- 휴대폰(`?gfx=low`) 30fps, 데스크톱 60fps. 그리기 호출을 늘리지 않기(재질 공유, 병합, InstancedMesh). 그림자, 후처리는 `K.tier`에 따라.
- 텍스처는 1024px 이하 JPEG. 거리뷰, 지도 앱 3D 화면을 본떠 만들지 않기(약관). 사진은 재사용 허가된 것만, 출처는 `docs/CREDITS.md`.
- 일반 시야(데스크톱 700m, 휴대폰 450m) 안에서는 건물 부품을 숨기지 않기. LOD는 그 밖에서만.
- 확인: `node tests/run.js tests/boot.js /tmp/out` 가 통과하고 스크린샷(`/tmp/out/*.png`)이 정상인지.
