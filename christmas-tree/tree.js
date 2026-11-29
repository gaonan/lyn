import * as THREE from "../vendor/three.module.min.js";
import { connectHand } from "./hand.js?v=6";

const $ = selector => document.querySelector(selector);
const host = $("#tree"), stage = $("#stage"), status = $("#status");
const detail = $("#detail"), note = $("#note"), dedication = $("#dedication");
const body = $("#detail-body"), feedback = $("#detail-feedback"), songAudio = $("#detail-audio");
const heartGuide=$("#heart-guide");
const onPages=location.hostname==="gaonan.github.io";
const wallEndpoint=onPages ? "https://lyn.lipopo.org/api/wall-messages" : "../api/wall-messages";
const voiceEndpoint=onPages ? "https://lyn.lipopo.org/api/voice/" : "../api/voice/";
const pagesAudio=onPages ? fetchJson("./pages-audio.json?v=6").catch(()=>null) : null;
$("#snapshot-note").hidden=!onPages;
const key = "carnation7-christmas-wishes-v1";
const wallWishes = Array.from({length:10},()=>({
  kind:"wish", title:"给宁的祝福", text:"正在读取留言墙…",
}));
const photos = [
  ["花海舞台","performer/photo-front.webp"],
  ["雨中的舞台","performer/rain-front.webp"],
  ["演出留影","performer/concert-front.webp"],
  ["杂志留影 · 一","magazines/cover-01.webp"],
  ["杂志留影 · 二","magazines/cover-02.webp"],
  ["杂志留影 · 三","magazines/cover-03.webp"],
].map(([title,path],index)=>({kind:"photo",title,url:"../assets/"+path,date:"2026-11-"+(20+index)}));
const songs = [
  ["2026-04","行歌"],["2026-12","平凡的日子借一点光"],["2026-29","她"],
  ["2026-39","无明宙"],["2025-10","九万字"],["2025-43","把你的名字念一万遍"],
].map(([id,title])=>({kind:"song",id,title}));
const ornaments = wallWishes.flatMap((wish,i)=>i<photos.length?[wish,photos[i],songs[i]]:[wish]);
let saved = [];
try {
  const value = JSON.parse(localStorage.getItem(key));
  if (Array.isArray(value)) saved = value.filter(text => typeof text === "string" && text.trim()).slice(0,18);
} catch {}
const list = [...ornaments, ...saved.map(text => ({ kind:"wish", title:"我的祝福", text }))];
const typeLabel = { wish:"金球", photo:"相框", song:"金色卡祖笛" };
let scene, renderer, camera, tree, ornamentMeshes = [];
let held, hovered, grip = false, handX, drag, keyboardIndex=-1;
let rotation = 0;
let dispersed = false, spread = 0, aspect = 1;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let dedicationShown=false, dedicationTimer;
let activeItem, gestureReadyAt, songRequest, songPlayRequested=false, audioPrimed=false;
let detailPose, detailQuietFrames=0, closeArmed=false;
const ray = new THREE.Raycaster(), vector = new THREE.Vector2();
const projected = new THREE.Vector3();

async function fetchJson(path,signal) {
  const response=await fetch(path,{cache:"no-cache",signal});
  if (!response.ok) throw Error();
  return response.json();
}

function loadWallWishes() {
  fetchJson(wallEndpoint).then(({messages})=>{
    const seen=new Set();
    const examples=messages.map(message=>message.text?.trim()).filter(text=>{
      if (!text || seen.has(text)) return false;
      seen.add(text);
      return true;
    });
    wallWishes.forEach((wish,index)=>{
      wish.text=examples[index] ?? "这颗金球还没装上留言。";
    });
  }).catch(()=>{
    for (const wish of wallWishes) wish.text="暂时读不到留言，刷新后可以再试。";
  }).finally(()=>{
    if (detail.open && wallWishes.includes(activeItem)) body.firstElementChild.textContent=activeItem.text;
  });
}

