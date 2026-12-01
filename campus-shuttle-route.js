// KAIST Daejeon OLEV clockwise campus shuttle.
// Stop order, direction and street choices: https://www.kaist.ac.kr/site/kr/img/kaist/00de4.png
// The published map is schematic. Junctions below are shared vertices of the actual
// campus.json street polylines (metres east/south); platforms are on the boarding side.
(() => {
  "use strict";
  const junctions = [
    // Cafeteria, cherry-blossom road, Sports Complex and the turn towards E11.
    [-191.8,-382.7], [-143.1,-382.5], [-89.2,-387.1], [7.2,-386.8], [104,-289.6],
    [133.1,-260.4], [98.1,-232.2], [25.9,-179.6], [194.4,-78.4], [388.3,-118.9],
    // Medical Research Center, east of the playing field to the Clinic, then NNFC.
    [472.6,9.3], [623,-88.6], [759.7,59.4], [759.4,62.9], [641.2,139.5],
    [608.2,95.1], [550.6,127.9], [227.7,419.3],
    // West through the Main Gate junction along Kaiseo-ro. Stay on the main road at W1.
    [218.8,425.1], [-25.5,618.8], [-140.5,713.3], [-149,700.1], [-203.5,621.3],
    [-230,571.7], [-507.2,-162.3], [-345.5,-196.6], [-397.4,-250.7],
    [-419.2,-383.9], [-191.8,-382.7]
  ];

  // Each anchor picks the road opposite the official stop symbol. The setback is
  // measured from the bus lane to the platform, allowing for different road widths.
  const platforms = [
    ["N11", "학생식당", "Cafeteria", -157.5,-382.5, 3.5],
    ["N3", "스포츠컴플렉스", "Sports Complex", 95,-299, 5.2],
    ["E11", "창의학습관", "Creative Learning Building", 174.6,-81.4, 5.65],
    ["E7", "의과학연구센터", "Biomedical Research Center", 446,-31, 3.6],
    ["E21", "클리닉", "KAIST Clinic", 756,46, 2.7],
    ["E19", "(부설) NNFC", "National NanoFab Center", 522,269, 3.5],
    ["E1", "정문", "Main Gate", 263,401, 3.5],
    ["W1-1", "신소재공학동", "Materials Science and Engineering", 61,565, 3.5],
    ["KISTI", "KISTI", "KISTI", -219,592, 3.5],
    ["W4", "희망·다솜관", "Huimang and Dasom Dormitories", -430,195, 3.5],
    ["W11", "외국인교수아파트", "International Faculty Apartments", -486,-162.5, 3.5]
  ];

  window.KRPG.createShuttleRoute = (roads, makeRoute) => {
    const route = makeRoute("olev", roads, junctions);
    route.stops = platforms.map(([id,name,en,x,z,setback]) => {
      const s = route.nearest(x,z), lane = route.at(s);
      const before = route.at(s-2), after = route.at(s+2);
      const dx = after.x-before.x, dz = after.z-before.z, length = Math.hypot(dx,dz);
      return {id, name, en, s, x:lane.x-setback*dz/length, z:lane.z+setback*dx/length};
    });
    return route;
  };
})();
