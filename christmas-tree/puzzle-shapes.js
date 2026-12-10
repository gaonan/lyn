const svgNS="http://www.w3.org/2000/svg";
const top=[
  [50,0], [48,10,45,22,51,22], [57,22,63,16,63,26],
  [63,37,55,29,51,31], [46,33,48,43,50,50],
];
const left=[
  [0,50], [10,54,22,57,20,49], [18,42,15,41,22,37],
  [30,33,33,38,30,44], [25,54,34,56,50,50],
];
const right=[
  [50,50], [61,46,70,43,69,49], [68,56,63,59,68,62],
  [74,66,82,64,80,57], [77,43,90,47,100,50],
];
const bottom=[
  [50,50], [51,58,55,70,49,69], [42,67,40,65,38,72],
  [36,81,40,82,47,80], [56,76,55,90,50,100],
];

function curve(seam,reverse=false){
  const segments=seam.slice(1);
  if(!reverse) return segments.map(segment=>"C"+segment.join(" ")).join(" ");
  return segments.map(([x1,y1,x2,y2],i)=>"C"+[x2,y2,x1,y1,...seam[i].slice(-2)].join(" ")).reverse().join(" ");
}

const pieces=[
  "M0 0 L50 0 "+curve(top)+" "+curve(left,true)+" Z",
  "M50 0 L100 0 L100 50 "+curve(right,true)+" "+curve(top,true)+" Z",
  "M0 50 "+curve(left)+" "+curve(bottom)+" L0 100 Z",
  "M50 50 "+curve(right)+" L100 100 L50 100 "+curve(bottom,true)+" Z",
];
const tileBounds=["-2 -2 68 62","44 -2 58 70","-2 34 59 68","34 40 68 62"];
let nextClip=0;

function svgElement(tag,properties){
  const element=document.createElementNS(svgNS,tag);
  for(const [key,value] of Object.entries(properties)) element.setAttribute(key,value);
  return element;
}

export function puzzlePicture(url,mask,{featured=-1,tile=-1}={}){
  const svg=svgElement("svg",{viewBox:tile<0?"0 0 100 100":tileBounds[tile],
    preserveAspectRatio:tile<0?"none":"xMidYMid meet",class:"jigsaw-picture","aria-hidden":"true"});
  for(const [index,d] of pieces.entries()){
    if(tile>=0 && index!==tile) continue;
    const acquired=Boolean(mask & (1<<index));
    if(acquired){
      const id="puzzle-clip-"+(++nextClip);
      const clip=svgElement("clipPath",{id});
      clip.append(svgElement("path",{d}));
      svg.append(clip,svgElement("image",{width:100,height:100,href:url,
        preserveAspectRatio:"none","clip-path":"url(#"+id+")"}));
    }
    svg.append(svgElement("path",{d,fill:acquired?"none":"#241b12",
      class:"jigsaw-outline","vector-effect":"non-scaling-stroke"}));
  }
  if(featured>=0 && (mask & (1<<featured))){
    svg.setAttribute("overflow","visible");
    svg.append(svgElement("path",{d:pieces[featured],fill:"none",class:"jigsaw-featured",
      "vector-effect":"non-scaling-stroke"}));
  }
  return svg;
}

