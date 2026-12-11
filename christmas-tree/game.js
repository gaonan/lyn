import {connectHand,prepareHandTracking} from "./hand.js?v=15";
import {createFilmCanvas,keepsakeText,paintFilmPhoto,shareImage} from "../keepsake.js?v=20261210-r1";
import {createRecordClaim,formatRecordNumber} from "../record-claim.js?v=20261127-palette";
import {createTree} from "./scene.js?v=5";
import {puzzlePicture} from "./puzzle-shapes.js?v=2";
import {playHeartChallenge} from "./heart-challenge.js?v=2";
import {playCameraChallenge} from "./camera-challenge.js?v=2";
import {playSausageChallenge} from "./sausage-challenge.js?v=2";
import {publicVoiceJson} from "./public-voice.js?v=20261210-voice-bridge";

const $=selector=>document.querySelector(selector);
const stage=$("#stage"), welcome=$("#welcome"), guide=$("#guide"), prize=$("#prize");
const guideSeenKey="carnation7-christmas-guide-seen-v2";
const content=$("#prize-content"), title=$("#prize-title"), feedback=$("#prize-feedback");
const cameraStartHint=$("#camera-start-hint");
const preview=$("#camera-preview");
const previewVideo=preview.querySelector("video");
const pointsPerLevel=100;

function dockPreview(){
  const destination=prize.open ? prize : guide.open ? guide : stage;
  if(preview.parentElement===destination) return;
  const focused=preview.contains(document.activeElement);
  destination.append(preview);
  if(previewVideo.srcObject) previewVideo.play().catch(()=>{});
  if(focused) preview.querySelector("button").focus();
}
const prizeGestures=$("#prize-gestures"), songAudio=$("#prize-audio"), answerPointer=$("#answer-pointer");
const prizeRank=$("#prize-rank"), prizeBase=$("#prize-base"), prizeBonus=$("#prize-bonus");
const prizeBadges=$("#prize-badges"), prizeNotice=$("#prize-notice");
const fistHold=350, answerHold=500, sausageStartHold=2000;
const fistDelayByBox={wish:2600,puzzle:2600,camera:8000,sausage:8000};
const archiveRoot=location.hostname==="gaonan.github.io" ? "https://lyn.lipopo.org" : "";
const stageHost=location.hostname==="velvet-7k2m.lipopo.org";
const wall=archiveRoot+"/api/wall-messages", voice=archiveRoot+"/api/voice/";
const saveKey="carnation7-christmas-blind-box-v1";
const totalsKey="carnation7-christmas-dedication-v1";
const totals={wall:Number($("#wall-total").textContent),song:Number($("#song-total").textContent)};
let totalsRefreshing=false;
try{
  const savedTotals=JSON.parse(localStorage.getItem(totalsKey));
  for(const name of Object.keys(totals)){
    if(Number.isSafeInteger(savedTotals?.[name])&&savedTotals[name]>=0) totals[name]=savedTotals[name];
  }
}catch{}
const outfits=[
  "素色棉麻小背心","奶黄针织毛衣","牛仔背带裤","运动卫衣棒球帽","中式盘扣长袍",
  "粉橘花瓣毛绒","英伦格纹西装","明黄织金马褂","金灿亮片礼服","冰雪皮草礼服",
  "街头金链卫衣","洛丽塔宫廷洋装","蓝金刺绣王袍","冰晶雪花披风","圣诞红绒金冠",
];
const boxes=[
  {type:"wish",weight:49,title:"粉丝给宁哥的留言小纸条",rank:"N",base:5},
  {type:"song",weight:30,title:"听同担唱歌猜歌名",rank:"R",base:5,bonus:"+25"},
  {type:"puzzle",weight:10,title:"照片拼图",rank:"R",base:5,bonus:"+50/4"},
  {type:"sausage",weight:2,title:"来根肠",rank:"SR",scoreLabel:"一段 1 分"},
  {type:"hearts",weight:3,title:"十秒比心",rank:"SR",scoreLabel:"每颗心 1 分"},
  {type:"camera",weight:1,title:"女明星找机位",rank:"SSR",scoreLabel:"通关 100"},
  {type:"write",weight:5,title:"给宁留言",rank:"R",base:5,bonus:"+25"},
];

function restore(){
  let saved;
  try{saved=JSON.parse(localStorage.getItem(saveKey));}catch{}
  const {score,pieces,pieceMasks,solved,puzzleDraws,starterCards,wishes,legacyWishes,wishStyles,songs}=saved ?? {};
  function list(value,valid,limit){return Array.isArray(value) ? [...new Set(value.filter(valid))].slice(0,limit) : [];}
  // Earlier saves tracked in-order pieces by count. Convert once to a mask.
  const masks=Array.from({length:6},(_,index)=>{
    if(Number.isInteger(pieceMasks?.[index])) return pieceMasks[index]&15;
    const count=Math.min(4,Math.max(0,Math.floor(Number(pieces?.[index])||0)));
    return (1<<count)-1;
  });
  return {score:Number.isSafeInteger(score)&&score>=0 ? score : 0,
    pieceMasks:masks, solved:Array.from({length:6},(_,index)=>solved?.[index]===true && masks[index]===15),
    puzzleDraws:Number.isSafeInteger(puzzleDraws) && puzzleDraws>=0 ? puzzleDraws : 0,
    starterCards:list(starterCards,type=>boxes.some(box=>box.type===type),7),
    wishes:list(wishes,number=>Number.isSafeInteger(number)&&number>0,10),
    legacyWishes:list(legacyWishes,id=>Number.isSafeInteger(id)&&id>0,10),
    wishStyles:list(wishStyles,kind=>["foreign","long","signed"].includes(kind),3),
    songs:Array.isArray(songs) ? songs.filter(id=>typeof id==="string").slice(0,10) : []};
}

