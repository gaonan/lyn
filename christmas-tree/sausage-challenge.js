const duration=15000;
const edge=.13;

export function playSausageChallenge({content,signal,settle,onStart}){
  const area=document.createElement("div");
  area.className="challenge slicing-game";
  area.innerHTML=`
    <p>用食指从上往下或从下往上划过烤肠，也可以直接在屏幕上划。不要划得太快哦。</p>
    <div class="slicing-clock"><span>15.0 秒</span><span>0 段</span></div>
    <div class="slicing-board" tabindex="0" aria-label="切烤肠。可用食指划、触屏划，或按空格切段">
      <div class="slicing-sausage"></div><i class="slicing-slash" hidden></i><i class="slicing-tip" hidden></i>
    </div>
    <p class="slicing-start-hint">食指对准「开始」停留 2 秒，等光圈走满就开局。</p>
    <button class="submit" type="button">开始</button>`;
  content.replaceChildren(area);
  const board=area.querySelector(".slicing-board"), sausage=area.querySelector(".slicing-sausage");
  const slash=area.querySelector(".slicing-slash"), start=area.querySelector("button");
  const tip=area.querySelector(".slicing-tip");
  const startHint=area.querySelector(".slicing-start-hint");
  const [time,count]=area.querySelectorAll(".slicing-clock span");
  const cuts=[];
  let deadline=0, frame, origin, pointer, finished=false, slashAnimation;

  function pieces(){return cuts.length ? cuts.length+1 : 0;}
  function render(point=-1){
    const limits=[0,...cuts,1];
    sausage.replaceChildren(...limits.slice(1).map((right,i)=>{
      const segment=document.createElement("span");
      segment.style.flexGrow=String(right-limits[i]);
      if(right===point || limits[i]===point) segment.className="just-cut";
      return segment;
    }));
    count.textContent=pieces()+" 段";
  }
  function cut(point){
    if(!deadline || finished || performance.now()>=deadline ||
      point<.035 || point>.965 || cuts.some(value=>Math.abs(point-value)<.025)) return;
    cuts.push(point);
    cuts.sort((a,b)=>a-b);
    render(point);
    slash.style.left=(12+point*76)+"%";
    slash.hidden=false;
    slashAnimation?.cancel();
    slashAnimation=slash.animate([{opacity:0,transform:"translateY(-40%) rotate(18deg)"},
      {opacity:1,transform:"translateY(0) rotate(18deg)",offset:.24},
      {opacity:0,transform:"translateY(22%) rotate(18deg)"}],{duration:370,fill:"forwards"});
  }
  function finish(){
    if(finished) return;
    finished=true;
    tip.hidden=true;
    cancelAnimationFrame(frame);
    settle(pieces(),"切出了 "+pieces()+" 段 · "+pieces()+" 分");
  }
  function tick(now){
    time.textContent=(Math.max(0,deadline-now)/1000).toFixed(1)+" 秒";
    if(now>=deadline) finish();
    else frame=requestAnimationFrame(tick);
  }
  function move(x,y,fromHand=false){
    if(!deadline || finished) return;
    const bounds=board.getBoundingClientRect();
    const px=(x-bounds.left)/bounds.width, py=(y-bounds.top)/bounds.height-.5;
    tip.hidden=!fromHand || px<0 || px>1 || Math.abs(py)>.5;
    if(!tip.hidden){
      tip.style.left=(px*100)+"%";
      tip.style.top=((py+.5)*100)+"%";
    }
    const side=py< -edge ? -1 : py>edge ? 1 : 0, now=performance.now();
    if(side && origin && side!==origin.side && now-origin.time<=440){
      const crossing=origin.x+(px-origin.x)*(-origin.y)/(py-origin.y);
      cut((crossing-.12)/.76);
    }
    if(side) origin={side,x:px,y:py,time:now};
  }
  start.onclick=()=>{
    deadline=performance.now()+duration;
    start.hidden=true;
    startHint.hidden=true;
    onStart();
    board.focus();
    frame=requestAnimationFrame(tick);
  };
  board.onpointerdown=event=>{
    if(event.button!==0 || !deadline || finished) return;
    pointer=event.pointerId;
    origin=undefined;
    board.setPointerCapture(pointer);
    move(event.clientX,event.clientY);
  };
  board.onpointermove=event=>{if(event.pointerId===pointer) move(event.clientX,event.clientY);};
  for(const name of ["pointerup","pointercancel","lostpointercapture"]){
    board.addEventListener(name,event=>{
      if(event.pointerId===pointer){pointer=undefined;origin=undefined;}
    });
  }
  board.onkeydown=event=>{
    if(event.code!=="Space" || event.repeat || !deadline || finished) return;
    event.preventDefault();
    const limits=[0,...cuts,1];
    const widths=limits.slice(1).map((right,i)=>right-limits[i]);
    const widest=widths.indexOf(Math.max(...widths));
    cut(limits[widest]+widths[widest]/2);
  };
  signal.addEventListener("abort",()=>{cancelAnimationFrame(frame);slashAnimation?.cancel();},{once:true});
  render();
  return {startButton:start,hand(data){
    if(pointer!==undefined) return;
    if(data?.rawPose==="point") move(data.x*innerWidth,data.y*innerHeight,true);
    else{origin=undefined;tip.hidden=true;}
  },close(){if(deadline) finish();}};
}
