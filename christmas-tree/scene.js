import * as THREE from "../vendor/three.module.min.js";
import { makeBauble } from "./bauble.js";

export function createTree({host, stage, onOpen, isBlocked, cameraActive, status}) {
  const pointer=document.querySelector("#pointer"), outline=document.querySelector("#target-outline");
  const outlineTrack=outline.querySelector(".outline-track"), outlineProgress=outline.querySelector(".outline-progress");
  const aimDuration=1500, outlineDuration=1500, pickupDuration=510;
  const reducedMotion=matchMedia("(prefers-reduced-motion: reduce)");
  const ray=new THREE.Raycaster(), vector=new THREE.Vector2(), projected=new THREE.Vector3();
  const textureLoader=new THREE.TextureLoader();
  const list=[], ornamentMeshes=[];
  let scene, renderer, camera, tree, dog, dogShadow, dogRatio=1, outfitRequest=0, reactionUntil=0;
  let hovered, outlineStarted=0, aimStarted=0, lastPointAt=-Infinity, pickup, drag, keyboardIndex=-1, keyboardTarget;
  let rotateHandX, rotateSeenAt=-Infinity, rotation=0, viewRotation=0;
  let dispersed=false, spread=0, aspect=1;
  let paintFolded;

  function disperse(value) {
    if (dispersed===value) return;
    clearAim();
    dispersed=value;
  }

  function gaussian() {
    return Math.sqrt(-2 * Math.log(Math.max(1e-7, Math.random()))) * Math.cos(Math.random() * Math.PI * 2);
  }

  function ornamentScatterPosition() {
    let best, bestDistance = -1;
    // Pick among Gaussian samples so neighboring ornaments have room and no visible rows.
    for (let i = 0; i < 12; i++) {
      const candidate = new THREE.Vector3(Math.tanh(gaussian() * .7), Math.tanh(gaussian() * .72),
        2.75 * Math.tanh(gaussian() * .88));
      let distance = Infinity;
      for (const ornament of ornamentMeshes) {
        const other = ornament.userData.loose;
        const dx = candidate.x - other.x, dy = candidate.y - other.y;
        distance = Math.min(distance, dx * dx + dy * dy);
      }
      if (distance > bestDistance) {
        best = candidate;
        bestDistance = distance;
      }
    }
    return best;
  }

  const frameShape=new THREE.Shape();
  frameShape.moveTo(-.20,-.26).lineTo(.20,-.26).lineTo(.20,.26).lineTo(-.20,.26).closePath();
  const frameOpening=new THREE.Path();
  frameOpening.moveTo(-.167,-.223).lineTo(-.167,.223).lineTo(.167,.223).lineTo(.167,-.223).closePath();
  frameShape.holes.push(frameOpening);
  const frameGeometry=new THREE.ExtrudeGeometry(frameShape,{
    depth:.028,bevelThickness:.008,bevelSize:.006,bevelSegments:2,
  }).translate(0,0,-.014);
  const frameGold=new THREE.MeshStandardMaterial({
    color:0xe5b451,metalness:.63,roughness:.24,emissive:0xcd922c,emissiveIntensity:.23,
  });
  const portraitGeometry=new THREE.PlaneGeometry(.345,.46);


  function appendItem(item,index) {
    if (!tree) return;
    const group=new THREE.Group();
    if (item.kind==="photo") {
      const frame=new THREE.Mesh(frameGeometry,frameGold);
      const texture=textureLoader.load(item.url);
      texture.colorSpace=THREE.SRGBColorSpace;
      const photo=new THREE.Mesh(portraitGeometry,new THREE.MeshBasicMaterial({map:texture}));
      photo.position.z=.012;
      const reverse=photo.clone();
      reverse.position.z=-.012;
      reverse.rotation.y=Math.PI;
      group.add(frame,photo,reverse);
      group.rotation.y=.25;
    } else {
      group.add(makeBauble(index));
    }
    const step=index<40 ? index : 3+(index-40)*6;
    const y=4.59-step*.091;
    const angle=step*2.39996+.15+(index>=40 ? .82 : 0);
    const radius=1.78*(1-(y-.59)/4.37)+.16;
    group.position.set(Math.sin(angle)*radius,y,Math.cos(angle)*radius);
    Object.assign(group.userData,{item,angle,formed:group.position.clone(),
      loose:ornamentScatterPosition(),ornamentSize:.86+Math.random()*.18});
    tree.add(group);
    ornamentMeshes.push(group);
  }

  function draw() {
    if (renderer) renderer.render(scene,camera);
  }
  function turn(delta) {
    rotation += delta;
  }
  function mark(next) {
    keyboardTarget=next;
  }

  function clearAim() {
    hovered=undefined;
    outlineStarted=aimStarted=0;
    lastPointAt=-Infinity;
    outline.setAttribute("hidden","");
    pointer.removeAttribute("data-target");
    pointer.removeAttribute("data-ready");
  }

  function updateOutline(group,rect) {
    group.updateWorldMatrix(true,true);
    const points=[];
    group.traverse(mesh=>{
      if (!mesh.isMesh) return;
      const vertices=mesh.geometry.attributes.position;
      for (let i=0;i<vertices.count;i++) {
        projected.fromBufferAttribute(vertices,i).applyMatrix4(mesh.matrixWorld).project(camera);
        points.push([(projected.x+1)*rect.width/2,(1-projected.y)*rect.height/2]);
      }
    });
    points.sort((a,b)=>a[0]-b[0] || a[1]-b[1]);
    const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    const hull=ordered=>{
      const path=[];
      for (const point of ordered) {
        while (path.length>1 && cross(path.at(-2),path.at(-1),point)<=0) path.pop();
        path.push(point);
      }
      path.pop();
      return path;
    };
    const border=hull(points).concat(hull(points.reverse()));
    group.getWorldPosition(projected).project(camera);
    const cx=(projected.x+1)*rect.width/2, cy=(1-projected.y)*rect.height/2;
    const polygon=border.map(([x,y])=>{
      const padding=4/Math.max(1,Math.hypot(x-cx,y-cy));
      return `${x+(x-cx)*padding},${y+(y-cy)*padding}`;
    }).join(" ");
    outlineTrack.setAttribute("points",polygon);
    outlineProgress.setAttribute("points",polygon);
    outline.removeAttribute("hidden");
  }


  function startPickup(group) {
    if (pickup || isBlocked()) return;
    clearAim();
    if (reducedMotion.matches) {
      onOpen(group.userData.item);
      return;
    }
    group.updateWorldMatrix(true,false);
    const model=group.clone();
    group.matrixWorld.decompose(model.position,model.quaternion,model.scale);
    pickup={
      group,model,started:performance.now(),
      startPosition:model.position.clone().project(camera),startRotation:model.quaternion.clone(),
      startScale:model.scale.clone(),
    };
    group.visible=false;
    scene.add(model);
    stage.setAttribute("data-picking-up","");
  }

  function animatePickup(now) {
    if (!pickup) return;
    const {group,model,started,startPosition,startRotation,startScale}=pickup;
    const progress=Math.min(1,Math.max(0,(now-started)/pickupDuration));
    const eased=1-Math.pow(1-progress,3);
    model.position.set(startPosition.x*(1-eased),startPosition.y*(1-eased),startPosition.z).unproject(camera);
    model.quaternion.copy(startRotation).slerp(camera.quaternion,eased*.83);
    model.scale.copy(startScale).multiplyScalar(1+eased*1.85);
    if (progress===1) {
      scene.remove(model);
      pickup=undefined;
      group.visible=true;
      stage.removeAttribute("data-picking-up");
      onOpen(group.userData.item);
    }
  }
  function pick(x,y,magnet=0,previous) {
    if (!renderer) return;
    const rect = host.getBoundingClientRect();
    vector.set((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2);
    ray.setFromCamera(vector,camera);
    const hit = ray.intersectObjects(ornamentMeshes,true)[0];
    if (hit) {
      let group=hit.object;
      while (!group.userData.item) group=group.parent;
      return group;
    }
    if (!magnet) return;
    let closest=magnet, result;
    for (const group of ornamentMeshes) {
      group.getWorldPosition(projected).project(camera);
      const distance=Math.hypot((projected.x-vector.x)*rect.width/2,(projected.y-vector.y)*rect.height/2);
      const score=distance*(group===previous ? .77 : 1);
      if (score<closest) { closest=score; result=group; }
    }
    return result;
  }


  function addItem(item) {
    if (list.includes(item)) return;
    list.push(item);
    appendItem(item,list.length-1);
  }

  const dogPosition=new THREE.Vector3(), shadowPosition=new THREE.Vector3();
  const positionDog=(time,now)=>{
    const mobile=aspect<.85;
    const bounce=now<reactionUntil && !reducedMotion.matches ? .17*Math.abs(Math.sin((reactionUntil-now)*.009)) : 0;
    const x=mobile?.37:.63, y=mobile?-.46:-.41;
    const height=mobile?1.29:1.52;
    dogPosition.set(x,y+bounce*.8,.976).unproject(camera);
    shadowPosition.set(x,y-.20,.977).unproject(camera);
    dog.position.copy(dogPosition);
    dog.scale.set(height*dogRatio,height,1);
    dog.material.rotation=Math.sin(time*1.4)*.018;
    dogShadow.position.copy(shadowPosition);
    dogShadow.scale.set(height*.84,.33,1);
  };
  try {
    renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:"low-power"});
  } catch {
    status.textContent="可以按下方的「摘一个盲盒」继续。";
  }
  if (renderer) {
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
    host.append(renderer.domElement);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(37,1,.1,30);
    camera.position.set(0,3.45,11.9);
    camera.lookAt(0,2.72,0);
    scene.add(new THREE.HemisphereLight(0xffe5b3,0x5e3221,2.3));
    const lamp = new THREE.DirectionalLight(0xffe9bf,3.2);
    lamp.position.set(1.5,6,4);
    scene.add(lamp);
    tree = new THREE.Group();
    scene.add(tree);
    function add(geometry,color,x,y,z) {
      const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.78}));
      mesh.position.set(x,y,z);
      tree.add(mesh);
      return mesh;
    }
    // Keep particle motion and glow on the GPU in a single draw call.
    const formed=[], scattered=[], seeds=[];
    const count=innerWidth<720 ? 3800 : 5800;
    for(let i=0;i<count;i++){
      const t=Math.random(), phase=Math.random()*Math.PI*2, seed=Math.random();
      const spiral=i%7===0;
      const angle=spiral ? t*Math.PI*19+phase*.12 : phase;
      const radius=(1.87*(1-t)+.065)*(spiral ? 1 : .26+.74*Math.sqrt(Math.random()));
      formed.push(Math.sin(angle)*radius,.64+t*4.22,Math.cos(angle)*radius);
      const spray=i%8===0 ? 1.18 : 1;
      scattered.push(
        4.8 * spray * Math.tanh(gaussian() * .76),
        2.85 + 2.85 * spray * Math.tanh(gaussian() * .71),
        2.35 * Math.tanh(gaussian() * .73),
      );
      seeds.push(seed);
    }
    const lightsGeometry=new THREE.BufferGeometry();
    lightsGeometry.setAttribute("position",new THREE.Float32BufferAttribute(formed,3));
    lightsGeometry.setAttribute("scatteredPosition",new THREE.Float32BufferAttribute(scattered,3));
    lightsGeometry.setAttribute("seed",new THREE.Float32BufferAttribute(seeds,1));
    const lightUniforms={
      time:{value:0}, spread:{value:0}, burst:{value:0}, width:{value:1}, pixels:{value:1},
    };
    const lights=new THREE.Points(lightsGeometry,new THREE.ShaderMaterial({
      uniforms:lightUniforms,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
      vertexShader:`
        uniform float time, spread, burst, width, pixels;
        attribute vec3 scatteredPosition;
        attribute float seed;
        varying float glow, temperature, glint;
        void main() {
          float movement = time * (.33 + seed * .16) + seed * 27.0;
          vec3 loose = scatteredPosition;
          float expansion = 1.0 + burst * (.23 + seed * .57);
          loose.x = loose.x * width * expansion + .22 * sin(movement);
          loose.y = 2.85 + (loose.y - 2.85) * expansion + .23 * cos(movement * .8);
          loose.z = loose.z * expansion + .36 * sin(movement * .55);
          vec4 point = modelViewMatrix * vec4(mix(position, loose, spread), 1.0);
          float pulse = .60 + .40 * sin(time * (1.1 + seed * 2.6) + seed * 132.0);
          gl_Position = projectionMatrix * point;
          gl_PointSize = clamp(pixels * (.033 + .239 * pow(seed, 5.0)) / -point.z, 1.0, 40.0);
          glow = (.32 + .47 * pulse) * mix(1.0, .80, spread) * (1.0 + .37 * burst);
          temperature = fract(seed * 137.2);
          glint = step(.96, seed);
        }
      `,
      fragmentShader:`
        varying float glow, temperature, glint;
        void main() {
          vec2 xy = abs(gl_PointCoord - .5) * 2.0;
          float d = length(xy);
          float halo = exp(-4.3 * d * d) * (1.0 - smoothstep(.70, 1.0, d));
          float core = exp(-45.0 * d * d);
          float flare = exp(-35.0 * min(xy.x,xy.y)) * exp(-5.0 * max(xy.x,xy.y));
          vec3 gold = mix(vec3(1.0,.48,.14),vec3(1.0,.86,.49),temperature);
          vec3 color = mix(gold,vec3(1.0,.97,.84),core * .85);
          gl_FragColor = vec4(color, glow * (.55 * halo + .45 * core + glint * flare * .34));
        }
      `,
    }));
    lights.frustumCulled=false;
    tree.add(lights);
    const starShape=new THREE.Shape();
    for(let i=0;i<10;i++){
      const a=Math.PI/2+i*Math.PI/5, r=i%2?.13:.34;
      const x=r*Math.cos(a), y=r*Math.sin(a);
      i ? starShape.lineTo(x,y) : starShape.moveTo(x,y);
    }
    starShape.closePath();
    const star=add(new THREE.ExtrudeGeometry(starShape,{depth:.055,bevelEnabled:false}),0xffdc82,0,5.06,0);
    star.material.emissive.setHex(0xffa733);
    star.material.emissiveIntensity=.55;
    const snowPositions=[];
    for(let i=0;i<(innerWidth<720?480:1300);i++){
      snowPositions.push((Math.random()-.5)*25,Math.random()*12-2,(Math.random()-.5)*16);
    }
    const snowGeometry=new THREE.BufferGeometry();
    snowGeometry.setAttribute("position",new THREE.Float32BufferAttribute(snowPositions,3));
    const dot=document.createElement("canvas");
    dot.width=dot.height=32;
    const ink=dot.getContext("2d"), glow=ink.createRadialGradient(16,16,0,16,16,16);
    glow.addColorStop(0,"#fff3cf");
    glow.addColorStop(.23,"#f4c273");
    glow.addColorStop(1,"#d8832d00");
    ink.fillStyle=glow;ink.fillRect(0,0,32,32);
    const glowTexture=new THREE.CanvasTexture(dot);
    glowTexture.colorSpace=THREE.SRGBColorSpace;
    const starHalo=new THREE.Sprite(new THREE.SpriteMaterial({
      map:glowTexture,transparent:true,opacity:.58,depthWrite:false,blending:THREE.AdditiveBlending
    }));
    starHalo.scale.setScalar(1.55);
    tree.add(starHalo);
    const treeGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map:glowTexture, color:0xf4a73a, transparent:true, opacity:.13,
      depthWrite:false, blending:THREE.AdditiveBlending,
    }));
    treeGlow.position.set(0, 2.53, -2);
    scene.add(treeGlow);
    const snow=new THREE.Points(snowGeometry,new THREE.PointsMaterial({
      color:0xffd594,size:.065,map:glowTexture,transparent:true,opacity:.53,depthWrite:false,blending:THREE.AdditiveBlending
    }));
    scene.add(snow);
    dogShadow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture,color:0x070402,transparent:true,opacity:.7,depthTest:false,depthWrite:false}));
    dogShadow.renderOrder=9;
    dog=new THREE.Sprite(new THREE.SpriteMaterial({color:0xffead2,transparent:true,depthTest:false,depthWrite:false}));
    dog.renderOrder=10;
    dog.visible=false;
    scene.add(dogShadow,dog);
    paintFolded=(ctx,x,y,width,height)=>{
      // Render a separate portrait of the folded tree for the landscape keepsake.
      // The live tree and its viewpoint never enter this render.
      const snapshot=new THREE.Scene();
      snapshot.add(lamp.clone(),scene.children.find(object=>object.isHemisphereLight).clone());
      const compact=tree.clone(false);
      const savedUniforms=Object.fromEntries(Object.entries(lightUniforms).map(([name,uniform])=>[name,uniform.value]));
      const size=renderer.getSize(new THREE.Vector2());
      let haloMaterial;
      for(const part of tree.children){
        const copy=part.clone();
        if(part.userData.formed){
          copy.position.copy(part.userData.formed);
          copy.rotation.set(0,part.userData.angle*.64,0);
          copy.scale.setScalar(.88);
          copy.visible=true;
        }else if(part===star){
          copy.position.y=5.06;
          copy.rotation.y=0;
          copy.scale.setScalar(1);
        }else if(part===starHalo){
          copy.position.y=5.06;
          haloMaterial=copy.material=part.material.clone();
          haloMaterial.opacity=.58;
        }
        compact.add(copy);
      }
      snapshot.add(compact,snow.clone());
      const view=new THREE.PerspectiveCamera(37,width/height,.1,30);
      view.position.set(0,3.25,8.85);
      view.lookAt(0,2.78,0);
      try{
        renderer.setSize(width,height,false);
        lightUniforms.spread.value=0;
        lightUniforms.burst.value=0;
        lightUniforms.width.value=1;
        lightUniforms.pixels.value=height*1.5*renderer.getPixelRatio();
        renderer.render(snapshot,view);
        ctx.drawImage(renderer.domElement,x,y,width,height);
      }finally{
        for(const [name,value] of Object.entries(savedUniforms)) lightUniforms[name].value=value;
        renderer.setSize(size.x,size.y,false);
        haloMaterial?.dispose();
        draw();
      }
    };
    let lastFrame;
    function animate(now){
      requestAnimationFrame(animate);
      const time=reducedMotion.matches?0:now*.001;
      const elapsed=lastFrame===undefined ? 16 : now-lastFrame;
      lastFrame=now;
      viewRotation=reducedMotion.matches ? rotation :
        THREE.MathUtils.lerp(viewRotation,rotation,1-Math.exp(-elapsed/90));
      const target=dispersed?1:0;
      spread=reducedMotion.matches?target:THREE.MathUtils.lerp(spread,target,1-Math.exp(-elapsed/230));
      const width=Math.min(1, aspect * 1.42);
      const burst=dispersed ? 4*spread*(1-spread) : 0;
      const lerp=THREE.MathUtils.lerp;
      lightUniforms.time.value=time;
      lightUniforms.spread.value=spread;
      lightUniforms.burst.value=burst;
      lightUniforms.width.value=width;
      star.position.y=lerp(5.06,5.6,spread);
      star.rotation.y=-viewRotation;
      star.scale.setScalar(1-.48*spread);
      starHalo.position.copy(star.position);
      starHalo.material.opacity=(.52+.07*Math.sin(time*2))*(1-.63*spread);
      treeGlow.scale.set(lerp(4.3,6.2,spread)*Math.min(1,.78+width*.22), 5.5, 1);
      treeGlow.material.opacity=.15-.085*spread+.045*burst;
      snow.rotation.y=time*.023;
      snow.position.y=Math.sin(time*.25)*.25;
      const spreadWidth=Math.min(4.45,aspect*3.75);
      const sin=Math.sin(viewRotation), cos=Math.cos(viewRotation);
      for(const group of ornamentMeshes){
        const {formed,angle,loose,tilt,ornamentSize}=group.userData;
        const a=angle+time*.42;
        if (hovered!==group || Math.abs(spread-target)>.03) {
          const z=loose.z+.14*Math.cos(a*.8);
          const perspective=1-z*.065;
          const x=loose.x*spreadWidth*perspective*(1+burst*.25)+.12*Math.sin(a);
          const y=3.03+loose.y*2.34*perspective*(1+burst*.23)+.12*Math.sin(a*1.24);
          group.position.set(lerp(formed.x,x,spread),lerp(formed.y,y,spread),lerp(formed.z,z,spread));
          group.rotation.y=lerp(angle,-viewRotation+(tilt?.[1] ?? 0)+.22*Math.sin(a),Math.max(spread,.36));
          group.rotation.x=spread*((tilt?.[0] ?? 0)+.09*Math.sin(a*.84));
          group.rotation.z=spread*((tilt?.[2] ?? 0)+.07*Math.cos(a));
        }
        const depth=-sin*group.position.x+cos*group.position.z;
        const depthScale=ornamentSize*(1+depth*.082);
        group.scale.setScalar((group===keyboardTarget ? 1.02 : .88)*lerp(1,depthScale,spread));
      }
      const radius=(aspect<.82 ? 12.7 : 11.9)+spread*(1+1.75*sin*sin*Math.max(0,1-aspect));
      camera.position.set(-sin*radius,3.45,cos*radius);
      camera.lookAt(0,aspect<.85?2.72:2.94,0);
      camera.updateMatrixWorld();
      positionDog(time,now);
      animatePickup(now);
      draw();
    }
    requestAnimationFrame(animate);
    new ResizeObserver(() => {
      const { clientWidth:w,clientHeight:h }=host;
      if (!w || !h) return;
      aspect=camera.aspect=w/h;
      camera.updateProjectionMatrix();
      renderer.setSize(w,h,false);
      lightUniforms.pixels.value=Math.max(h*1.5,590)*renderer.getPixelRatio();
      draw();
    }).observe(host);

    host.addEventListener("pointerdown",event=>{
      if(event.button!==0 || isBlocked() || pickup) return;
      drag={id:event.pointerId,start:event.clientX,x:event.clientX,y:event.clientY};
      host.setPointerCapture(event.pointerId);
    });
    host.addEventListener("pointermove",event=>{
      if (drag?.id!==event.pointerId) return;
      if (Math.hypot(event.clientX-drag.start,event.clientY-drag.y)>7) drag.moved=true;
      if (drag.moved) turn((event.clientX-drag.x)*.012);
      drag.x=event.clientX;
    });
    host.addEventListener("pointerup",event=>{
      if (drag?.id!==event.pointerId) return;
      const moved=drag.moved;
      drag=undefined;
      if (moved || isBlocked()) return;
      const target=pick(event.clientX,event.clientY,16);
      if (target) startPickup(target);
      else if (!pickup && !cameraActive()) disperse(!dispersed);
    });
    host.addEventListener("pointercancel",()=>{drag=undefined;});
  }
  stage.addEventListener("keydown",event=>{
    if (event.target!==stage || isBlocked() || pickup) return;
    const key=event.key;
    if (key===" ") disperse(!dispersed);
    else if (key==="ArrowLeft" || key==="ArrowRight") turn(key==="ArrowLeft" ? -.35 : .35);
    else if (key==="Enter") {
      if (!event.repeat) onOpen(list[keyboardIndex] ?? list[0]);
    }
    else if (key==="ArrowDown" || key==="ArrowUp") {
      const direction=key==="ArrowDown" ? 1 : -1;
      if (keyboardIndex<0 && direction<0) keyboardIndex=0;
      keyboardIndex=(keyboardIndex+direction+list.length)%list.length;
      mark(ornamentMeshes[keyboardIndex]);
      status.textContent=list[keyboardIndex]?.kind==="photo" ? "相框 · 回车打开" : "盲盒 · 回车打开";
    } else return;
    event.preventDefault();
  });

  function hand(data) {
    pointer.hidden=!data||isBlocked()||Boolean(pickup);
    if (pointer.hidden) {
      clearAim();
      rotateHandX=undefined;
      return;
    }
    const rect=host.getBoundingClientRect();
    const x=data.x*rect.width, y=data.y*rect.height;
    const now=performance.now();
    pointer.style.left=x+"px"; pointer.style.top=y+"px";
    if (data.rawPose==="rotate") {
      clearAim();
      rotateSeenAt=now;
      if (data.stablePose==="rotate") {
        const movement=data.rotationX-(rotateHandX ?? data.rotationX);
        if (rotateHandX===undefined || Math.abs(movement)>=.006) {
          turn(THREE.MathUtils.clamp(movement,-.09,.09)*6.5);
          rotateHandX=data.rotationX;
        }
      }
      return;
    }
    if (!data.rawPose && now-rotateSeenAt<150) return;
    rotateHandX=undefined;
    if (data.rawPose==="open" || data.rawPose==="fist") {
      clearAim();
      if (data.pose) disperse(data.pose==="open");
      return;
    }
    if (data.rawPose!=="point") {
      if (data.rawPose || now-lastPointAt>150) clearAim();
      return;
    }
    const reach=Math.max(18,Math.min(36,rect.width*.034));
    const target=pick(rect.left+x,rect.top+y,reach,hovered);
    if (target!==hovered) {
      clearAim();
      hovered=target;
      aimStarted=now;
    }
    lastPointAt=now;
    if (!hovered) return;
    pointer.setAttribute("data-target","");
    if (now-aimStarted<aimDuration) return;
    if (!outlineStarted) {
      outlineStarted=now;
      pointer.setAttribute("data-ready","");
      outlineProgress.style.strokeDashoffset="100";
    }
    const progress=Math.min(1,(now-outlineStarted)/outlineDuration);
    if (progress===1) {
      startPickup(hovered);
      return;
    }
    updateOutline(hovered,rect);
    outlineProgress.style.strokeDashoffset=String(100*(1-progress));
  }

  function setDog(level) {
    if(!dog) return;
    const request=++outfitRequest;
    textureLoader.load("./dog-"+level+".webp",texture=>{
      if(request!==outfitRequest) {texture.dispose();return;}
      texture.colorSpace=THREE.SRGBColorSpace;
      dogRatio=texture.image.width/texture.image.height;
      dog.material.map?.dispose();
      dog.material.map=texture;
      dog.material.needsUpdate=true;
      dog.visible=true;
      dogShadow.visible=true;
    },undefined,()=>{
      if(request===outfitRequest){dog.visible=Boolean(dog.material.map);dogShadow.visible=dog.visible;}
    });
  }

  return {addItem, hand, setDog, fold:()=>disperse(false), react:()=>{reactionUntil=performance.now()+800;},
    hideDog:()=>{if(dog){dog.visible=false;dogShadow.visible=false;}},
    dogLanding:()=>{
      if(!renderer) return;
      const rect=host.getBoundingClientRect(), mobile=aspect<.85;
      const center=new THREE.Vector3(mobile?.37:.63,mobile?-.46:-.41,.976).unproject(camera);
      const top=center.clone().add(new THREE.Vector3(0,(mobile?1.29:1.52)/2,0)).project(camera);
      return {x:rect.left+rect.width*(mobile?.685:.815),y:rect.top+rect.height*(mobile?.73:.705),
        height:Math.abs(top.y-(mobile?-.46:-.41))*rect.height};
    },
    paintFolded,
    openAny:()=>{if (!pickup && !isBlocked()) {
      const index=Math.floor(Math.random()*40);
      if (renderer) startPickup(ornamentMeshes[index]);
      else onOpen(list[index]);
    }}};
}