const state=restore();
const baubles=Array.from({length:40},()=>({kind:"box"}));
const photos=Array.from({length:6},(_,index)=>({kind:"photo",url:"./puzzle-"+(index+1)+".webp",
  thumbnail:"./puzzle-thumb-"+(index+1)+".webp",number:index+1}));
let round, lastLevel, sample=[], countsTask, catalogTask;
let fistSince, fistConsumed=false, audioPrimed=false;
let nextTestBox;
let lastHandPose, waitForPalmRelease=false;
let pendingUpgrade, upgrading=false, lightTipTimeout;
const upgrade=$("#dog-upgrade"), upgradeDog=upgrade.querySelector("img"), bark=$("#upgrade-barks");
let soundContext, barkClip, barkTask;
const treeMusic=$("#tree-music"), musicToggle=$("#tree-music-toggle");
let wantsMusic=treeMusic.hasAttribute("src");
let musicGain, musicFrame, musicRevision=0;
const musicLevel=.23;
musicToggle.hidden=!wantsMusic;
function syncMusic(){
  musicToggle.setAttribute("aria-pressed",String(wantsMusic));
  const shouldPlay=wantsMusic && welcome.hidden && round?.type!=="song";
  if(shouldPlay && !treeMusic.paused) return;
  const revision=++musicRevision;
  cancelAnimationFrame(musicFrame);
  if(!shouldPlay){
    treeMusic.pause();
    return;
  }
  if(musicGain){
    musicGain.gain.cancelScheduledValues(soundContext.currentTime);
    musicGain.gain.setValueAtTime(0,soundContext.currentTime);
  }else treeMusic.volume=0;
  treeMusic.play().then(()=>{
    if(revision!==musicRevision) return;
    if(musicGain){
      musicGain.gain.linearRampToValueAtTime(musicLevel,soundContext.currentTime+2.2);
      return;
    }
    const started=performance.now();
    function fade(now){
      const progress=Math.min(1,(now-started)/2200);
      treeMusic.volume=progress*musicLevel;
      if(progress<1) musicFrame=requestAnimationFrame(fade);
    }
    musicFrame=requestAnimationFrame(fade);
  }).catch(()=>{});
}
musicToggle.onclick=()=>{wantsMusic=!wantsMusic;syncMusic();};
const claim=createRecordClaim({scope:"christmas-blind-box"});
const stageScene=createTree({host:$("#tree"),stage,onOpen:openOrnament,status:$("#status"),
  cameraActive:()=>!preview.hidden,isBlocked:()=>prize.open||guide.open||!welcome.hidden||upgrading});
baubles.forEach(stageScene.addItem);
photos.filter((_,i)=>state.solved[i]).forEach(stageScene.addItem);

async function json(url,options){
  const response=await fetch(url,{cache:"no-store",...options});
  if(!response.ok) throw Error("HTTP "+response.status);
  return response.json();
}

function displayTotals(){
  for(const [name,value] of Object.entries(totals)){
    for(const label of document.querySelectorAll("[data-"+name+"-total]")){
      label.textContent=value.toLocaleString("zh-CN");
    }
  }
}

async function refreshTotals(){
  if(totalsRefreshing || document.hidden) return;
  totalsRefreshing=true;
  const root=stageHost ? "https://lyn.lipopo.org" : archiveRoot;
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),9000);
  try{
    const options={signal:controller.signal};
    const [wallResult,songResult]=await Promise.allSettled([
      json(root+"/api/wall-messages",options).then(data=>data.total),
      (stageHost ? json(root+"/api/voice/song-counts",options) : publicVoiceJson("song-counts",options)).then(data=>{
        if(!data.counts || typeof data.counts!=="object") throw Error("Missing totals");
        return Object.values(data.counts).reduce((sum,count)=>sum+(Number(count)||0),0);
      }),
    ]);
    for(const [name,result] of [["wall",wallResult],["song",songResult]]){
      if(result.status==="fulfilled" && Number.isSafeInteger(result.value) && result.value>=0){
        totals[name]=result.value;
      }
    }
    try{localStorage.setItem(totalsKey,JSON.stringify(totals));}catch{}
    displayTotals();
  }finally{
    clearTimeout(timeout);
    totalsRefreshing=false;
  }
}

function level(){
  return Math.min(outfits.length,Math.floor(state.score/pointsPerLevel)+1);
}

function syncScore(){
  const current=level();
  $("#dog-level").textContent="Lv."+current;
  $("#dog-costume").textContent=outfits[current-1];
  const points=current===outfits.length ? Math.min(pointsPerLevel,state.score-(current-1)*pointsPerLevel) :
    state.score%pointsPerLevel;
  $("#dog-progress").value=points;
  $("#dog-points").textContent=points===pointsPerLevel ? "满级 · "+state.score+" 分" :
    points+" / "+pointsPerLevel+" 分";
  if(lastLevel!==current){
    if(lastLevel===undefined) stageScene.setDog(current);
    else pendingUpgrade=current;
    lastLevel=current;
  }
}

