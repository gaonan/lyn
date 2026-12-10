import * as THREE from "../vendor/three.module.min.js";

function heartBurst(layer,signal){
  const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  let animated=[], renderer, scene, camera, geometry, material, frame, available=true;
  let count=0;

  function prepare(){
    renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:"low-power"});
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.35));
    renderer.setClearColor(0x000000,0);
    scene=new THREE.Scene();
    camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,20);
    camera.position.z=8;

    const shape=new THREE.Shape();
    shape.moveTo(0,-.96);
    shape.bezierCurveTo(-.39,-.63,-1.02,-.18,-1.02,.39);
    shape.bezierCurveTo(-1.02,.94,-.38,1.05,0,.57);
    shape.bezierCurveTo(.38,1.05,1.02,.94,1.02,.39);
    shape.bezierCurveTo(1.02,-.18,.39,-.63,0,-.96);
    geometry=new THREE.ExtrudeGeometry(shape,{
      depth:.25,curveSegments:25,bevelEnabled:true,bevelThickness:.12,bevelSize:.1,bevelSegments:5,
    }).center();
    material=new THREE.MeshPhysicalMaterial({
      color:0xff90c8,metalness:.11,roughness:.15,clearcoat:1,clearcoatRoughness:.095,
      transparent:true,depthWrite:false,opacity:.72,emissive:0xd83679,emissiveIntensity:.47,specularIntensity:1.65,
    });
    scene.add(new THREE.HemisphereLight(0xffe5f8,0x894076,2.1));
    const key=new THREE.PointLight(0xfff7fb,26,0,2);
    key.position.set(-2.7,3.1,3.1);
    const rim=new THREE.PointLight(0xff78b9,16,0,2);
    rim.position.set(2.9,-1.1,2.4);
    scene.add(key,rim);
    layer.append(renderer.domElement);
  }

  function tick(now){
    frame=undefined;
    animated=animated.filter(pulse=>{
      const t=now-pulse.started;
      if(t>=1160){
        scene.remove(pulse.mesh);
        pulse.mesh.material.dispose();
        return false;
      }
      const rise=reduced ? 1 : 1-Math.pow(1-Math.min(1,t/510),3);
      const fade=1-Math.max(0,t-720)/440;
      pulse.mesh.scale.setScalar(.07+rise*.82);
      pulse.mesh.position.set(pulse.x*rise,-.56+(.46+pulse.y)*rise,pulse.depth);
      pulse.mesh.rotation.set(.14*(1-rise),-.74+rise*1.01,pulse.x*.38);
      pulse.mesh.material.opacity=.72*fade;
      return true;
    });
    renderer.render(scene,camera);
    if(animated.length) frame=requestAnimationFrame(tick);
  }

  signal.addEventListener("abort",()=>{
    cancelAnimationFrame(frame);
    for(const pulse of animated) pulse.mesh.material.dispose();
    geometry?.dispose();
    material?.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
    layer.replaceChildren();
  },{once:true});

  return ()=>{
    const index=count++;
    if(available && !renderer){
      try{prepare();}catch{available=false;}
    }
    if(!available || renderer.getContext().isContextLost()){
      const heart=document.createElement("span");
      heart.className="heart-fallback";
      heart.textContent="♥";
      heart.style.setProperty("--heart-offset",((index%3)-1)*8+"%");
      layer.append(heart);
      setTimeout(()=>heart.remove(),1160);
      return;
    }
    const {clientWidth:width,clientHeight:height}=layer;
    if(!width || !height) return;
    const halfWidth=1.17*Math.max(1,width/height), halfHeight=1.17*Math.max(1,height/width);
    camera.left=-halfWidth;
    camera.right=halfWidth;
    camera.top=halfHeight;
    camera.bottom=-halfHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(width,height,false);
    const heart=new THREE.Mesh(geometry,material.clone());
    const offset=index===0?0:((index%5)-2)*.15;
    heart.renderOrder=index;
    scene.add(heart);
    animated.push({mesh:heart,x:offset,y:(index%3)*.13,depth:(index%6)*.05,started:performance.now()});
    if(frame===undefined) frame=requestAnimationFrame(tick);
  };
}

export function playHeartChallenge({content,signal,settle,photoUrl}){
  const panel=document.createElement("div");
  panel.className="challenge";
  panel.innerHTML='<div class="heart-portrait"><img alt="刘宇宁"><div class="heart-effects" aria-hidden="true"></div><strong class="heart-countdown" role="status">3</strong></div><strong class="heart-count">10 秒 · 0 颗心</strong><progress max="10" value="10" aria-label="比心剩余时间"></progress><button type="button" disabled>♡ 比心</button>';
  content.replaceChildren(panel);
  const photo=panel.querySelector("img"), countdown=panel.querySelector(".heart-countdown");
  const count=panel.querySelector(".heart-count"), meter=panel.querySelector("progress");
  const button=panel.querySelector("button");
  const emitHeart=heartBurst(panel.querySelector(".heart-effects"),signal);
  let started, frame, total=0, latched=false, neutralFrames=0;
  const countdownTime=3000, duration=10000;
  const addHeart=()=>{
    const elapsed=performance.now()-started;
    if(!started || elapsed<countdownTime || elapsed>=countdownTime+duration || signal.aborted) return;
    total++;
    emitHeart();
  };
  const tick=now=>{
    if(signal.aborted) return;
    const elapsed=now-started-countdownTime;
    if(elapsed<0){
      countdown.textContent=String(Math.ceil(-elapsed/1000));
    }else{
      countdown.textContent="开始";
      countdown.hidden=elapsed>=550;
      const left=Math.max(0,duration-elapsed);
      button.disabled=left===0;
      count.textContent=Math.ceil(left/1000)+" 秒 · "+total+" 颗心";
      meter.value=left/1000;
      if(!left){
        settle(total,"收到 "+total+" 颗心 · "+total+" 分");
        return;
      }
    }
    frame=requestAnimationFrame(tick);
  };
  button.onclick=addHeart;
  photo.src=photoUrl;
  photo.decode().catch(()=>{}).then(()=>{
    if(signal.aborted) return;
    started=performance.now();
    frame=requestAnimationFrame(tick);
  });
  signal.addEventListener("abort",()=>cancelAnimationFrame(frame),{once:true});

  return data=>{
    if(data?.rawPose!=="finger-heart"){
      if(++neutralFrames>=2) latched=false;
      return;
    }
    neutralFrames=0;
    if(!latched && data.stablePose==="finger-heart"){
      latched=true;
      addHeart();
    }
  };
}