function sendHeart() {
  const frame=body.querySelector(".photo-reaction");
  if (!frame) return;
  frame.querySelector(".photo-heart")?.remove();
  const heart=document.createElement("span");
  heart.className="photo-heart";
  heart.setAttribute("aria-hidden","true");
  heart.textContent="♥";
  frame.append(heart);
  feedback.textContent="给宁哥送出一颗心";
  setTimeout(()=>heart.remove(),1050);
}

function playSong() {
  if (!songAudio.hasAttribute("src")) {
    if (songRequest) songPlayRequested=true;
    return;
  }
  const item=activeItem;
  songAudio.play().catch(error=>{
    if (!detail.open || activeItem!==item) return;
    feedback.textContent=error.name==="NotAllowedError" ? "请点一下播放器的播放键开启声音。" : "这段录音暂时无法播放。";
  });
}

function loadSong(item) {
  const request=new AbortController();
  songRequest=request;
  feedback.textContent="正在读取公开录音…";
  const recordings=onPages ? pagesAudio.then(catalog=>{
    const recording=catalog?.recordings?.[item.id];
    return {messages:recording ? [recording] : []};
  }) : fetchJson(voiceEndpoint+"messages?song="+encodeURIComponent(item.id),request.signal);
  recordings.then(({messages})=>{
    if (request.signal.aborted || !detail.open) return;
    const take=messages.find(message=>/^[a-f0-9]{32}$/.test(message.id));
    if (!take) {
      feedback.textContent="这首歌暂时没有可播放的公开录音。";
      return;
    }
    const singer=document.createElement("p");
    singer.textContent=take.nickname ? "同担演唱 · "+take.nickname : "同担演唱";
    body.append(singer);
    songAudio.src=voiceEndpoint+"audio/"+take.id+".m4a";
    songAudio.hidden=false;
    feedback.textContent="";
    if (songPlayRequested) playSong();
  }).catch(()=>{
    if (!request.signal.aborted && detail.open) feedback.textContent="暂时读不到录音，关闭后可以再试。";
  }).finally(()=>{
    if (songRequest===request) songRequest=undefined;
  });
}

function clearDetail() {
  songRequest?.abort();
  songRequest=undefined;
  songPlayRequested=false;
  songAudio.pause();
  if (songAudio.hasAttribute("src")) {
    songAudio.removeAttribute("src");
    songAudio.load();
  }
  songAudio.hidden=true;
  body.replaceChildren();
  feedback.textContent="";
}

function open(item) {
  if (detail.open || note.open) return;
  clearDetail();
  activeItem=item;
  gestureReadyAt=performance.now()+290;
  detailPose=undefined;
  detailQuietFrames=0;
  closeArmed=false;
  heartGuide.hidden=item.kind!=="photo";
  $("#detail-title").textContent = item.title;
  $("#detail-gestures").textContent={
    wish:"手势 · 张开手掌关闭",
    song:"手势 · 竖起拇指播放，张开手掌关闭",
    photo:"手势 · 拇指和食指比心，张开手掌关闭",
  }[item.kind];
  if (item.text) {
    const p = document.createElement("p");
    p.textContent = item.text;
    body.append(p);
  }
  if (item.kind === "photo") {
    const frame=document.createElement("div");
    frame.className="photo-reaction";
    const img = document.createElement("img");
    img.src = item.url;
    img.alt = item.title;
    const date=document.createElement("time");
    date.className="film-date";
    date.dateTime=item.date;
    date.title="示意日期";
    date.textContent="'"+item.date.slice(2).replaceAll("-"," ");
    frame.append(img,date);
    const react=document.createElement("button");
    react.type="button";
    react.className="send-heart";
    react.textContent="给宁哥比心";
    react.onclick=sendHeart;
    body.append(frame,react);
  }
  detail.showModal();
  if (item.kind==="song") loadSong(item);
}