async function animateUpgrade(){
  if(!pendingUpgrade || prize.open || upgrading) return;
  const current=pendingUpgrade;
  pendingUpgrade=undefined;
  upgrading=true;
  upgradeDog.src="./dog-"+current+".webp";
  try{
    await upgradeDog.decode();
    stageScene.hideDog();
    upgrade.hidden=false;
    if(soundContext?.state==="running" && barkClip){
      const sound=soundContext.createBufferSource();
      sound.buffer=barkClip;
      sound.connect(soundContext.destination);
      sound.start();
    }else{
      bark.currentTime=0;
      bark.play().catch(()=>{});
    }
    const start=upgradeDog.getBoundingClientRect(), end=stageScene.dogLanding?.();
    const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
    const move=end && !reduce ? `translate(${end.x-start.x-start.width/2}px,${end.y-start.y-start.height/2}px) scale(${end.height/start.height})` : "none";
    const motion=upgradeDog.animate([
      {transform:reduce?"none":"scale(.72)",opacity:0},
      {transform:"none",opacity:1,offset:.16},
      {transform:"none",opacity:1,offset:.55},
      {transform:move,opacity:1},
    ],{duration:reduce?950:2150,easing:"ease-in-out",fill:"forwards"});
    await motion.finished;
    motion.cancel();
  }catch{}finally{
    stageScene.setDog(current);
    upgrade.hidden=true;
    upgrading=false;
  }
}

function saveProgress(){
  try{localStorage.setItem(saveKey,JSON.stringify(state));}catch{}
}

function grantPoints(points){
  const previous=level();
  state.score+=points;
  saveProgress();
  syncScore();
  return level()>previous ? "呆米解锁「"+outfits[level()-1]+"」" : "";
}

function award(active,points,message=""){
  if(active!==round || active.settled) return;
  active.settled=true;
  const unlocked=points ? grantPoints(points) : "";
  if(points && !prizeBonus.hidden) prizeBonus.dataset.earned="";
  feedback.textContent=[message,unlocked].filter(Boolean).join(" · ");
}

function notice(active,message){
  clearTimeout(active.noticeTimer);
  prizeNotice.textContent=message;
  prizeNotice.hidden=false;
  active.noticeTimer=setTimeout(()=>{
    prizeNotice.hidden=true;
  },1500);
}

function node(tag,text,className){
  const element=document.createElement(tag);
  if(text) element.textContent=text;
  if(className) element.className=className;
  return element;
}

function button(text,click){
  const element=node("button",text);
  element.type="button";
  element.onclick=click;
  return element;
}

