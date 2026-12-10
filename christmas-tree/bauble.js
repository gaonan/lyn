import * as THREE from "../vendor/three.module.min.js";

const ball=new THREE.SphereGeometry(.178,28,20);
const cap=new THREE.CylinderGeometry(.044,.05,.044,10);
const loop=new THREE.TorusGeometry(.019,.005,6,14);
const brass=new THREE.MeshStandardMaterial({color:0xe6b75c,metalness:.55,roughness:.25});
const palettes=[
  ["#7c0b22","#e4c16a","snow",.57],["#07523d","#e2b952","stripe",.57],
  ["#bc842e","#ffe0a1","dust",.31],["#a81c34","#f1cc83","stripe",.32],
  ["#063e31","#98a57b","plain",.84],["#bb7b32","#fff0b9","snow",.39],
];

function material([base,accent,pattern,roughness]) {
  const canvas=document.createElement("canvas");
  canvas.width=512;
  canvas.height=256;
  const ink=canvas.getContext("2d");
  ink.fillStyle=base;
  ink.fillRect(0,0,512,256);
  ink.strokeStyle=accent;
  ink.fillStyle=accent;
  if (pattern==="stripe") {
    ink.lineWidth=2.1;
    for(let x=-32;x<560;x+=51) {
      ink.beginPath();
      ink.moveTo(x,0);
      ink.bezierCurveTo(x+30,72,x+32,177,x,256);
      ink.moveTo(x+7,0);
      ink.bezierCurveTo(x-9,74,x-9,178,x+7,256);
      ink.stroke();
    }
  }
  if (pattern==="snow") {
    ink.lineWidth=2;
    for(let row=0;row<3;row++) for(let i=-1;i<7;i++){
      ink.save();
      ink.translate(i*85+(row%2)*42+18,47+row*77);
      for(let arm=0;arm<6;arm++){
        ink.rotate(Math.PI/3);
        ink.beginPath();
        ink.moveTo(0,0);
        ink.lineTo(0,20);
        ink.moveTo(-5,12);
        ink.lineTo(0,16);
        ink.lineTo(5,12);
        ink.stroke();
      }
      ink.restore();
    }
  }
  for(let i=0;i<4600;i++){
    ink.globalAlpha=pattern==="dust" ? .17+Math.random()*.65 : .02+Math.random()*.13;
    const size=pattern==="dust" ? .8+Math.random()*1.7 : .4+Math.random()*.7;
    ink.fillRect(Math.random()*512,Math.random()*256,size,size);
  }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({map,metalness:roughness<.5?.55:.24,roughness,
    emissive:0xb96526,emissiveIntensity:.10});
}

const surfaces=palettes.map(material);

export function makeBauble(index){
  const group=new THREE.Group();
  const ornament=new THREE.Mesh(ball,surfaces[index%surfaces.length]);
  const crown=new THREE.Mesh(cap,brass);
  const ring=new THREE.Mesh(loop,brass);
  crown.position.y=.184;
  ring.position.y=.222;
  group.add(ornament,crown,ring);
  return group;
}
