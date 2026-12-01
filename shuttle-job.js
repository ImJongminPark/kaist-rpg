// One OLEV shift, from the starting platform back to the same platform.
(() => {
  "use strict";
  const K=window.KRPG, L=window.I18N.L;
  K.onBuilt(() => {
    const T=K.T, V=K.vehicles, P=K.player, route=V.shuttle.route, stops=route.stops;
    const fare=10, doorTime=V.shuttleDoorTime, capacity=3, home=stops[0];
    const name=stop=>L(stop.name,stop.en);
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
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

    // Batch the poles and both readable faces of each platform sign into two draws.
    function placeSigns() {
      const canvas=document.createElement("canvas"); canvas.width=canvas.height=1024;
      const c=canvas.getContext("2d"), w=512, h=160, positions=[], uv=[];
      const poles=new T.InstancedMesh(new T.CylinderGeometry(.047,.055,3.05,7),
        new T.MeshStandardMaterial({color:"#63716e"}),stops.length);
      const pose=new T.Object3D();
      stops.forEach((stop,i)=>{
        const left=(i%2)*w, top=Math.floor(i/2)*h, label=name(stop);
        c.fillStyle="#075b65"; c.fillRect(left,top,w,h);
        c.strokeStyle="#e9f3eb"; c.lineWidth=4; c.strokeRect(left+5,top+5,w-10,h-10);
        c.fillStyle="white"; c.textAlign="center"; c.textBaseline="middle";
        c.font="bold 30px system-ui,sans-serif";
        c.fillText("KAIST OLEV   "+String(i+1).padStart(2,"0"),left+w/2,top+43);
        let size=53;
        do { c.font="bold "+size--+"px system-ui,sans-serif"; } while(c.measureText(label).width>w-24);
        c.fillText(label,left+w/2,top+105);
        pose.position.copy(roadside(stop,-.68,0)); pose.position.y+=1.525;
        pose.rotation.set(0,0,0); pose.updateMatrix(); poles.setMatrixAt(i,pose.matrix);
        const center=pose.position, yaw=heading(stop)+Math.PI/2;
        for(const face of [yaw,yaw+Math.PI]) {
          for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) {
            const side=(u-.5)*2.52;
            positions.push(center.x+Math.cos(face)*side+.063*Math.sin(face),center.y+1.05+(v-.5)*.7875,
              center.z-Math.sin(face)*side+.063*Math.cos(face));
            uv.push((left+1+u*(w-2))/1024,1-(top+1+(1-v)*(h-2))/1024);
          }
        }
      });
      const tex=new T.CanvasTexture(canvas); tex.colorSpace=T.SRGBColorSpace;
      const faces=new T.BufferGeometry();
      faces.setAttribute("position",new T.Float32BufferAttribute(positions,3));
      faces.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
      K.scene.add(poles,new T.Mesh(faces,new T.MeshBasicMaterial({map:tex})));
    }
    placeSigns();

    // Sample only in service order. The final leg wraps to stop zero, and roads
    // driven twice on the circuit remain separate, directed legs.
    const legs=stops.map((a,i)=>{
      const b=stops[(i+1)%stops.length], length=(b.s-a.s+route.length)%route.length, points=[];
      for(let s=0;s<length;s+=8) points.push({...route.at(a.s+s),offset:s});
      points.push({...route.at(b.s),offset:length});
      return {length,points};
    });
    let visit=0, checkpoint=0;
    const nextStop=()=>stops[visit%stops.length];
    const leg=()=>legs[(visit+stops.length-1)%stops.length];
    function trackLeg() {
      const {points}=leg();
      // Follow the road continuously, while allowing a long bus to stop with
      // its door at either end of the marked bay.
      while(checkpoint<points.length-1 && dist(bus,points[checkpoint])<18) checkpoint++;
    }

    // Each seat has two people available. A rider getting off and the next one
    // waiting on the kerb can both be visible, without duplicating a body.
    const group=new T.Group(); group.name="shuttle-passengers"; K.scene.add(group);
    const batches=new Map(), fabric=new T.MeshStandardMaterial({color:0xffffff,roughness:.8});
    const riders=["#b44850","#346c79","#bd8745","#61798c","#77528f","#546e48"].map((jacket,i)=>{
      const rig=K.makeStudent(jacket);
      rig.traverse(part=>{
        if(!part.isMesh)return;
        if(!batches.has(part.geometry)) batches.set(part.geometry,[]);
        batches.get(part.geometry).push(part);
      });
      return {rig,seat:new T.Vector3(-.70,.86,i%capacity-1.48),slot:i%capacity,stage:"away"};
    });
    const draws=[];
    for(const [geometry,parts] of batches) {
      const mesh=new T.InstancedMesh(geometry,fabric,parts.length);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.castShadow=true; mesh.frustumCulled=false;
      parts.forEach((part,i)=>mesh.setColorAt(i,part.material.color));
      group.add(mesh); draws.push({mesh,parts});
    }
    let phase="idle", bus=null, onboard=0, delivered=0, clock=0, closing=0, finishedFor=0, dispatchWait=0;
    const world=new T.Vector3(), localStep=new T.Vector3(), feet=new T.Vector3();
    const service=()=>phase==="boarding" || phase==="alighting";
    const nearDesk=()=>!V.active && !V.transition && dist(P.pos,home)<5.5;
    function curb(r,stop,loading) {
      // Let arriving passengers clear the queue waiting beside the sign.
      return roadside(stop,-.56,loading ? -1.5-r.slot*.88 : 1.55+r.slot*.82);
    }
    function outsideDoor() {
      return bus.mesh.localToWorld(new T.Vector3(-bus.spec.width/2-.77,0,bus.mesh.userData.doorCenterZ));
    }
    function atStop() {
      const stop=nextStop(), dx=stop.x-bus.x, dz=stop.z-bus.z;
      const towardKerb=-(dx*Math.cos(bus.yaw)-dz*Math.sin(bus.yaw));
      return dist(outsideDoor(),stop)<13 && towardKerb>0 && towardKerb<8 && Math.cos(bus.yaw-heading(stop))>.58;
    }
    function pose(r,position,yaw,stride,sitting) {
      const g=r.rig, {legL,legR,armL,armR,hips,knees}=g.userData;
      g.position.copy(position);
      if(sitting===1) g.rotation.copy(bus.mesh.rotation);
      else g.rotation.set(0,yaw,0);
      legL.rotation.x=stride; legR.rotation.x=-stride;
      armL.rotation.x=-stride*.7-.18*sitting; armR.rotation.x=stride*.7-.18*sitting;
      for(let i=0;i<2;i++) { hips[i].rotation.x=-1.35*sitting; knees[i].rotation.x=1.34*sitting; }
      g.updateMatrixWorld(true);
    }
    function waitAt(r,origin,destination) {
      r.stage="waiting"; r.origin=origin; r.destination=destination; r.path=null;
      const stop=stops[origin%stops.length];
      pose(r,curb(r,stop,true),heading(stop)+Math.PI/2,0,0);
    }
    function resetQueue() {
      riders.forEach((r,i)=>{
        if(i<capacity) waitAt(r,0,i+1);
        else {
          r.stage="away"; r.path=null;
          r.rig.position.set(0,-100,0); r.rig.updateMatrixWorld(true);
        }
      });
    }
    function updateInstances() {
      for(const {mesh,parts} of draws) {
        parts.forEach((part,i)=>mesh.setMatrixAt(i,part.matrixWorld));
        mesh.instanceMatrix.needsUpdate=true;
      }
    }
    resetQueue(); updateInstances();
    function reset() {
      if(bus && !V.transition) V.setDoorOpen(bus,0);
      phase="idle"; bus=null; visit=0; checkpoint=0; onboard=0; delivered=0; closing=0;
      resetQueue(); updateInstances();
    }
    function depart() {
      visit++; checkpoint=0; phase="driving";
      if(visit===stops.length)return;
      const seat=(visit-1)%capacity;
      const outgoing=riders.find(r=>r.slot===seat && r.stage==="seated");
      const incoming=riders.find(r=>r.slot===seat && r!==outgoing);
      waitAt(incoming,visit,Math.min(visit+capacity,stops.length));
    }
    function passengerPath(r,loading) {
      const seat=bus.mesh.localToWorld(r.seat.clone());
      const cabin=(x,y,z)=>bus.mesh.localToWorld(new T.Vector3(x,y,z));
      const throat=bus.mesh.userData.doorCenterZ, outside=outsideDoor();
      outside.y=K.walkHeightAt(outside.x,outside.z);
      const path=[curb(r,nextStop(),loading),outside,cabin(-1.06,.32,throat),cabin(-.20,.59,throat),
        cabin(-.20,.59,r.seat.z+.22),seat];
      if(!loading) path.reverse();
      r.path=path; r.segment=0; r.progress=0;
    }
    function stepPassenger(r,dt,loading) {
      const path=r.path;
      let remaining=2.45*dt;
      while(r.segment+1<path.length) {
        const a=path[r.segment], b=path[r.segment+1], length=a.distanceTo(b);
        if(r.progress+remaining<length) {
          r.progress+=remaining;
          const t=r.progress/length, last=r.segment===path.length-2, first=r.segment===0;
          const sit=loading && last ? t : !loading && first ? 1-t : 0;
          pose(r,world.copy(a).lerp(b,t),Math.atan2(b.x-a.x,b.z-a.z),Math.sin(clock*9+r.slot)*.42*(1-sit),sit);
          return;
        }
        remaining-=length-r.progress; r.segment++; r.progress=0;
      }
      r.path=null;
      if(loading) { r.stage="seated"; onboard++; }
      else {
        r.stage="arrived"; onboard--; delivered++;
        pose(r,curb(r,nextStop(),false),heading(nextStop())+Math.PI/2,0,0);
        K.rpg.addXP(fare,L("셔틀 승객 하차","Shuttle drop-off"));
      }
    }
    function seatedPose(r) {
      pose(r,bus.mesh.localToWorld(localStep.copy(r.seat)),bus.yaw,0,1);
    }
    function beginService() {
      if(!V.canOpenDoor(bus)) { K.toast(L("차문 옆 공간을 확보하세요.","Leave room beside the doors.")); return; }
      phase=visit===0 ? "boarding" : "alighting"; clock=0; closing=0; bus.speed=0;
    }
    function animateService(dt) {
      clock+=dt;
      const loading=phase==="boarding";
      if (clock-dt<doorTime) V.setDoorOpen(bus,Math.min(1,clock/doorTime));
      let pending=false;
      for(const r of riders) {
        const eligible=loading ? r.stage==="waiting" && r.origin===visit : r.stage==="seated" && r.destination===visit;
        const order=loading ? r.slot : capacity-1-r.slot;
        if(eligible && clock>=doorTime+.7*order) {
          r.stage="walking"; passengerPath(r,loading);
        }
        if(r.stage==="walking") stepPassenger(r,dt,loading);
        if(r.stage==="seated") seatedPose(r);
        if(eligible || r.stage==="walking")pending=true;
      }
      if(pending)return;
      if(!loading && visit<stops.length) {
        // The people outside enter only after arriving passengers have cleared the door.
        phase="boarding"; clock=doorTime; return;
      }
      closing+=dt; V.setDoorOpen(bus,Math.max(0,1-closing/doorTime));
      if(closing<doorTime)return;
      if(visit<stops.length) depart();
      else {
        phase="finished"; finishedFor=0;
        K.toast(L("셔틀 운행 완료","Shift complete")+"  +"+delivered*fare+" XP",true);
      }
    }
    function prompt() {
      if(service())return L("승하차 중","Doors open");
      if(phase==="idle" && nearDesk())return L("OLEV 셔틀 운전 알바 시작","Start OLEV shuttle shift");
      if(!bus || V.active!==bus || Math.abs(bus.speed)>.35 || bus.impact)return null;
      if(phase==="pickup" && atStop())return L("승차 문 열기","Open doors to board");
      if(phase==="driving" && checkpoint===leg().points.length-1 && atStop())return L("승하차 문 열기","Open doors at this stop");
      return null;
    }
    function interact() {
      if(service()) return true;
      if(phase==="dispatching" && nearDesk()) return true;
      if(phase==="idle" && nearDesk()) {
        bus=V.dispatchShuttle();
        if(bus) phase="assigned";
        else { phase="dispatching"; dispatchWait=.6; }
        return true;
      }
      if(V.active && V.active===bus && prompt()) { beginService(); return true; }
      return false;
    }
    function offRoute() {
      return phase==="driving" && dist(bus,leg().points[checkpoint])>40;
    }
    function status() {
      if(phase==="finished" && finishedFor>8)return null;
      if(phase==="idle") {
        if(V.active || V.transition)return null;
        return [L("OLEV 셔틀 운전 알바","OLEV shuttle shift"),name(home)+"  "+Math.round(dist(P.pos,home))+" m"];
      }
      if(phase==="dispatching")return [L("셔틀 배차 대기","Awaiting shuttle"),L("정류장이 비면 근무 셔틀이 배차됩니다.","Your shuttle will be assigned when the bay clears.")];
      if(phase==="assigned")return [L("운전석에 탑승하세요","Take the driver's seat"),L("배차된 셔틀 앞문","Assigned shuttle door")+"  "+Math.round(dist(P.pos,outsideDoor()))+" m"];
      if(phase==="finished")return [L("OLEV 순환 운행 완료","OLEV circuit complete"),L("승객 ","Delivered ")+delivered+L("명  +","  +")+delivered*fare+" XP"];
      const title=name(nextStop())+(visit===stops.length ? L(" (종점)"," (terminus)") : "");
      if(phase==="pickup")return [title,L("정차 후 E로 승차 문 열기","Stop and press E to board")];
      if(service())return [title+"  "+(phase==="boarding" ? L("승차 중","Boarding") : L("하차 중","Alighting")),
        L("탑승 ","On board ")+onboard+"/"+capacity+"   +"+delivered*fare+" XP"];
      const {points,length}=leg(), target=points[checkpoint];
      const metres=Math.round(length-target.offset+dist(bus,target));
      return [title+"  "+metres+" m",offRoute() ? L("미니맵의 노선으로 복귀하세요","Rejoin the marked route") :
        L("운행 ","Leg ")+visit+"/"+stops.length+"   "+L("탑승 ","On board ")+onboard+"/"+capacity];
    }
    K.shuttleJob={route,stops,riders,prompt,interact,status,get vehicle(){return bus;},get phase(){return phase;},
      get stop(){return nextStop();},get marker(){return phase==="assigned" ? outsideDoor() : offRoute() ? leg().points[checkpoint] : nextStop();},
      get line(){return leg().points;},get checkpoint(){return checkpoint;},
      get onboard(){return onboard;},get delivered(){return delivered;},get servicing(){return service();}};
    K.onFrame(dt=>{
      if(phase==="dispatching") {
        if(!nearDesk() || K.combat.down) { reset(); return; }
        dispatchWait-=dt;
        if(dispatchWait<=0) {
          bus=V.dispatchShuttle(); dispatchWait=.6;
          if(bus) phase="assigned";
        }
        return;
      }
      if(phase==="assigned") {
        if(V.active===bus) phase="pickup";
        else if(!bus.hp || K.combat.down || V.active || (!V.transition && dist(P.pos,bus)>70)) reset();
      } else if(phase==="finished") {
        if(!V.active || dist(P.pos,home)>75 || !bus.hp || K.combat.down) reset();
      } else if(phase!=="idle" && (V.active!==bus || !bus.hp || K.combat.down || (service() && bus.impact))) {
        reset();
      }
      if(phase==="finished") finishedFor+=dt;
      group.visible=phase!=="idle" || dist(P.pos,home)<85;
      if(!group.visible)return;
      if(service()) animateService(dt);
      else if(phase==="driving") {
        trackLeg();
        for(const r of riders) if(r.stage==="seated") seatedPose(r);
      } else if(phase==="finished" && finishedFor<7) {
        for(const r of riders) {
          if(r.destination!==visit || r.stage!=="arrived")continue;
          const distance=Math.min(finishedFor*1.05,7);
          feet.copy(roadside(home,-.56-r.slot*.25,1.55+r.slot*.82+distance));
          pose(r,feet,heading(home),distance<7 ? Math.sin(finishedFor*7+r.slot)*.35 : 0,0);
        }
      } else return;
      updateInstances();
    });
  });
})();