function shuffled(values){
  const result=Array.from(values);
  for(let i=result.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}

function drawBox(){
  if(nextTestBox){
    const box=nextTestBox;
    nextTestBox=undefined;
    return box;
  }
  const remaining=boxes.filter(box=>!state.starterCards.includes(box.type));
  if(remaining.length){
    const first=state.starterCards.length===0 ? remaining.filter(box=>box.rank!=="N") : remaining;
    return first[Math.floor(Math.random()*first.length)];
  }
  let roll=Math.random()*100;
  return boxes.find(box=>(roll-=box.weight)<0) ?? boxes.at(-1);
}

function release(active){
  active.controller.abort();
  if(active.type==="song") resetSongPlayer(active);
  resetButtonAim(active);
  cancelAnimationFrame(active.frame);
  clearTimeout(active.noticeTimer);
  clearTimeout(active.fistReadyTimer);
  prizeNotice.hidden=true;
  if(active.imageUrl) URL.revokeObjectURL(active.imageUrl);
  if(round===active) round=undefined;
  if(active.type==="song") syncMusic();
}

function openPrize(box){
  if(prize.open || !welcome.hidden || guide.open) return;
  if(round) release(round);
  const active=round={...box,controller:new AbortController()};
  if(box.rank) cameraStartHint.hidden=true;
  if(box.type==="song") syncMusic();
  content.replaceChildren();
  feedback.textContent="";
  title.textContent=box.title;
  prize.dataset.kind=box.type;
  prizeBadges.hidden=!box.rank;
  prizeRank.hidden=!box.rank;
  prizeRank.textContent=box.rank??"";
  prizeRank.dataset.rank=box.rank??"";
  prizeBase.textContent=box.scoreLabel??box.base??"";
  prizeBonus.textContent=box.bonus??"";
  prizeBonus.hidden=!box.bonus;
  prizeBonus.removeAttribute("data-earned");
  const closeDelay=fistDelayByBox[box.type]??6000;
  active.fistReadyAt=performance.now()+closeDelay;
  prizeGestures.textContent="";
  active.fistReadyTimer=setTimeout(()=>{
    if(round===active && prize.open) prizeGestures.textContent="握拳关闭";
  },closeDelay);
  fistSince=undefined;
  prize.showModal();
  dockPreview();
  if(box.base) feedback.textContent=grantPoints(box.base);
  return active;
}

function openOrnament(item){
  if(!item || prize.open || !welcome.hidden || guide.open) return;
  const active=openPrize(item.kind==="photo" ? {type:"photo",title:"相框 "+item.number} : drawBox());
  if(!active) return;
  if(item.kind==="photo"){
    showPhoto(item);
    return;
  }
  if(!state.starterCards.includes(active.type)){
    state.starterCards.push(active.type);
    saveProgress();
  }
  const handlers={wish:showWish,song:showSong,puzzle:showPuzzle,sausage:showSausage,
    hearts:showHearts,camera:showCameraGame,write:showWrite};
  handlers[active.type](active);
}

function retry(active,message,load){
  if(active!==round || !prize.open) return;
  content.replaceChildren(node("p",message),button("重试",()=>load(active)));
}

function isEarlyWish(){
  return state.wishes.length+state.legacyWishes.length<10;
}

async function fetchSample(signal){
  const data=await json(wall+"?pick=christmas"+(isEarlyWish()?"":"&phase=late"),{signal});
  const messages=data.messages.filter(message=>typeof message.text==="string");
  const numbered=messages.filter(message=>Number.isSafeInteger(message.number) && message.number>0);
  if(numbered.length || !messages.length) return numbered;
  if(!stageHost) return messages.filter(message=>Number.isSafeInteger(message.id) && message.id>0)
    .map(({id,text})=>({id,text}));
  return shuffled([
    {number:1,text:"Merry Christmas, Ning! May your music keep bringing us together. — Demo",sample:true},
    {number:2,text:"愿这一树星光陪你走过冬天。祝宁哥圣诞快乐！\n——测试署名",sample:true},
    {number:3,text:"Buon Natale, Ning! Grazie per le tue canzoni. — Demo",sample:true},
  ]);
}

function wishStyles(text){
  const letters=text.match(/\p{L}/gu)??[];
  return [letters.length>=3 && letters.filter(letter=>/\p{Script=Han}/u.test(letter)).length*2<letters.length && "foreign",
    text.replace(/\s/g,"").length>=80 && "long",
    /(?:署名|落款|签名|来自|From[:：]?|(?:^|\s)[—－]{1,2}\s*\S)/iu.test(text) && "signed"].filter(Boolean);
}

function chooseWish(){
  if(!isEarlyWish()) return sample.shift();
  const seen=message=>message.number ? state.wishes.includes(message.number) :
    state.legacyWishes.includes(message.id);
  const fresh=sample.filter(message=>!seen(message));
  const candidates=fresh.length ? fresh : sample;
  const [selected]=candidates.map(message=>({message,score:Math.random()+
    wishStyles(message.text).filter(style=>!state.wishStyles.includes(style)).length*2}))
    .sort((a,b)=>b.score-a.score);
  if(!selected) return;
  const {message}=selected;
  sample.splice(sample.indexOf(message),1);
  if(!seen(message)){
    if(message.number) state.wishes.push(message.number);
    else state.legacyWishes.push(message.id);
  }else if(sample.every(seen)) sample=[];
  state.wishStyles=[...new Set([...state.wishStyles,...wishStyles(message.text)])];
  saveProgress();
  if(!isEarlyWish()) sample=[];
  return message;
}

async function showWish(active){
  content.replaceChildren(node("p","正在拆开金色纸条…","quiet"));
  try{
    if(!sample.length) sample=await fetchSample(active.controller.signal);
    if(active!==round || !prize.open) return;
    const message=chooseWish();
    if(!message) throw Error("No public messages");
    const ornament=node("figure",null,"paper-reveal");
    const ink=node("div",null,"paper-ink");
    const number=message.number ? formatRecordNumber(message.number) : "本站第"+message.id+"号留言";
    const words=node("p",message.text);
    words.tabIndex=0;
    ink.append(words,node("strong",message.sample ? "测试纸条 · "+number : number));
    ornament.append(ink);
    content.replaceChildren(ornament);
    const fit=()=>{
      words.style.fontSize="";
      let size=Number.parseFloat(getComputedStyle(words).fontSize);
      while(words.scrollHeight>words.clientHeight+1 && size>9){
        size=Math.max(9,size-.5);
        words.style.fontSize=size+"px";
      }
    };
    const resize=new ResizeObserver(fit);
    resize.observe(ornament);
    active.controller.signal.addEventListener("abort",()=>resize.disconnect(),{once:true});
    fit();
    award(active,0);
  }catch{
    retry(active,"暂时读不到留言。",showWish);
  }
}

function getCounts(){
  countsTask??=publicVoiceJson("song-counts").then(data=>data.counts??data).catch(error=>{
    countsTask=undefined;
    throw error;
  });
  return countsTask;
}

function getCatalog(){
  catalogTask??=json("./song-names.json").catch(error=>{
    catalogTask=undefined;
    throw error;
  });
  return catalogTask;
}

async function pickRecording(id,count,signal,early){
  if(early){
    const {messages}=await publicVoiceJson("messages?"+new URLSearchParams({song:id,sort:"popular"}),{signal});
    const popular=messages.filter(take=>/^[a-f0-9]{32}$/.test(take.id)).slice(0,5);
    return popular.map(take=>({take,priority:Math.random()*(1+Math.log1p(Number(take.likes)||0))}))
      .sort((a,b)=>b.priority-a.priority)[0]?.take;
  }
  const rank=Math.floor(Math.random()*count);
  const reverse=rank>=count/2;
  let position=reverse ? count-rank-1 : rank;
  const query=new URLSearchParams({song:id,sort:reverse?"oldest":"newest"});
  let fallback;
  while(true){
    const {messages,next}=await publicVoiceJson("messages?"+query,{signal});
    const takes=messages.filter(take=>/^[a-f0-9]{32}$/.test(take.id));
    const match=takes[position];
    if(match) return match;
    fallback=takes.at(-1) ?? fallback;
    position-=takes.length;
    if(!next || next===query.get("before")) return fallback;
    query.set("before",next);
  }
}

function resetButtonAim(active){
  active.aimedButton?.removeAttribute("data-aimed");
  active.aimedButton=undefined;
  answerPointer.hidden=true;
}

function resetSongPlayer(active){
  active.songReady=false;
  cancelAnimationFrame(active.clipFrame);
  songAudio.onloadedmetadata=null;
  songAudio.onplaying=null;
  songAudio.onpause=null;
  songAudio.ontimeupdate=null;
  songAudio.onerror=null;
  songAudio.pause();
  songAudio.hidden=true;
  songAudio.removeAttribute("src");
  songAudio.load();
}

function playSong(active){
  if(!active.songReady){
    return;
  }
  if(!songAudio.paused || active.startingClip) return;
  active.startingClip=true;
  songAudio.currentTime=active.clipStart;
  songAudio.play().catch(error=>{
    if(active!==round || !prize.open || !active.songReady) return;
    if(error.name==="NotAllowedError") feedback.textContent="点「重播」即可听唱段。";
  }).finally(()=>{active.startingClip=false;});
}

function aimAtButton(active,data,scope,hold=answerHold){
  if(active.settled || !scope.isConnected || data?.rawPose!=="point"){
    resetButtonAim(active);
    return;
  }
  const x=data.x*innerWidth, y=data.y*innerHeight;
  const button=document.elementFromPoint(x,y)?.closest("button:enabled");
  const target=scope.contains(button) ? button : undefined;
  const now=performance.now();
  if(target!==active.aimedButton){
    resetButtonAim(active);
    if(target){
      active.aimedButton=target;
      active.aimedAt=now;
      target.setAttribute("data-aimed","");
    }
  }
  answerPointer.hidden=false;
  answerPointer.style.left=x+"px";
  answerPointer.style.top=y+"px";
  const progress=target ? Math.min(1,(now-active.aimedAt)/hold) : 0;
  answerPointer.style.setProperty("--answer-progress",progress*100+"%");
  if(progress===1){
    resetButtonAim(active);
    target.click();
  }
}

async function showSong(active){
  let options;
  active.hand=data=>{if(options) aimAtButton(active,data,options);};
  content.replaceChildren(node("p","正在找一段同担唱过的歌…","quiet"));
  try{
    const [counts,catalog]=await Promise.all([getCounts(),getCatalog()]);
    const early=state.songs.length<10;
    const available=shuffled(Object.keys(counts).filter(id=>counts[id]>0 && catalog[id]));
    if(early) available.sort((a,b)=>Number(state.songs.includes(a))-Number(state.songs.includes(b)));
    const {signal}=active.controller;
    let recording, answer, songId;
    for(const id of available.slice(0,6)){
      recording=await pickRecording(id,Number(counts[id]),signal,early);
      if(!recording) continue;
      answer=catalog[id];
      songId=id;
      break;
    }
    if(active!==round || !prize.open) return;
    if(!recording) throw Error("No recording");
    const choices=shuffled([answer,...shuffled(new Set(Object.values(catalog).filter(name=>name!==answer))).slice(0,3)]);
    if(choices.length!==4) throw Error("Missing alternatives");
    const label=node("p",recording.nickname ? "同担演唱 · "+recording.nickname : "同担演唱","quiet");
    const clipControls=node("div",null,"song-clip-controls");
    const listen=button("重播",()=>playSong(active));
    listen.disabled=true;
    const meter=node("progress");
    meter.max=10;
    meter.value=0;
    meter.setAttribute("aria-label","唱段播放进度");
    const abandon=button("放弃",()=>{
      songAudio.pause();
      finish(0,"已放弃，正确答案是《"+answer+"》。");
    });
    abandon.className="song-abandon";
    clipControls.append(listen,meter,abandon);
    options=node("div",null,"box-options");
    function finish(points,message){
      if(active.settled) return;
      award(active,points,message);
      if(points){
        const result=node("strong","猜对了 +25分","song-result");
        result.setAttribute("role","status");
        content.append(result);
        result.addEventListener("animationend",()=>result.remove(),{once:true});
      }
      for(const option of options.children) option.disabled=true;
      abandon.disabled=true;
      resetButtonAim(active);
    }
    for(const song of choices){
      const choice=button(song,()=>{
        if(song===answer) finish(25,"");
        else finish(0,"正确答案是《"+answer+"》。");
      });
      choice.disabled=true;
      options.append(choice);
    }
    const updateClip=()=>{
      if(!active.songReady) return;
      meter.value=Math.max(0,songAudio.currentTime-active.clipStart);
      if(!songAudio.paused && songAudio.currentTime>=active.clipEnd-.025) songAudio.pause();
    };
    const followClip=()=>{
      updateClip();
      if(!songAudio.paused) active.clipFrame=requestAnimationFrame(followClip);
    };
    songAudio.onloadedmetadata=()=>{
      const duration=songAudio.duration;
      if(!Number.isFinite(duration) || duration<=0) return;
      const length=Math.min(10,duration);
      active.clipStart=Math.random()*Math.max(0,duration-length);
      active.clipEnd=active.clipStart+length;
      meter.max=length;
      active.songReady=true;
      listen.disabled=false;
      if(!active.settled) playSong(active);
    };
    songAudio.onplaying=()=>{
      listen.disabled=true;
      if(!active.settled) for(const option of options.children) option.disabled=false;
      if(feedback.textContent.startsWith("点「重播」")) feedback.textContent="";
      if(!active.played && early){
        state.songs.push(songId);
        saveProgress();
      }
      active.played=true;
      cancelAnimationFrame(active.clipFrame);
      followClip();
    };
    songAudio.onpause=()=>{
      cancelAnimationFrame(active.clipFrame);
      listen.disabled=false;
    };
    songAudio.ontimeupdate=updateClip;
    songAudio.onerror=()=>{
      resetSongPlayer(active);
      resetButtonAim(active);
      retry(active,"这段录音暂时无法播放。",showSong);
    };
    content.replaceChildren(label,clipControls,node("p","食指停在答案上选择","song-gesture quiet"),options);
    songAudio.src=voice+"audio/"+recording.id+".m4a";
  }catch{
    retry(active,"暂时读不到同担录音。",showSong);
  }
}

function showPhoto(photo){
  const image=node("img",null,"frame-result");
  image.src=photo.url;
  image.alt="已拼成的照片 "+photo.number;
  content.replaceChildren(image);
}

function showPuzzle(active){
  const draw=Math.floor(Math.random()*24);
  const index=Math.floor(draw/4), part=draw%4;
  const bit=1<<part, photo=photos[index];
  const repeated=Boolean(state.pieceMasks[index]&bit);
  const teach=++state.puzzleDraws<=2;
  state.pieceMasks[index]|=bit;
  saveProgress();
  showPuzzlePreview(index,repeated ? -1 : part);
  const result=repeated ? "啊喔，重复了。" : "得到了一块新的拼图。";
  feedback.textContent=[result,feedback.textContent].filter(Boolean).join(" · ");
  if(teach) notice(active,"每收到一块拼图+5，拼成完整的额外+50");
}

function showPuzzlePreview(index,featured=-1){
  const grid=node("div",null,"puzzle-grid");
  grid.setAttribute("aria-label","已收集的拼图碎片");
  grid.append(puzzlePicture(photos[index].thumbnail,state.pieceMasks[index],{featured}));
  content.replaceChildren(grid);
  if(state.solved[index]){
    content.append(button("查看完整照片",()=>showPhoto(photos[index])));
  }else if(state.pieceMasks[index]===15){
    content.append(button("拼这张照片",()=>assemblePuzzle(index)));
  }
}

function showPuzzleIndex(){
  const index=node("div",null,"puzzle-index");
  title.textContent="拼图册";
  for(const [i,photo] of photos.entries()){
    const entry=button("",()=>{
      if(state.solved[i]) showPhoto(photo);
      else if(state.pieceMasks[i]===15) assemblePuzzle(i);
      else showPuzzlePreview(i);
    });
    entry.className="puzzle-thumb";
    entry.setAttribute("aria-label","照片 "+photo.number+(state.solved[i]?"，已挂上树":"，查看拼图"));
    if(state.solved[i]) entry.dataset.solved="";
    const image=node("img");
    image.src=photo.thumbnail;
    image.alt="";
    entry.append(image);
    index.append(entry);
  }
  content.replaceChildren(index);
}

function assemblePuzzle(index){
  const photo=photos[index];
  title.textContent="拼好照片";
  const cue=node("p","先点一片，再点它对应的位置。","quiet");
  const grid=node("div",null,"puzzle-grid");
  const targets=node("div",null,"jigsaw-targets");
  const tray=node("div",null,"puzzle-tray");
  let selected, placed=0;
  grid.append(puzzlePicture(photo.thumbnail,placed),targets);
  for(const part of shuffled([0,1,2,3])){
    const tile=button("",()=>{
      selected={part,tile};
      for(const choice of tray.children) choice.setAttribute("aria-pressed",String(choice===tile));
      cue.textContent="现在点它对应的位置。";
    });
    tile.dataset.part=part;
    tile.setAttribute("aria-label","选取拼图碎片");
    tile.setAttribute("aria-pressed","false");
    tile.append(puzzlePicture(photo.thumbnail,1<<part,{tile:part}));
    tray.append(tile);
  }
  for(let part=0;part<4;part++){
    const slot=button("",()=>{
      if(!selected) return;
      if(selected.part!==part){
        cue.textContent="这片还没放对，再试试。";
        return;
      }
      placed|=1<<part;
      slot.disabled=true;
      selected.tile.remove();
      selected=undefined;
      grid.firstElementChild.replaceWith(puzzlePicture(photo.thumbnail,placed));
      if(placed!==15){
        cue.textContent="放对了，继续拼剩下的吧。";
        return;
      }
      if(state.solved[index]) return;
      state.solved[index]=true;
      const unlocked=grantPoints(50);
      stageScene.addItem(photo);
      showPhoto(photo);
      if(!prizeBonus.hidden) prizeBonus.dataset.earned="";
      feedback.textContent=["拼好了，照片已挂回树上 · +50 分",unlocked].filter(Boolean).join(" · ");
    });
    slot.setAttribute("aria-label",["左上","右上","左下","右下"][part]);
    targets.append(slot);
  }
  content.replaceChildren(cue,grid,tray);
}

function showSausage(active){
  const challenge=playSausageChallenge({content,signal:active.controller.signal,
    onStart:()=>resetButtonAim(active),
    settle:(points,message)=>award(active,points,message)});
  active.hand=data=>{
    if(challenge.startButton.hidden) challenge.hand(data);
    else aimAtButton(active,data,challenge.startButton,sausageStartHold);
  };
  active.onClose=challenge.close;
}

function showHearts(active){
  const number=Math.floor(Math.random()*6)+1;
  active.hand=playHeartChallenge({
    content,signal:active.controller.signal,photoUrl:"./heart-photo-"+number+".webp",
    settle:(points,message)=>award(active,points,message),
  });
}

function showCameraGame(active){
  const current=level();
  playCameraChallenge({
    content,signal:active.controller.signal,imageUrl:"./dog-"+current+".webp",
    sequence:shuffled([0,1,2,3,4,5,6,7]).slice(0,5),
    settle:(points,message)=>award(active,points,message),
  });
}

async function filmImage(text,number,currentLevel){
  const album=new Image();
  const dog=new Image();
  album.src="../assets/record/album.webp";
  dog.src="./dog-"+currentLevel+".webp";
  const font=document.fonts?.load('600 64px "Noto Serif SC Film"',
    "宁的圣诞树如果我拥有一座花园邀请你常来停歇唱片留影写给这一晚刘宇宁粉丝").catch(()=>{});
  const columns=["这是一棵的圣诞树由"+totals.wall+"条刘宇宁粉丝给他的留言",
    "和"+totals.song+"首刘宇宁粉丝给他唱的歌组成的圣诞树"].map(line=>line.match(/\d+|./gu));
  const columnFont='"Christmas Film Serif", "Songti SC", serif';
  const columnFace=document.fonts?.load(`600 32px ${columnFont}`,columns.flat().join("")).catch(()=>{});
  await Promise.all([album.decode(),dog.decode(),font,columnFace]);
  const canvas=createFilmCanvas();
  paintFilmPhoto(canvas,(ctx,x,y,width,height)=>{
    const ambient=ctx.createLinearGradient(x,y,x+width,y+height);
    ambient.addColorStop(0,"#39251a");
    ambient.addColorStop(.55,"#18120d");
    ambient.addColorStop(1,"#211817");
    ctx.fillStyle=ambient;
    ctx.fillRect(x,y,width,height);
    stageScene.paintFolded?.(ctx,x+width*.255,y,width*.49,height);
    const dogHeight=height*.62, dogWidth=dogHeight*dog.naturalWidth/dog.naturalHeight;
    const dogCenter=x+width*.172, ground=y+height*.9;
    ctx.save();
    ctx.fillStyle="#100907a6";
    ctx.beginPath();
    ctx.ellipse(dogCenter,ground,dogWidth*.44,height*.023,0,0,Math.PI*2);
    ctx.fill();
    ctx.drawImage(dog,dogCenter-dogWidth/2,ground-dogHeight,dogWidth,dogHeight);
    ctx.font='700 42px "Microsoft YaHei", sans-serif';
    ctx.fillStyle="#f8d898";
    ctx.textAlign="center";
    ctx.shadowColor="#100906";
    ctx.shadowBlur=6;
    ctx.fillText("Lv."+currentLevel,dogCenter,y+height*.19);
    ctx.textBaseline="top";
    const top=y+height*.074, span=height*.82;
    const size=Math.min(32,span*.87/(Math.max(...columns.map(units=>units.length))-1));
    ctx.font=`600 ${size}px ${columnFont}`;
    for(const [index,units] of columns.entries()){
      const columnX=x+width*(.935-index*.078);
      const step=span/(units.length-1);
      for(const [row,unit] of units.entries()){
        ctx.fillText(unit,columnX,top+row*step);
      }
    }
    ctx.restore();
  },{album,text,recordNumber:number,angle:0,filmTitle:"宁的圣诞树"});
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob ? resolve(blob) : reject(Error("未生成图片")),"image/jpeg",.90));
}

