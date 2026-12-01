// A paid shuttle run between the two mapped eastbound stops. Distances are metres.
(() => {
  "use strict";
  const K=window.KRPG, L=window.I18N.L;
  K.onBuilt(() => {
    const T=K.T, V=K.vehicles, P=K.player, route=V.shuttle.route, stops=route.stops;
    const fare=10, doorTime=.42;
    const home=stops[0], pond=stops[1], line=[];
    for (let s=home.s;s<pond.s;s+=5) line.push(route.at(s));
    line.push(route.at(pond.s));
    function heading(stop) {
      const a=route.at(stop.s-2), b=route.at(stop.s+2);
      return Math.atan2(b.x-a.x,b.z-a.z);
    }
    function roadside(stop,side,along) {
      const a=heading(stop);
      const x=stop.x+Math.cos(a)*side+Math.sin(a)*along;
      const z=stop.z-Math.sin(a)*side+Math.cos(a)*along;
      return new T.Vector3(x,K.walkHeightAt(x,z),z);
    }
    function stopSign(stop,label) {
      const canvas=document.createElement("canvas"); canvas.width=768; canvas.height=288;
      const c=canvas.getContext("2d");
      c.fillStyle="#075b65"; c.fillRect(0,0,768,288);
      c.strokeStyle="#e9f3eb"; c.lineWidth=8; c.strokeRect(8,8,752,272);
      c.fillStyle="white"; c.textAlign="center"; c.textBaseline="middle";
      c.font="bold 50px system-ui,sans-serif"; c.fillText("KAIST  SHUTTLE",384,76);
      c.font="bold 74px system-ui,sans-serif"; c.fillText(label,384,183);
      const texture=new T.CanvasTexture(canvas); texture.colorSpace=T.SRGBColorSpace;
      const pole=new T.Mesh(new T.CylinderGeometry(.047,.055,3.05,7),new T.MeshStandardMaterial({color:"#63716e"}));
      pole.position.copy(roadside(stop,-.68,0)); pole.position.y+=1.525;
      const board=new T.Mesh(new T.PlaneGeometry(2.1,.7875),new T.MeshBasicMaterial({map:texture}));
      board.position.copy(pole.position); board.position.y+=1.05;
      board.rotation.y=heading(stop)+Math.PI/2;
      const back=board.clone(); back.rotation.y+=Math.PI;
      board.translateZ(.063); back.translateZ(.063);
      K.scene.add(pole,board,back);
    }
    stopSign(home,L("본관 정류장","Main Building")); stopSign(pond,L("오리연못","Duck Pond"));

    // Use the same animated student rig as the player. Each geometry is drawn
    // in one batch for every passenger, on the kerb, in the aisle or in a seat.
    const group=new T.Group(); group.name="shuttle-passengers"; K.scene.add(group);
    const batches=new Map(), fabric=new T.MeshStandardMaterial({color:0xffffff,roughness:.8});
    const riders=["#b44850","#346c79","#bd8745"].map((jacket,i)=>{
      const rig=K.makeStudent(jacket);
      rig.traverse(part=>{
        if (!part.isMesh) return;
        if (!batches.has(part.geometry)) batches.set(part.geometry,[]);
        batches.get(part.geometry).push(part);
      });
      return {rig,seat:new T.Vector3(-.70,.86,i-1.48),i,stage:"waiting",progress:0};
    });
    const draws=[];
    for (const [geometry,parts] of batches) {
      const mesh=new T.InstancedMesh(geometry,fabric,parts.length);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.castShadow=true;
      // Matrices cover both stops and the moving interior; visibility is distance-gated below.
      mesh.frustumCulled=false;
      parts.forEach((part,i)=>mesh.setColorAt(i,part.material.color));
      group.add(mesh); draws.push({mesh,parts});
    }
    let phase="idle", bus=null, onboard=0, delivered=0, clock=0, closing=0, finishedFor=0, dispatchWait=0;
    const world=new T.Vector3(), localStep=new T.Vector3(), feet=new T.Vector3();
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    const nextStop=()=>phase==="driving" || phase==="alighting" || phase==="finished" ? pond : home;
    const service=()=>phase==="boarding" || phase==="alighting";
    const nearDesk=()=>!V.active && !V.transition && dist(P.pos,home)<5.5;
    function queue(r,stop) { return roadside(stop,-.56,-1.5-r.i*.88); }
    function outsideDoor() {
      return bus.mesh.localToWorld(new T.Vector3(-bus.spec.width/2-.77,0,bus.mesh.userData.handleZ+.24));
    }
    function atStop() {
      const stop=nextStop(), dx=stop.x-bus.x, dz=stop.z-bus.z;
      const towardKerb=-(dx*Math.cos(bus.yaw)-dz*Math.sin(bus.yaw));
      return dist(outsideDoor(),stop)<13 && towardKerb>0 && towardKerb<8 &&
        Math.cos(bus.yaw-heading(stop))>.58;
    }
    function pose(r,position,yaw,stride,sitting) {
      const g=r.rig, {legL,legR,armL,armR,hips,knees}=g.userData;
      g.position.copy(position);
      if (sitting===1) g.rotation.copy(bus.mesh.rotation);
      else g.rotation.set(0,yaw,0);
      legL.rotation.x=stride; legR.rotation.x=-stride;
      armL.rotation.x=-stride*.7-.18*sitting; armR.rotation.x=stride*.7-.18*sitting;
      for (let i=0;i<2;i++) { hips[i].rotation.x=-1.35*sitting; knees[i].rotation.x=1.34*sitting; }
      g.updateMatrixWorld(true);
    }
    function resetQueue() {
      for (const r of riders) {
        r.stage="waiting"; r.path=null; r.progress=0;
        pose(r,queue(r,home),heading(home)+Math.PI/2,0,0);
      }
    }
    function updateInstances() {
      for (const {mesh,parts} of draws) {
        parts.forEach((part,i)=>mesh.setMatrixAt(i,part.matrixWorld));
        mesh.instanceMatrix.needsUpdate=true;
      }
    }
    resetQueue(); updateInstances();
    function reset() {
      if (bus && !V.transition) bus.hinge.rotation.y=0;
      phase="idle"; bus=null; onboard=0; delivered=0; closing=0;
      resetQueue(); updateInstances();
    }
    function curbPoint(p) { p.y=K.walkHeightAt(p.x,p.z); return p; }
    function passengerPath(r,loading) {
      const seat=bus.mesh.localToWorld(r.seat.clone());
      const cabin=(x,y,z)=>bus.mesh.localToWorld(new T.Vector3(x,y,z));
      const throat=bus.mesh.userData.handleZ+.24, stop=loading ? home : pond;
      const curb=curbPoint(outsideDoor());
      const path=[queue(r,stop),curb,cabin(-1.06,.32,throat),cabin(-.20,.59,throat),
        cabin(-.20,.59,r.seat.z+.22),seat];
      if (!loading) path.reverse();
      r.path=path; r.segment=0; r.progress=0;
    }
    function stepPassenger(r,dt,loading) {
      const path=r.path, speed=2.45;
      let remaining=speed*dt;
      while (r.segment+1<path.length) {
        const a=path[r.segment], b=path[r.segment+1], length=a.distanceTo(b);
        if (r.progress+remaining<length) {
          r.progress+=remaining;
          const t=r.progress/length, last=r.segment===path.length-2, first=r.segment===0;
          const sit=loading && last ? t : !loading && first ? 1-t : 0;
          const yaw=Math.atan2(b.x-a.x,b.z-a.z);
          pose(r,world.copy(a).lerp(b,t),yaw,Math.sin(clock*9+r.i)*.42*(1-sit),sit);
          return;
        }
        remaining-=length-r.progress; r.segment++; r.progress=0;
      }
      r.path=null;
      if (loading) { r.stage="seated"; onboard++; }
      else {
        r.stage="arrived"; onboard--; delivered++;
        pose(r,queue(r,pond),heading(pond)+Math.PI/2,0,0);
        K.rpg.addXP(fare,L("셔틀 승객 하차","Shuttle drop-off"));
      }
    }
    function seatedPose(r) {
      pose(r,bus.mesh.localToWorld(localStep.copy(r.seat)),bus.yaw,0,1);
    }
    function beginService() {
      if (!V.canOpenDoor(bus)) { K.toast(L("차문 옆 공간을 확보하세요.","Leave room beside the doors.")); return; }
      phase=phase==="pickup" ? "boarding" : "alighting"; clock=0; closing=0; bus.speed=0;
    }
    function animateService(dt) {
      clock+=dt;
      const loading=phase==="boarding", waiting=loading?"waiting":"seated";
      bus.hinge.rotation.y=1.19*Math.min(1,clock/doorTime);
      for (const r of riders) {
        // The rear seats fill first and the front seats empty first.
        const order=loading ? r.i : riders.length-1-r.i;
        if (r.stage===waiting && clock>=doorTime+.87*order) {
          r.stage="walking"; passengerPath(r,loading);
        }
        if (r.stage==="walking") stepPassenger(r,dt,loading);
        if (r.stage==="seated") seatedPose(r);
      }
      if ((loading ? onboard : delivered)!==riders.length) return;
      closing+=dt; bus.hinge.rotation.y=1.19*Math.max(0,1-closing/doorTime);
      if (closing<doorTime) return;
      phase=loading ? "driving" : "finished"; finishedFor=0;
      if (!loading) K.toast(L("셔틀 운행 완료","Shift complete")+"  +"+delivered*fare+" XP",true);
    }
    function prompt() {
      if (service()) return L("승하차 중","Doors open");
      if (phase==="idle" && nearDesk()) return L("셔틀 운전 알바 시작","Start shuttle shift");
      if (bus && V.active===bus && (phase==="pickup" || phase==="driving") && Math.abs(bus.speed)<=.35 && !bus.impact && atStop()) {
        return phase==="pickup" ? L("승차 문 열기","Open doors to board") : L("하차 문 열기","Open doors to drop off");
      }
      return null;
    }
    function interact() {
      if (service()) return true;
      if (phase==="dispatching" && nearDesk()) return true;
      if (phase==="idle" && nearDesk()) {
        bus=V.dispatchShuttle();
        if (bus) phase="assigned";
        else { phase="dispatching"; dispatchWait=.6; }
        return true;
      }
      if (V.active && V.active===bus && prompt()) { beginService(); return true; }
      return false;
    }
    function status() {
      if (phase==="finished" && finishedFor>8) return null;
      if (phase==="idle") {
        if (V.active || V.transition || dist(P.pos,home)>90) return null;
        return [L("셔틀 운전 알바","Shuttle shift"), L("본관 정류장","Main Building stop")+"  "+Math.round(dist(P.pos,home))+" m"];
      }
      if (phase==="dispatching") return [L("셔틀 배차 대기","Awaiting shuttle"),L("정류장이 비면 근무 셔틀이 배차됩니다.","Your shuttle will be assigned when the bay clears.")];
      const names={assigned:L("운전석에 탑승하세요","Take the driver's seat"),pickup:L("본관에서 정차 후 E로 문 열기","Stop at Main Building and press E"),
        boarding:L("본관 승차 중","Boarding at Main Building"),driving:L("오리연못 정류장","Duck Pond stop"),
        alighting:L("오리연못 하차 중","Alighting at Duck Pond"),finished:L("운행 완료","Shift complete")};
      const title=names[phase]+(phase==="driving" ? "  "+Math.round(dist(bus,pond))+" m" : "");
      const info=phase==="finished" ? L("승객 ","Delivered ")+delivered+L("명  +","  +")+delivered*fare+" XP" :
        L("탑승 ","On board ")+onboard+"/"+riders.length+(phase==="alighting" ? "   +"+delivered*fare+" XP" : "");
      if (phase==="assigned") return [title, L("배차된 셔틀 앞문","Assigned shuttle door")+"  "+Math.round(dist(P.pos,outsideDoor()))+" m"];
      return [title,info];
    }
    K.shuttleJob={route,stops,line,riders,prompt,interact,status,get vehicle(){return bus;},get phase(){return phase;},
      get stop(){return nextStop();},get marker(){return phase==="assigned" ? outsideDoor() : nextStop();},
      get onboard(){return onboard;},get delivered(){return delivered;},get servicing(){return service();}};
    K.onFrame(dt=>{
      if (phase==="dispatching") {
        if (!nearDesk() || K.combat.down) { reset(); return; }
        dispatchWait-=dt;
        if (dispatchWait<=0) {
          bus=V.dispatchShuttle(); dispatchWait=.6;
          if (bus) phase="assigned";
        }
        return;
      }
      if (phase==="assigned") {
        if (V.active===bus) phase="pickup";
        else if (!bus.hp || K.combat.down || V.active || (!V.transition && dist(P.pos,bus)>70)) reset();
      } else if (phase==="finished") {
        if (dist(P.pos,pond)>75 || !bus.hp || K.combat.down) reset();
      } else if (phase!=="idle" && (V.active!==bus || !bus.hp || K.combat.down || (service() && bus.impact))) {
        reset();
      }
      if (phase==="finished") finishedFor+=dt;
      const visible=phase!=="idle" || dist(P.pos,home)<85;
      group.visible=visible;
      if (!visible) return;
      if (service()) animateService(dt);
      else if (phase==="driving") for (const r of riders) seatedPose(r);
      else if (phase==="finished" && finishedFor<7) {
        for (const r of riders) {
          const distance=Math.min(finishedFor*1.05,7);
          feet.copy(roadside(pond,-.56-r.i*.25,-1.5-r.i*.88-distance));
          pose(r,feet,heading(pond)+Math.PI,distance<7 ? Math.sin(finishedFor*7+r.i)*.35 : 0,0);
        }
      } else return;
      updateInstances();
    });
  });
})();