function loadDedicationTotals() {
  fetchJson(wallEndpoint).then(wall=>{
    if (!Number.isSafeInteger(wall.total)) throw Error();
    $("#wall-total").textContent=wall.total.toLocaleString("zh-CN");
  }).catch(()=>{
    $("#wall-total").textContent="暂不可读";
  });
  const total=onPages ? pagesAudio.then(catalog=>catalog?.songTotal) : fetchJson(voiceEndpoint+"song-counts").then(songs=>
    Object.entries(songs.counts ?? songs).filter(([id,count])=>/^\d{4}-\d{2}$/.test(id)&&Number(count)>0).length
  );
  total.then(count=>{
    if (!Number.isSafeInteger(count)) throw Error();
    $("#song-total").textContent=count.toLocaleString("zh-CN");
  }).catch(()=>{
    $("#song-total").textContent="暂不可读";
  });
}

function hideDedication() {
  clearTimeout(dedicationTimer);
  dedication.setAttribute("aria-hidden","true");
}

function disperse(value) {
  if (dispersed===value) return;
  dispersed=value;
  $("#form-tree").setAttribute("aria-pressed",String(!value));
  $("#scatter-tree").setAttribute("aria-pressed",String(value));
  if (!value) hideDedication();
  if (value && !dedicationShown) {
    dedicationShown=true;
    dedication.setAttribute("aria-hidden","false");
    dedicationTimer=setTimeout(hideDedication,5000);
    loadDedicationTotals();
  }
}

window.addEventListener("pageshow",event=>{
  if (!event.persisted) return;
  dedicationShown=false;
  disperse(false);
});

function appendItem(item, index) {
  if (!tree) return;
  const group = new THREE.Group();
  group.scale.setScalar(.88);
  const gold = new THREE.MeshStandardMaterial({
    color:0xe3ad54, metalness:.42, roughness:.26, emissive:0xe6a444, emissiveIntensity:.18
  });
  let object;
  if (item.kind === "wish") {
    object = new THREE.Mesh(new THREE.SphereGeometry(.19,20,14), gold);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(.055,.064,.075,10),gold);
    crown.position.y=.20;
    group.add(crown);
  } else if (item.kind === "photo") {
    object = new THREE.Mesh(new THREE.BoxGeometry(.40,.52,.06),gold);
    const texture = new THREE.TextureLoader().load(item.url, draw, undefined, () => {});
    texture.colorSpace = THREE.SRGBColorSpace;
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(.33,.44),new THREE.MeshBasicMaterial({ map:texture, transparent:true }));
    photo.position.z=.036;
    group.add(photo);
    const reverse=photo.clone();
    reverse.position.z=-.036;
    reverse.rotation.y=Math.PI;
    group.add(reverse);
  } else {
    object = new THREE.Group();
    const brass=new THREE.MeshPhysicalMaterial({
      color:0xc98925,metalness:.43,roughness:.21,clearcoat:.8,clearcoatRoughness:.17,
      emissive:0x73420c,emissiveIntensity:.2,side:THREE.DoubleSide,
    });
    const recess=new THREE.MeshStandardMaterial({color:0x261305,roughness:.62,side:THREE.DoubleSide});
    const profile=[[.046,-.43],[.061,-.41],[.088,-.19],[.116,.13],[.143,.39],
      [.135,.43],[.116,.43],[.12,.38],[.094,.13],[.066,-.18],[.045,-.40],[.032,-.43]];
    const tube=new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),28),brass);
    tube.rotation.z=Math.PI/2;
    tube.scale.z=.62;
    const mouth=new THREE.Mesh(new THREE.CircleGeometry(.119,24),recess);
    mouth.rotation.y=Math.PI/2;
    mouth.scale.x=.62;
    mouth.position.x=-.385;
    object.add(tube,mouth);

    const cup=new THREE.Group();
    cup.position.set(-.095,.082,.024);
    cup.rotation.x=.66;
    const cupProfile=[[.102,0],[.111,.031],[.131,.090],[.136,.124],[.127,.138],
      [.111,.137],[.104,.123],[.103,.094],[.083,.045],[.074,.018]];
    cup.add(new THREE.Mesh(new THREE.LatheGeometry(cupProfile.map(([r,y])=>new THREE.Vector2(r,y)),28),brass));
    const well=new THREE.Mesh(new THREE.CircleGeometry(.076,24),recess);
    well.rotation.x=-Math.PI/2;
    well.position.y=.024;
    cup.add(well);
    object.add(cup);
    object.rotation.z=.38;
  }
  group.add(object);
  group.userData.item = item;
  const y = 1.05 + (index % 7) * .47 + Math.floor(index/7)*.055;
  const angle = index * 2.39996 + .15;
  const radius = 1.63 * (1 - (y - .75) / 4.35) + .15;
  group.position.set(Math.sin(angle)*radius,y,Math.cos(angle)*radius);
  group.userData.formed=group.position.clone();
  group.userData.angle=angle;
  group.rotation.y = angle;
  tree.add(group);
  ornamentMeshes.push(group);
}