function showWrite(active){
  const form=node("form");
  const label=node("label","把你的祝福写给宁");
  const field=node("textarea");
  field.id="christmas-message";
  field.rows=4;
  field.maxLength=300;
  field.required=true;
  label.htmlFor=field.id;
  const submit=node("button","挂上留言并生成留影","submit");
  form.append(label,field,submit);
  content.replaceChildren(form);
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    const text=keepsakeText(field.value.trim()).trim();
    if(!text || active.busy || active.settled) return;
    const currentLevel=level();
    active.busy=true;
    submit.disabled=true;
    feedback.textContent="正在生成唱片留影…";
    try{
      claim.start();
      const receipt=await claim.get(undefined,active.controller.signal);
      const number=formatRecordNumber(receipt.number);
      const blob=await filmImage(text,number,currentLevel);
      const response=await fetch(wall,{
        method:"POST",headers:{"Content-Type":"application/json"},signal:active.controller.signal,
        body:JSON.stringify({requestId:receipt.requestId,text}),
      });
      if(!response.ok) throw Error("留言提交失败");
      claim.complete(receipt.requestId);
      const file=new File([blob],"宁的圣诞树-唱片留影-"+number+".jpg",{type:"image/jpeg"});
      active.imageUrl=URL.createObjectURL(file);
      const image=node("img",null,"record-card");
      image.src=active.imageUrl;
      image.alt="唱片留影 "+number;
      const actions=node("div",null,"record-actions");
      const download=node("a","下载原图","submit");
      download.href=active.imageUrl;
      download.download=file.name;
      const share=button("分享留影",async()=>{
        const result=await shareImage(file,"宁的圣诞树");
        if(result==="unavailable" && round===active && prize.open){
          download.click();
          feedback.textContent="已开始下载留影，保存后可以分享。";
        }
      });
      share.classList.add("submit");
      actions.append(node("strong",number),download,share);
      content.replaceChildren(image,actions);
      award(active,25,"留言已送出。");
      refreshTotals();
    }catch{
      feedback.textContent="留影暂时无法生成，请重试。";
      submit.disabled=false;
    }finally{
      active.busy=false;
    }
  });
}

