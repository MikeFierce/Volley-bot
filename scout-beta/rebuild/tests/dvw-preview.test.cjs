'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {preview,LIMITS}=require('../dvw-preview.js');
const bom=Buffer.from([0xef,0xbb,0xbf]);
const baseline=['[3DATAVOLLEYSCOUT]','SYNTHETIC;PREVIEW','[3MATCH]','2026-01-02;Synthetic hall','[3TEAMS]','a;Team A','b;Team B','[3SCOUT]','*01S+;;;;','opaque-code;;;;'];
const bytes=(rows=baseline,bomBytes=Buffer.alloc(0))=>Buffer.concat([bomBytes,Buffer.from(rows.join('\r\n')+'\r\n')]);
const invalid=(buf,code,options)=>assert.throws(()=>preview(buf,options),err=>err.code===code&&Object.hasOwn(err,'line'));
test('original synthetic rows stay opaque and include physical line numbers',()=>{
 const source=bytes(baseline,bom), copy=Buffer.from(source);
 const out=preview(source);
 assert.equal(out.format,'dvw-preview-v1');
 assert.equal(out.encoding,'utf-8');assert.equal(out.hasUtf8Bom,true);
 assert.deepEqual(out.sections.map(s=>[s.name,s.line,s.rowCount]),[['3DATAVOLLEYSCOUT',1,1],['3MATCH',3,1],['3TEAMS',5,2],['3SCOUT',8,2]]);
 assert.deepEqual(out.metadata.match,[{line:4,text:'2026-01-02;Synthetic hall'}]);
 assert.deepEqual(out.events,[{line:9,text:'*01S+;;;;'},{line:10,text:'opaque-code;;;;'}]);
 assert.equal(out.eventCount,2);assert.deepEqual(source,copy);
 assert.ok(!Object.hasOwn(out,'winner'));assert.ok(!Object.hasOwn(out,'match'));
});
test('decoding is strict and legacy encodings require explicit selection',()=>{
 const russian=Buffer.from([0xd1,0xea,0xe0,0xf3,0xf2]); // Windows-1251: synthetic team label
 const fixture=data=>Buffer.concat([Buffer.from(baseline.slice(0,5).join('\n')+'\na;'),data,Buffer.from('\nb;B\n[3SCOUT]\n')]);
 const encoded=fixture(russian);
 invalid(encoded,'INVALID_ENCODING');
 assert.equal(preview(encoded,{encoding:'windows-1251'}).metadata.teams[0].text,'a;\u0421\u043a\u0430\u0443\u0442');
 assert.equal(preview(fixture(Buffer.from([0x4d,0xfc,0x6c,0x6c,0x65,0x72])),{encoding:'windows-1252'}).metadata.teams[0].text,'a;M\u00fcller');
 invalid(bytes(baseline,bom),'ENCODING_CONFLICT',{encoding:'windows-1252'});
 invalid(Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from('[3DATAVOLLEYSCOUT]','utf16le')]),'UNSUPPORTED_BOM');
 invalid(bytes(),'UNSUPPORTED_ENCODING',{encoding:'latin1'});
});
test('rejects misleading headers, malformed separators and binary data',()=>{
 invalid(bytes(['[3MATCH]',...baseline.slice(1)]),'INVALID_HEADER');
 invalid(bytes(['',...baseline]),'INVALID_HEADER');
 invalid(bytes([...baseline,'[3SCOUT]']),'DUPLICATE_SECTION');
 invalid(bytes([...baseline,'[3BROKEN']),'INVALID_SECTION');
 invalid(bytes([...baseline,'embedded\u0000null']),'INVALID_CONTROL');
 invalid(bytes([...baseline,'embedded\uFEFFbom']),'INVALID_CONTROL');
 invalid(bytes(baseline.filter((_,i)=>![4,5,6].includes(i))),'MISSING_SECTION');
});
test('unsupported sections are counted, but not exposed as trusted metadata or events',()=>{
 const out=preview(bytes([...baseline.slice(0,7),'[3UNSUPPORTED]','<not-html/>','[3SCOUT]','mystery;event']));
 assert.equal(out.eventCount,1);
 assert.deepEqual(out.diagnostics,[{code:'UNSUPPORTED_SECTION',line:8,section:'3UNSUPPORTED'}]);
 assert.equal(out.metadata.teams.length,2);
 assert.equal(preview(bytes(baseline.slice(0,7))).diagnostics.at(-1).code,'NO_SCOUT_SECTION');
});
test('preview limits output and rejects oversized input rather than silently accepting it',()=>{
 invalid(Buffer.alloc(LIMITS.maxBytes+1),'FILE_TOO_LARGE');
 invalid(bytes([...baseline,'x'.repeat(LIMITS.maxLineChars+1)]),'LINE_TOO_LONG');
 const out=preview(bytes([...baseline,...Array(LIMITS.previewRows).fill('opaque')]));
 assert.equal(out.events.length,LIMITS.previewRows);
 assert.equal(out.eventCount,LIMITS.previewRows+2);
 assert.deepEqual(out.diagnostics.at(-1),{code:'PREVIEW_TRUNCATED',line:8,section:'3SCOUT'});
 invalid(bytes([...baseline,...Array(LIMITS.maxRows).fill('x')]),'TOO_MANY_LINES');
});
test('browser global has the same parser and accepts ArrayBuffer without app state',()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const sandbox={TextDecoder,Uint8Array,ArrayBuffer};
 vm.runInNewContext(fs.readFileSync(require.resolve('../dvw-preview.js'),'utf8'),sandbox);
 const source=bytes();
 const payload=source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength);
 assert.equal(JSON.stringify(sandbox.ScoutDvwPreview.preview(payload)),JSON.stringify(preview(source)));
 assert.equal(sandbox.ScoutDvwPreview.preview(bytes([...baseline.slice(0,-2),'<img src=untrusted>;;;;'])).events[0].text,'<img src=untrusted>;;;;');
});
