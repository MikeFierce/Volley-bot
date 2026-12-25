'use strict';
// Original, silent calibration fixture. Dev dependencies: @napi-rs/canvas and ffmpeg.
// node tools/make-review-demo.cjs (not required to build or run Scout)
const {createCanvas}=require('@napi-rs/canvas'),{spawnSync}=require('node:child_process'),path=require('node:path');
const W=768,H=432,fps=20,canvas=createCanvas(W,H),g=canvas.getContext('2d');
const pathSteps=[[0,102,307],[1,102,307],[3.6,585,127],[5.3,445,194],[7.5,422,310],[9.2,189,147],[10,167,155]];
const players=[[102,307],[310,308],[323,139],[198,159],[210,257],[325,215],[585,127],[445,194],[422,310],[573,269],[635,210],[472,114]];
const labels=['Подготовка','Подача','Приём','Передача','Атака','Очко'];
const ink='#0e2137',yellow='#ffda47',white='#ffffff';
function circle(x,y,r,c){g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()}
function text(s,x,y,size,c=white,align='left'){g.fillStyle=c;g.textAlign=align;g.font='bold '+size+'px "DejaVu Sans"';g.fillText(s,x,y)}
const frames=[];
for(let i=0;i<fps*10;i++){
 const t=i/fps;let k=0;while(k<pathSteps.length-2&&pathSteps[k+1][0]<=t)k++;
 const [t0,x,y]=pathSteps[k],[t1,xt,yt]=pathSteps[k+1],f=(t-t0)/(t1-t0);
 g.fillStyle=ink;g.fillRect(0,0,W,H);text('ПИТЕРСКИЙ СКАУТ',31,37,18,yellow);text('Учебный розыгрыш',737,37,17,white,'right');
 g.fillStyle='#146066';g.fillRect(0,56,W,316);g.fillStyle='#db7846';g.fillRect(119,82,530,265);
 g.lineWidth=2;g.strokeStyle=white;g.strokeRect(119,82,530,265);for(const xx of [296,384,472]){g.beginPath();g.moveTo(xx,82);g.lineTo(xx,347);g.stroke()}
 g.fillStyle=ink;g.fillRect(380,68,8,296);g.fillStyle=white;g.fillRect(383,69,2,293);circle(384,69,5,'#fff');circle(384,362,5,'#fff');
 players.forEach(([px,py],n)=>{circle(px,py+2,16,'#10243b77');circle(px,py,15,n<6?white:'#1b407a');text(String(n%6+1),px,py+5,14,n<6?ink:white,'center')});
 const bx=x+f*(xt-x),by=y+(yt-y)*f,arc=k>0&&k<5?Math.sin(f*Math.PI):0;
 circle(bx,by+10,6,'#08142277');circle(bx,by-17*arc,9+4*arc,ink);circle(bx,by-17*arc,7+4*arc,yellow);
 text(labels[k],30,409,21);text('00:'+Math.floor(t).toString().padStart(2,'0')+'.'+String(i%fps*5).padStart(2,'0'),738,409,19,yellow,'right');
 frames.push(canvas.toBuffer('image/png'));
}
for(const [ext,codec] of [['mp4',['-c:v','libx264','-profile:v','baseline','-crf','25','-movflags','+faststart']],['webm',['-c:v','libvpx-vp9','-crf','32','-b:v','0','-deadline','good','-cpu-used','4']]]){
 const r=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-i','pipe:0','-an','-pix_fmt','yuv420p','-g',String(fps*2),...codec,path.resolve(__dirname,'..','review-demo.'+ext)],{input:Buffer.concat(frames)});if(r.status!==0)throw Error(String(r.stderr))
}
