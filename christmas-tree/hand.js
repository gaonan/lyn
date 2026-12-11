const visionRoot = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21";
const handModel = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
let visionAssets, detectorTask;

export function prepareHandTracking() {
  visionAssets ??= Promise.all([
    import(visionRoot+"/vision_bundle.mjs"),
    fetch(handModel).then(response=>{
      if(!response.ok) throw new Error("Hand model unavailable");
      return response.arrayBuffer();
    }),
  ]).catch(error=>{
    visionAssets=undefined;
    throw error;
  });
  return visionAssets;
}

function loadHandDetector() {
  detectorTask ??= prepareHandTracking().then(async ([{FilesetResolver,HandLandmarker},model])=>{
    const wasm=await FilesetResolver.forVisionTasks(visionRoot+"/wasm");
    return HandLandmarker.createFromOptions(wasm,{
      baseOptions:{modelAssetBuffer:new Uint8Array(model)},runningMode:"VIDEO",numHands:1,
    });
  }).catch(error=>{
    detectorTask=undefined;
    throw error;
  });
  return detectorTask;
}
const fingers = [8,12,16,20];
const handPaths = [[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],
  [9,13,14,15,16],[13,17,18,19,20],[17,0]];

function segmentDistance(point,start,end,aspect) {
  const x=(point.x-start.x)*aspect, y=point.y-start.y;
  const dx=(end.x-start.x)*aspect, dy=end.y-start.y;
  const progress=Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy || 1)));
  return Math.hypot(x-progress*dx,y-progress*dy);
}

