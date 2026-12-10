const lensCount=8;
const roundMs=3000;
const spotRadius=.082;

function position(element,x,y){
  element.style.left=(x*100)+"%";
  element.style.top=(y*100)+"%";
}

export function playCameraChallenge({content,signal,imageUrl,sequence,settle}){
  const panel=document.createElement("div");
  panel.className="camera-challenge";
  panel.innerHTML='<p class="camera-input-hint">此处要靠鼠标拖动或触碰拖动，请暂时收起手势。</p><p class="camera-instructions">把呆米拖到亮黄框镜头前的小圈里。闪光时必须在圈内，15 秒内零失误得 100 分。</p><div class="camera-game-status"><span class="camera-time">15.0 秒</span><span class="camera-result" role="status">命中 0 / 5</span></div><div class="camera-arena" aria-label="八个摄像机机位"><img class="camera-dog" alt="呆米" draggable="false"></div><button type="button" class="submit">开始</button>';
  content.replaceChildren(panel);
  const arena=panel.querySelector(".camera-arena");
  const dog=panel.querySelector(".camera-dog");
  const start=panel.querySelector("button"), time=panel.querySelector(".camera-time");
  const result=panel.querySelector(".camera-result");
  dog.src=imageUrl;
  const lenses=Array.from({length:lensCount},(_,index)=>{
    const angle=2*Math.PI*index/lensCount-Math.PI/2;
    const dx=Math.cos(angle), dy=Math.sin(angle);
    const camera=document.createElement("div");
    camera.className="arena-camera";
    camera.setAttribute("aria-hidden","true");
    camera.style.rotate=(angle*180/Math.PI+90)+"deg";
    position(camera,.5+dx*.414,.5+dy*.414);
    const spot=document.createElement("div");
    spot.className="arena-spot";
    spot.setAttribute("aria-hidden","true");
    const x=.5+dx*.265, y=.5+dy*.265;
    position(spot,x,y);
    arena.prepend(camera,spot);
    return {camera,spot,x,y};
  });

  let x=.5,y=.5, round=0,hits=0,started,frame,flashTimer,dragger;
  const duration=sequence.length*roundMs;
  function move(newX,newY){
    x=Math.max(.06,Math.min(.94,newX));
    y=Math.max(.06,Math.min(.94,newY));
    position(dog,x,y);
  }
  move(x,y);
  function coords(clientX,clientY){
    const bounds=arena.getBoundingClientRect();
    return [(clientX-bounds.left)/bounds.width,(clientY-bounds.top)/bounds.height];
  }
  function activate(index){
    for(const [i,lens] of lenses.entries()){
      lens.camera.toggleAttribute("data-active",i===index);
      lens.spot.toggleAttribute("data-active",i===index);
    }
  }
  function flash(lens,hit){
    clearTimeout(flashTimer);
    for(const item of lenses){
      item.camera.removeAttribute("data-flash");
      item.spot.removeAttribute("data-flash");
    }
    lens.camera.dataset.flash="";
    lens.spot.dataset.flash=hit?"hit":"miss";
    flashTimer=setTimeout(()=>{
      lens.camera.removeAttribute("data-flash");
      lens.spot.removeAttribute("data-flash");
    },370);
  }
  function tick(now){
    const elapsed=now-started;
    time.textContent=(Math.max(0,duration-elapsed)/1000).toFixed(1)+" 秒";
    while(round<sequence.length && elapsed>=(round+1)*roundMs){
      const lens=lenses[sequence[round]];
      const hit=Math.hypot(x-lens.x,y-lens.y)<=spotRadius;
      if(hit) hits++;
      flash(lens,hit);
      round++;
      result.textContent="命中 "+hits+" / "+sequence.length+" · 失误 "+(round-hits);
      activate(sequence[round]);
    }
    if(round===sequence.length){
      dragger=undefined;
      const passed=hits===sequence.length;
      settle(passed?100:0,passed?"全部命中 · +100 分":"命中 "+hits+" 次，零失误才能通关。");
      return;
    }
    frame=requestAnimationFrame(tick);
  }
  function running(){return started!==undefined && round<sequence.length;}
  start.onclick=()=>{
    started=performance.now();
    activate(sequence[0]);
    start.hidden=true;
    arena.dataset.playing="";
    frame=requestAnimationFrame(tick);
  };
  dog.addEventListener("pointerdown",event=>{
    if(!running() || dragger!==undefined || event.button!==0) return;
    event.preventDefault();
    dragger=event.pointerId;
    dog.setPointerCapture(event.pointerId);
  });
  dog.addEventListener("pointermove",event=>{
    if(running() && dragger===event.pointerId) move(...coords(event.clientX,event.clientY));
  });
  for(const name of ["pointerup","pointercancel","lostpointercapture"]){
    dog.addEventListener(name,event=>{if(dragger===event.pointerId) dragger=undefined;});
  }
  signal.addEventListener("abort",()=>{cancelAnimationFrame(frame);clearTimeout(flashTimer);},{once:true});
}