function draw() {
  if (renderer) renderer.render(scene,camera);
}
function turn(delta) {
  rotation += delta;
  if (tree) tree.rotation.y = rotation;
  draw();
}
function mark(next) {
  for (const group of ornamentMeshes) group.scale.setScalar(group === held ? 1.16 : group === next ? 1.02 : .88);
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

try {
  renderer = new THREE.WebGLRenderer({ alpha:true, antialias:true, powerPreference:"low-power" });
} catch {
  status.textContent="无法打开 3D 画面。可用上下键选挂件，回车打开。";
  $("#camera").disabled=true;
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
  const count=innerWidth<720 ? 2300 : 4500;
  for(let i=0;i<count;i++){
    const t=Math.random(), phase=Math.random()*Math.PI*2, seed=Math.random();
    const spiral=i%7===0;
    const angle=spiral ? t*Math.PI*19+phase*.12 : phase;
    const radius=(1.87*(1-t)+.065)*(spiral ? 1 : .26+.74*Math.sqrt(Math.random()));
    formed.push(Math.sin(angle)*radius,.64+t*4.22,Math.cos(angle)*radius);
    const drift=1.2+Math.random()*3.35;
    scattered.push(Math.sin(phase)*drift,.36+Math.random()*5.22,Math.cos(phase)*drift*.59);
    seeds.push(seed);
  }
  const lightsGeometry=new THREE.BufferGeometry();
  lightsGeometry.setAttribute("position",new THREE.Float32BufferAttribute(formed,3));
  lightsGeometry.setAttribute("scatteredPosition",new THREE.Float32BufferAttribute(scattered,3));
  lightsGeometry.setAttribute("seed",new THREE.Float32BufferAttribute(seeds,1));
  const lightUniforms={
    time:{value:0}, spread:{value:0}, width:{value:1}, pixels:{value:1},
  };
  const lights=new THREE.Points(lightsGeometry,new THREE.ShaderMaterial({
    uniforms:lightUniforms,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      uniform float time, spread, width, pixels;
      attribute vec3 scatteredPosition;
      attribute float seed;
      varying float glow, temperature, glint;
      void main() {
        float movement = time * (.33 + seed * .16) + seed * 27.0;
        vec3 loose = scatteredPosition;
        loose.x = loose.x * width + .26 * sin(movement);
        loose.y += .19 * cos(movement * .8);
        loose.z += .38 * sin(movement * .55);
        vec4 point = modelViewMatrix * vec4(mix(position, loose, spread), 1.0);
        float pulse = .60 + .40 * sin(time * (1.1 + seed * 2.6) + seed * 132.0);
        gl_Position = projectionMatrix * point;
        gl_PointSize = clamp(pixels * (.027 + .205 * pow(seed, 5.0)) / -point.z, 1.0, 34.0);
        glow = (.43 + .50 * pulse) * mix(1.0, .78, spread);
        temperature = fract(seed * 137.2);
        glint = step(.96, seed);
      }
    `,
    fragmentShader:`
      varying float glow, temperature, glint;
      void main() {
        vec2 xy = abs(gl_PointCoord - .5) * 2.0;
        float d = length(xy);
        float halo = exp(-5.6 * d * d) * (1.0 - smoothstep(.71, 1.0, d));
        float core = exp(-39.0 * d * d);
        float flare = exp(-35.0 * min(xy.x,xy.y)) * exp(-5.0 * max(xy.x,xy.y));
        vec3 gold = mix(vec3(1.0,.48,.14),vec3(1.0,.86,.49),temperature);
        vec3 color = mix(gold,vec3(1.0,.97,.84),core * .85);
        gl_FragColor = vec4(color, glow * (.53 * halo + .47 * core + glint * flare * .42));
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
  const snow=new THREE.Points(snowGeometry,new THREE.PointsMaterial({
    color:0xffd594,size:.065,map:glowTexture,transparent:true,opacity:.53,depthWrite:false,blending:THREE.AdditiveBlending
  }));
  scene.add(snow);
  let lastFrame;
  function animate(now){
    requestAnimationFrame(animate);
    const time=reducedMotion.matches?0:now*.001;
    const elapsed=lastFrame===undefined ? 16 : now-lastFrame;
    lastFrame=now;
    const target=dispersed?1:0;
    spread=reducedMotion.matches?target:THREE.MathUtils.lerp(spread,target,1-Math.exp(-elapsed/230));
    const width=aspect<.78 ? .70 : 1;
    const lerp=THREE.MathUtils.lerp;
    lightUniforms.time.value=time;
    lightUniforms.spread.value=spread;
    lightUniforms.width.value=width;
    star.position.y=lerp(5.06,5.6,spread);
    star.rotation.y=-rotation;
    star.scale.setScalar(1-.48*spread);
    starHalo.position.copy(star.position);
    starHalo.material.opacity=(.52+.07*Math.sin(time*2))*(1-.63*spread);
    snow.rotation.y=time*.023;
    snow.position.y=Math.sin(time*.25)*.25;
    for(const [i,group] of ornamentMeshes.entries()){
      const {formed,angle}=group.userData;
      const a=angle+time*.09, r=(1.8+(i%3)*.56)*(aspect<.78 ? .56 : 1);
      if (held!==group && (hovered!==group || Math.abs(spread-target)>.03)) {
        group.position.set(lerp(formed.x,Math.sin(a)*r,spread),
          lerp(formed.y,1.2+(i%7)*.52+.17*Math.floor(i/7)+.16*Math.sin(time+i),spread),lerp(formed.z,Math.cos(a)*1.4,spread));
      }
      group.rotation.y=lerp(angle,-rotation+.22*Math.sin(a),Math.max(spread,.36));
    }
    camera.position.z=(aspect<.82 ? 12.7 : 11.9)+spread;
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
  host.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    drag={id:e.pointerId,x:e.clientX,start:e.clientX,y:e.clientY};
    host.setPointerCapture(e.pointerId);
  });
  host.addEventListener("pointermove", e => {
    if (drag?.id !== e.pointerId) return;
    if (Math.hypot(e.clientX-drag.start,e.clientY-drag.y)>7) drag.moved=true;
    if (drag.moved) turn((e.clientX-drag.x)*.012);
    drag.x=e.clientX;
  });
  host.addEventListener("pointerup", e => {
    if (drag?.id !== e.pointerId) return;
    if (!drag.moved) {
      const item=pick(e.clientX,e.clientY,e.pointerType==="touch" ? 21 : 12)?.userData.item;
      if (item) open(item);
    }
    drag=undefined;
  });
  host.addEventListener("pointercancel", () => { drag=undefined; });
}
list.forEach(appendItem);
loadWallWishes();
$("#left").onclick=()=>turn(-Math.PI/4);
$("#right").onclick=()=>turn(Math.PI/4);
$("#form-tree").onclick=()=>disperse(false);
$("#scatter-tree").onclick=()=>disperse(true);
stage.addEventListener("keydown", e => {
  if(e.target!==stage || !["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Enter"].includes(e.key)) return;
  e.preventDefault();
  if (e.key==="ArrowLeft" || e.key==="ArrowRight") {
    turn(e.key==="ArrowLeft" ? -.35 : .35);
    return;
  }
  if (e.key==="Enter") {
    if (list[keyboardIndex]) open(list[keyboardIndex]);
    return;
  }
  const step=e.key==="ArrowDown" ? 1 : -1;
  keyboardIndex=keyboardIndex<0 ? (step===1 ? 0 : list.length-1) : (keyboardIndex+step+list.length)%list.length;
  const item=list[keyboardIndex];
  mark(ornamentMeshes[keyboardIndex]);
  status.textContent=`${typeLabel[item.kind]} · ${item.title}，按回车打开`;
});
$("#write").onclick=()=>note.showModal();
for(const button of document.querySelectorAll("[data-close]")) button.onclick=()=>button.closest("dialog").close();
detail.addEventListener("close",()=>{
  if (!detail.open) {
    activeItem=undefined;
    clearDetail();
  }
});
$("#note-form").addEventListener("submit", e => {
  e.preventDefault();
  const input=$("#wish"), text=input.value.trim();
  if(!text) { input.focus(); return; }
  saved=[text,...saved].slice(0,18);
  try { localStorage.setItem(key,JSON.stringify(saved)); } catch {}
  const item={kind:"wish",title:"我的祝福",text};
  list.push(item);
  appendItem(item,list.length-1);
  if (tree) turn(-(list.length-1)*2.39996-.15-rotation);
  draw();
  input.value="";
  note.close();
  status.textContent="你的金球已经挂上树。";
});

const cameraButton=$("#camera");
cameraButton.addEventListener("click",()=>{
  if (audioPrimed || cameraButton.textContent!=="开启手势") return;
  // Reuse the same player after the trusted click so camera gestures can start audio.
  songAudio.src="data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==";
  songAudio.play().then(()=>{audioPrimed=true;},()=>{});
});
songAudio.addEventListener("playing",()=>{
  if (detail.open) feedback.textContent="";
});
connectHand(cameraButton,$("#camera-preview"),status, data => {
  const pointer=$("#pointer");
  pointer.hidden=!data||detail.open||note.open;
  if(pointer.hidden){
    grip=Boolean(data?.pinched); held=undefined; hovered=undefined; handX=undefined; mark(undefined);
    if (detail.open && performance.now()>=gestureReadyAt) {
      if (data?.rawPose!=="open") closeArmed=true;
      detailQuietFrames=data?.rawPose===detailPose ? 0 : detailQuietFrames+1;
      if (detailQuietFrames>=2) detailPose=undefined;
      const pose=data?.stablePose;
      if (pose && pose!==detailPose) {
        detailPose=pose;
        if (pose==="open" && closeArmed) detail.close();
        if (pose==="thumb-up" && activeItem?.kind==="song") playSong();
        if (pose==="finger-heart" && activeItem?.kind==="photo") sendHeart();
      }
    }
    return;
  }
  const rect=host.getBoundingClientRect();
  const x=data.x*rect.width, y=data.y*rect.height;
  pointer.style.left=x+"px"; pointer.style.top=y+"px";
  if ((data.pose==="open" || data.pose==="fist") && !grip) disperse(data.pose==="open");
  if (!grip) {
    const reach=Math.max(26,Math.min(54,rect.width*.046));
    hovered=pick(rect.left+x,rect.top+y,reach,hovered);
  }
  if(data.pinched&&!grip) { held=hovered; handX=x; }
  if(data.pinched&&grip&&!held&&handX!==undefined) { turn((x-handX)*.012); handX=x; }
  if(!data.pinched&&grip&&held) {
    const item=held.userData.item;
    held=undefined;
    hovered=undefined;
    if (!data.fist) open(item);
  }
  grip=data.pinched;
  pointer.toggleAttribute("data-target",Boolean(hovered||held));
  pointer.toggleAttribute("data-grab",Boolean(held));
  mark(hovered);
});
