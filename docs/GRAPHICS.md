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
  K.buildingMeshes  // { walls, roofs, facade } 모든 건물이 메시 두 개로 합쳐져 있다
  K.trees           // { trunk, leaf } InstancedMesh
  K.tier            // "low" | "mid" | "high" (?gfx=low 로 강제)
});
KRPG.onFrame(dt => { ... });  // 매 프레임, 렌더 직전
KRPG.player.setLook(obj3d);   // 내 캐릭터 모양 바꾸기(발이 y=0, 앞이 +z)
```

## 건물 하나를 전용 모델로 바꾸는 방법(권장)
합친 메시에서 그 건물만 빼기는 번거로우니, `campus.json`에 손대지 말고 모델을 올린 뒤 합친 메시를 다시 만들거나, 해당 건물 칸을 숨기는 방식으로 한다. 지금 가장 쉬운 길:
1. `world.js`의 건물 루프 앞에 `KRPG.skipBuilding = (b) => b.d === "E14"` 같은 거르개를 두고(아직 없음, 필요하면 추가) 그 건물은 합친 메시에서 뺀다.
2. 전용 모델(GLB, 텍스처 1024 이하)을 `models/`에 넣고 `B.c`, `B.y0` 위치에 놓는다. 충돌은 바닥 다각형 `p`를 그대로 쓰므로 모델이 다각형과 대략 맞으면 된다.
3. 큰 모델은 플레이어가 가까이(예: 300m) 올 때 불러온다(첫 화면 용량 예산).

## 지켜 줄 것
- 휴대폰(`?gfx=low`) 30fps, 데스크톱 60fps. 그리기 호출을 늘리지 않기(재질 공유, 병합, InstancedMesh). 그림자, 후처리는 `K.tier`에 따라.
- 텍스처는 1024px 이하 JPEG. 거리뷰, 지도 앱 3D 화면을 본떠 만들지 않기(약관). 사진은 재사용 허가된 것만, 출처는 `docs/CREDITS.md`.
- 일반 시야(데스크톱 700m, 휴대폰 450m) 안에서는 건물 부품을 숨기지 않기. LOD는 그 밖에서만.
- 확인: `node tests/run.js tests/boot.js /tmp/out` 가 통과하고 스크린샷(`/tmp/out/*.png`)이 정상인지.
