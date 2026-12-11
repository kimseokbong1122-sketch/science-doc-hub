const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1360,height:900}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+require('path').resolve(__dirname,'..','index.html')+'');await p.waitForTimeout(600);
console.log(await p.evaluate(()=>({rev:SKILLS.revision.length,rvw:SKILLS.review.length,sec12:SEC12().slice(0,40),plyr:PLAYER_TEMPLATE.length})));
for(const g of ['settings','s1','s2','s3','s4','proj']){await p.click(`#nav [data-go="${g}"]`);await p.waitForTimeout(150);await p.screenshot({path:`'+__dirname+'/out/ui_${g}.png`});}
console.log('errs',errs);await b.close();})();
