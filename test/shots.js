const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1400,height:900}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+__dirname+'/out/player.html');await p.waitForTimeout(700);
await p.evaluate(async()=>{const mk=async(type,n,color)=>{const c=document.createElement('canvas');c.width=1280;c.height=720;const x=c.getContext('2d');
 if(type==='collage'){x.fillStyle=color;x.beginPath();x.ellipse(640,360,300,200,0,0,7);x.fill();x.fillStyle='#fff';x.fillRect(560,300,60,60);}
 else{const g=x.createLinearGradient(0,0,1280,720);g.addColorStop(0,color);g.addColorStop(1,'#223');x.fillStyle=g;x.fillRect(0,0,1280,720);x.fillStyle='#fff';x.font='90px sans-serif';x.fillText(type+n,80,200);}
 const bl=await new Promise(r=>c.toBlob(r,'image/png'));return window.__player.attach(type,n,new File([bl],type+n+'.png',{type:'image/png'}));};
 await mk('image',1,'#2a6f8f');await mk('image',2,'#777');await mk('collage',1,'#e8d8c0');});
const n=await p.evaluate(()=>window.__player.scenes.length);
for(let i=0;i<n;i++){const t=await p.evaluate(i=>{const s=window.__player.scenes[i];const a=s.a0+(s.a1-s.a0)*0.92;return window.__player.a2m(a);},i);
 await p.evaluate(t=>window.__player.seekM(t),t);await p.waitForTimeout(500);await p.locator('#cv').screenshot({path:`'+__dirname+'/out/sc_${i}.png`});}
console.log('scenes',n,'errs',errs);await b.close();})();