const enterTree=$("#enter-tree");
const drawBoxButton=$("#draw-box");
const treeTitle=$(".intro h1");
if(stageHost){
  let corner, taps=0, lastTap=-Infinity;
  document.addEventListener("click",event=>{
    const side=welcome.hidden && !guide.open && !prize.open &&
      event.clientY<=32 && !event.target.closest("a,button")
      ? event.clientX<=36 ? "camera" : event.clientX>=innerWidth-36 ? "sausage" : null
      : null;
    const now=performance.now();
    taps=side && side===corner && now-lastTap<=850 ? taps+1 : Number(Boolean(side));
    corner=side;
    lastTap=now;
    if(taps===10){
      nextTestBox=boxes.find(box=>box.type===side);
      $("#status").textContent="下一个盲盒 · "+nextTestBox.title;
      taps=0;
    }
  });
}
function showGuide(){
  fistSince=undefined;
  guide.showModal();
  dockPreview();
}
function hasSeenGuide(){
  try{return localStorage.getItem(guideSeenKey)==="1";}catch{return false;}
}
guide.addEventListener("close",()=>{
  dockPreview();
  try{localStorage.setItem(guideSeenKey,"1");}catch{}
});
enterTree.onclick=()=>{
  primeAudio();
  welcome.hidden=true;
  cameraStartHint.hidden=false;
  stageScene.fold();
  treeTitle.focus({preventScroll:true});
  syncMusic();
  if(!hasSeenGuide()) showGuide();
  const warmUp=()=>prepareHandTracking().catch(()=>{});
  if(window.requestIdleCallback) window.requestIdleCallback(warmUp,{timeout:1500});
  else setTimeout(warmUp,250);
};
$("#show-gestures").onclick=showGuide;
$("#guide-draw").onclick=()=>{
  primeAudio();
  guide.close();
  stageScene.openAny();
};
$("#show-puzzles").onclick=()=>{
  if(openPrize({type:"album",title:"拼图册"})) showPuzzleIndex();
};
drawBoxButton.onclick=stageScene.openAny;
for(const drawButton of [drawBoxButton,$("#guide-draw")]){
  drawButton.addEventListener("keydown",event=>{
    if(event.repeat && event.key==="Enter") event.preventDefault();
  });
}
function closeDialog(dialog){
  if(dialog===prize && round?.busy) return false;
  dialog.close();
  return true;
}
for(const close of document.querySelectorAll("[data-close]")){
  close.onclick=()=>closeDialog(close.closest("dialog"));
}
prize.addEventListener("cancel",event=>{if(round?.busy)event.preventDefault();});
prize.addEventListener("close",()=>{
  dockPreview();
  if(prize.open || !round) return;
  round.onClose?.();
  if(round.rank){
    stageScene.fold();
    waitForPalmRelease=lastHandPose==="open";
  }
  release(round);
  animateUpgrade();
});
window.addEventListener("pageshow",event=>{
  if(!event.persisted || !welcome.hidden) return;
  nextTestBox=undefined;
  if(guide.open) guide.close();
  if(prize.open) closeDialog(prize);
  stageScene.fold();
  if(!prize.open) treeTitle.focus({preventScroll:true});
});

