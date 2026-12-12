/* Two-point linear timebase calibration. Never rewrites original contact timestamps. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ScoutVideoAlignment=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const valid=m=>!!m&&Number.isFinite(m.offset)&&Math.abs(m.offset)<=86400&&Number.isFinite(m.scale)&&m.scale>=0.9&&m.scale<=1.1;
function model(offset=0,scale=1){const m={offset,scale};if(!valid(m))throw Error('Недопустимая поправка или скорость (90–110%).');return m}
function calibrate(first,second){
 if(![first,second].every(p=>p&&Number.isFinite(p.mark)&&p.mark>=0&&Number.isFinite(p.video)&&p.video>=0)||second.mark-first.mark<1||second.video<=first.video)throw Error('Нужны две последовательные контрольные точки с разницей не менее 1 с.');
 const scale=(second.video-first.video)/(second.mark-first.mark),offset=first.video-first.mark*scale;
 return model(offset,scale);
}
const at=(m,mark)=>mark*m.scale+m.offset;
const inverse=(m,video)=>(video-m.offset)/m.scale;
function fromRecord(row){
 if(!row||typeof row!=='object')throw Error('Повреждена поправка.');
 if(Object.hasOwn(row,'model')&&Object.hasOwn(row,'offset'))throw Error('Две версии одной поправки.');
 return Object.hasOwn(row,'model')?model(row.model?.offset??NaN,row.model?.scale??NaN):model(row.offset??NaN,1);
}
function record(scope,media,m){
 if(!valid(m))throw Error('Недопустимая поправка.');
 return m.scale===1?{scope,media,offset:m.offset}:{scope,media,model:{offset:m.offset,scale:m.scale}};
}
function validRecord(row){try{return typeof row.scope==='string'&&/^[0-9a-f]{64}$/.test(row.scope)&&typeof row.media==='string'&&/^[0-9a-f]{64}$/.test(row.media)&&valid(fromRecord(row))}catch{return false}}
return {model,calibrate,at,inverse,fromRecord,record,validRecord};
});