export function connectHand(button, preview, status, onHand, onLowLight) {
  const video=preview.querySelector("video"), canvas=preview.querySelector("canvas");
  const context=canvas.getContext("2d");
  let generation=0, opening=false, stream, detector, frame, lastTime=0, lastFrame=-1;
  let pinched=false, position, lastSeen=-Infinity, pinchFrames=0;
  let lastPose, poseFrames=0, pinchReady=false;
  const lightCanvas=document.createElement("canvas");
  lightCanvas.width=24;
  lightCanvas.height=16;
  const lightContext=lightCanvas.getContext("2d",{willReadFrequently:true});
  let lastLightCheck=0, lightCooldown=0, lightChecks=[], observed=0, recognized=0;

  function checkLight(time, stable){
    if(!lightContext || !onLowLight) return;
    observed++;
    if(stable) recognized++;
    if(time-lastLightCheck<500) return;
    lastLightCheck=time;
    try{
      lightContext.drawImage(video,0,0,24,16);
      const pixels=lightContext.getImageData(0,0,24,16).data;
      let dark=0;
      for(let i=0;i<pixels.length;i+=4){
        const luminance=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];
        if(luminance<57) dark++;
      }
      lightChecks.push(dark>(pixels.length/4)*.78 && recognized<observed*.45);
      if(lightChecks.length>8) lightChecks.shift();
      if(lightChecks.length===8 && lightChecks.filter(Boolean).length>=7 && time>=lightCooldown){
        lightCooldown=time+30000;
        onLowLight();
      }
    }catch{}
    observed=0;
    recognized=0;
  }

  function drawLandmarks(hand) {
    if (!context) return;
    if (hand && (canvas.width!==video.videoWidth || canvas.height!==video.videoHeight)) {
      canvas.width=video.videoWidth;
      canvas.height=video.videoHeight;
    }
    const {width,height}=canvas;
    context.clearRect(0,0,width,height);
    if (!hand) return;
    context.beginPath();
    for (const path of handPaths) {
      path.forEach((index,step)=>{
        const point=hand[index];
        if (!step) context.moveTo(point.x*width,point.y*height);
        else context.lineTo(point.x*width,point.y*height);
      });
    }
    context.strokeStyle="#ffda86";
    context.lineWidth=width*.008;
    context.lineCap="round";
    context.stroke();
    hand.forEach(({x,y},index)=>{
      const active=index===4||index===8;
      context.beginPath();
      context.arc(x*width,y*height,width*(active ? .011 : .007),0,2*Math.PI);
      context.fillStyle=active && pinched ? "#fff5ce" : active ? "#ffcd5e" : "#fff0d9";
      context.fill();
    });
  }

  function resetTracking() {
    drawLandmarks();
    pinched=false;
    pinchReady=false;
    pinchFrames=0;
    lastPose=undefined;
    poseFrames=0;
    position=undefined;
    lastSeen=-Infinity;
    onHand(null);
  }

  function stop(message) {
    generation++;
    opening=false;
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach(track=>track.stop());
    stream=undefined;
    video.srcObject=null;
    preview.hidden=true;
    lightChecks=[];
    observed=0;
    recognized=0;
    resetTracking();
    button.textContent="开启手势";
    if (message) status.textContent=message;
  }

  function update(time) {
    if (!stream) return;
    if (time-lastTime>=40 && video.readyState>=2 && video.currentTime!==lastFrame) {
      lastTime=time;
      lastFrame=video.currentTime;
      try {
        const hand=detector.detectForVideo(video,time).landmarks[0];
        if (hand?.length!==21) {
          checkLight(time,false);
          drawLandmarks();
          pinchFrames=0;
          poseFrames=0;
          if (position && time-lastSeen>150) resetTracking();
        } else {
          lastSeen=time;
          const tip=hand[8], thumb=hand[4], wrist=hand[0], palm=hand[9];
          const aspect=video.videoWidth/video.videoHeight || 1;
          const distance=(a,b)=>Math.hypot((a.x-b.x)*aspect,a.y-b.y);
          const scale=Math.max(.02,distance(wrist,palm),distance(hand[5],hand[17])*.92);
          const gap=distance(tip,thumb)/scale;
          const extendedFingers=fingers.filter(index=>
            distance(hand[index],wrist)>distance(hand[index-2],wrist)+scale*.18);
          const extended=extendedFingers.length;
          const palmGap=fingers.reduce((total,index)=>total+distance(hand[index],palm),0)/(fingers.length*scale);
          const thumbUp=(palm.y-thumb.y)>.38*scale && distance(thumb,hand[2])>.48*scale;
          const middle=hand[12], indexBase=hand[5];
          const indexReach=(tip.x-indexBase.x)*aspect, middleReach=(middle.x-palm.x)*aspect;
          const reachX=(indexReach+middleReach)/2;
          const reachY=(tip.y-indexBase.y+middle.y-palm.y)/2;
          const horizontalTwo=extended===2 && extendedFingers[0]===8 && extendedFingers[1]===12 &&
            indexReach*middleReach>0 && Math.abs(reachX)>.42*scale && Math.abs(reachX)>1.08*Math.abs(reachY);
          const curledOthers=extendedFingers.filter(index=>index!==8).length<=1;
          // Crossed fingertips can touch the side of a finger without the two tips touching.
          const crossGap=Math.min(segmentDistance(thumb,hand[6],tip,aspect),
            segmentDistance(tip,hand[3],thumb,aspect))/scale;
          const tipFromPalm=distance(tip,palm)/scale;
          let pose;
          if (extended===4 && gap>.6) pose="open";
          else if (extended===0 && palmGap<.69 && gap>.42 && thumbUp) pose="thumb-up";
          else if (horizontalTwo) pose="rotate";
          else if (curledOthers && palmGap<1.13 && gap<.95 && crossGap<.39 &&
                   tipFromPalm>.49) pose="finger-heart";
          else if (extended===0 && palmGap<.61) pose="fist";
          else if (extended===1 && extendedFingers[0]===8) pose="point";
          const heartCandidate=(pose===undefined || pose==="point") && curledOthers &&
            palmGap<1.25 && gap<1.04 && crossGap<.54 && tipFromPalm>.43;
          poseFrames=pose===lastPose ? poseFrames+1 : 1;
          lastPose=pose;

          if (!pinched && gap>.55 && pose!=="fist") pinchReady=true;
          const canPinch=pose===undefined || pose==="finger-heart";
          const nextPinch=pinched ? gap<.55 : pinchReady && canPinch && gap<.36;
          pinchFrames=nextPinch===pinched ? 0 : pinchFrames+1;
          if (pinchFrames===2) {
            pinched=nextPinch;
            pinchFrames=0;
          }
          drawLandmarks(hand);
          const clamp=n=>Math.max(0,Math.min(1,n));
          const x=clamp((.92-tip.x)/.84), y=clamp((tip.y-.08)/.84);
          const travel=position ? Math.hypot(x-position.x,y-position.y) : 1;
          const follow=Math.min(.84,.34+travel*4);
          position=position ? {x:position.x+(x-position.x)*follow,y:position.y+(y-position.y)*follow} : {x,y};
          const stablePose=poseFrames>=(pose==="finger-heart" ? 2 : 3) ? pose : undefined;
          checkLight(time,Boolean(stablePose || pinched));
          onHand({...position,pinched,fist:pose==="fist",rawPose:pose,heartCandidate,rotationX:1-(palm.x+wrist.x)/2,
            stablePose,
            pose:poseFrames===4 ? pose : undefined});
        }
      } catch {
        resetTracking();
        status.textContent="手势识别已暂停，可以继续点按挂件。";
        return;
      }
    }
    frame=requestAnimationFrame(update);
  }

  button.addEventListener("click",async()=>{
    if (opening || stream) { stop("摄像头已关闭，可随时重新开启"); return; }
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent="当前浏览器无法开启摄像头，可以继续点按挂件。";
      return;
    }
    const ticket=++generation;
    opening=true;
    button.textContent="取消开启";
    status.textContent="正在开启摄像头…";
    const tracking=loadHandDetector();
    // Hardware permission can stay pending while the recognition assets finish loading.
    tracking.catch(()=>{});
    try {
      const camera=await navigator.mediaDevices.getUserMedia({
        audio:false,video:{facingMode:"user",width:{ideal:480},height:{ideal:360},frameRate:{ideal:20}},
      });
      if (ticket!==generation) { camera.getTracks().forEach(track=>track.stop()); return; }
      stream=camera;
      video.srcObject=camera;
      await video.play();
      if (ticket!==generation) return;
      opening=false;
      preview.hidden=false;
      button.textContent="关闭手势";
      status.textContent="摄像头已开启，正在加载手势识别…";
      const activeDetector=await tracking;
      if (ticket!==generation) return;
      detector=activeDetector;
      status.textContent="张掌散开 · 握拳聚拢 · 食指停留摘下";
      lastFrame=-1;
      frame=requestAnimationFrame(update);
    } catch (error) {
      if (ticket!==generation) return;
      if (!preview.hidden) {
        status.textContent="暂时无法启动手势识别，可以继续点按挂件。";
        return;
      }
      stop(error.name==="NotAllowedError"
        ? "摄像头权限未开启，可以继续点按挂件。"
        : "暂时无法启动手势，可以继续点按挂件。");
    }
  });
  preview.querySelector("[data-camera-close]").addEventListener("click",()=>{
    stop("摄像头已关闭，可随时重新开启");
  });
  window.addEventListener("pagehide",()=>stop());
}