function handleHand(data){
  lastHandPose=data?.rawPose;
  if(lastHandPose!=="open") waitForPalmRelease=false;
  const isFist=lastHandPose==="fist";
  if(!isFist){
    fistSince=undefined;
    fistConsumed=false;
  }
  const dialog=prize.open ? prize : guide.open ? guide : null;
  if(!dialog){
    stageScene.hand(fistConsumed || waitForPalmRelease ? null : data);
    return;
  }
  stageScene.hand(null);
  if(isFist && dialog===prize && performance.now()<round.fistReadyAt) fistConsumed=true;
  if(isFist && !fistConsumed){
    const now=performance.now();
    fistSince??=now;
    if(data.stablePose==="fist" && now-fistSince>=fistHold && closeDialog(dialog)){
      fistConsumed=true;
      return;
    }
  }
  if(dialog===prize) round?.hand?.(data);
}

const cameraButton=$("#camera");
function primeAudio(){
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  if(AudioContextClass){
    try{
      soundContext??=new AudioContextClass();
      if(soundContext.state==="suspended") soundContext.resume().catch(()=>{});
      if(treeMusic.hasAttribute("src") && !musicGain && new URL(treeMusic.src).origin===location.origin){
        const gain=soundContext.createGain();
        gain.gain.value=0;
        soundContext.createMediaElementSource(treeMusic).connect(gain);
        gain.connect(soundContext.destination);
        musicGain=gain;
      }
      barkTask??=fetch(bark.src).then(response=>{
        if(!response.ok) throw Error("No bark sound");
        return response.arrayBuffer();
      }).then(data=>soundContext.decodeAudioData(data)).then(clip=>{barkClip=clip;}).catch(()=>{barkTask=undefined;});
    }catch{}
  }
  if(audioPrimed || round?.type==="song") return;
  // Prime this same player with a short silent clip during the trusted click.
  songAudio.src="data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==";
  songAudio.play().then(()=>{audioPrimed=true;},()=>{});
}
cameraButton.addEventListener("click",()=>{
  cameraStartHint.hidden=true;
  primeAudio();
});
drawBoxButton.addEventListener("click",primeAudio);
const lightTip=$("#light-tip");
function showLightTip(){
  clearTimeout(lightTipTimeout);
  if(lightTip.showPopover) lightTip.showPopover();
  else lightTip.setAttribute("data-visible","");
  lightTipTimeout=setTimeout(()=>{
    lightTip.hidePopover?.();
    lightTip.removeAttribute("data-visible");
  },3000);
}
connectHand(cameraButton,preview,$("#status"),handleHand,showLightTip);

syncScore();
displayTotals();
refreshTotals();
document.addEventListener("visibilitychange",refreshTotals);
setInterval(refreshTotals,120000);
for(const photo of photos){
  const warm=new Image();
  warm.fetchPriority="low";
  warm.src=photo.thumbnail;
}
enterTree.textContent="打开圣诞树";
enterTree.disabled=false;
