const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const root=__dirname+'/../',base='https://moeisins.moe.gov.my/SJN/penilaian-kendiri/pengurusan-kami/standard4/',counts={'4.1.1':3,'4.2.1':3,'4.2.2':4,'4.3.1':5,'4.4.1':7,'4.4.2':4,'4.5.1':5,'4.6.1':7};
const anchor=(text,url)=>({textContent:text,getAttribute:()=>url});
function score(code,teacher,noName=false){const rows=Object.entries({'NAMA GURU':teacher,'MATA PELAJARAN':'MATEMATIK','KELAS':'UJIAN','SESI PENGISIAN':'KENDIRI'}).map(([k,v])=>({cells:[{textContent:k},{textContent:v}]}));if(noName)rows.shift();const radios=Array.from({length:counts[code]},(_,i)=>[4,3,2,1,0].map(n=>({name:'skor'+(i+1),value:String(n),checked:i!==1&&n===0}))).flat();const codes=code.startsWith('4.2.')?['4.2.1','4.2.2']:code.startsWith('4.4.')?['4.4.1','4.4.2']:[code];const nav=Object.keys(counts).map(c=>anchor(c,base+'pengisianskor?id_individu='+teacher+'&id_serahan_item_individu='+teacher+'&code='+c));return {querySelector:s=>s==='form#myForm'?{getAttribute:()=>base+'saveskor',querySelectorAll:()=>radios}:null,querySelectorAll:s=>s==='tr'?rows:s==='a'?codes.map(c=>anchor(c,'#')):s==='a[href]'?nav:[]};}
function list(page){const teacher=page===1?'GURU_A':'GURU_B',a=anchor('Skor',base+'pengisianskor?id_individu='+teacher+'&id_serahan_item_individu='+teacher+'&code=4.1.1');const rows=[{cells:[{}, {textContent:teacher}],querySelectorAll:()=>[a]}];return {querySelector:s=>s==='#tablepengisian'?{querySelectorAll:()=>rows}:null,querySelectorAll:s=>s==='a.page-link[href]'?[anchor(String(page===1?2:1),(base+'senaraiguru?id_sesi=1&sesi=KENDIRI&tahun=2026&page='+(page===1?2:1)).replace('https:','http:'))]:[]};}
function setup(fail=false,noName=false){let state={},gets=[];const ctx=vm.createContext({URL,AbortSignal,AbortController,clearTimeout,location:{origin:'https://moeisins.moe.gov.my',href:base+'senaraiguru?id_sesi=1&sesi=KENDIRI&tahun=2026&page=1'},setTimeout:r=>setTimeout(r,0),chrome:{runtime:{async sendMessage(message){state=structuredClone({...state,...message.value});return {ok:true};}},storage:{session:{async set(o){state=structuredClone({...state,...o});}}}},fetch:async url=>{gets.push(url);const u=new URL(url);return {ok:true,text:async()=>url};},DOMParser:class{parseFromString(url){const u=new URL(url);return u.pathname.endsWith('senaraiguru')?list(Number(u.searchParams.get('page'))):fail?{querySelector:()=>null}:score(u.searchParams.get('code'),u.searchParams.get('id_individu'),noName);}}});vm.runInContext(fs.readFileSync(root+'core.js','utf8'),ctx);vm.runInContext(fs.readFileSync(root+'auto.js','utf8'),ctx);return {A:ctx.SKASAuto,state:()=>state,gets,ctx};}
async function wait(f){for(let i=0;i<500;i++){if(f.state().auto?.running===false)return f.state().auto;await new Promise(r=>setTimeout(r,5));}throw Error('Timed out');}
test('automatic pagination and 8 subaspects for all teachers, no POST, zero/null preserved',async()=>{const f=setup();f.A.start({school:'TRY001',year:'2026',scope:'all',category:'all'});const s=await wait(f);assert.equal(s.failed,undefined);assert.equal(s.records.length,2);assert.equal(Object.keys(s.records[0].scores).length,38);assert.equal(s.records[0].scores['4.1.1:a'],0);assert.equal(s.records[0].scores['4.1.1:b'],null);assert.ok(f.gets.every(u=>u.startsWith('https://moeisins.moe.gov.my/')));assert.ok(f.gets.length<=20);});
test('unsafe links and login / changed form halt safely',async()=>{const f=setup(true);assert.throws(()=>f.A.safe('https://evil.test/',base));assert.throws(()=>f.A.safe(base+'saveskor',base));f.A.start({school:'TRY001',year:'2026',scope:'all',category:'all'});const s=await wait(f);assert.equal(s.failed,true);assert.equal(s.records.length,0);});

test('real diagnostic layout: no NAMA GURU row; preserve linked roster identity across all eight subaspects',async()=>{const f=setup(false,true);f.A.start({school:'TRY001',year:'2026',scope:'all',category:'all'});const s=await wait(f);assert.equal(s.failed,undefined);assert.equal(s.records.length,2);assert.equal(s.records[0].meta.nama_guru,'GURU_A');assert.equal(Object.keys(s.records[0].scores).length,38);});
test('roster name fallback never overrides a conflicting form name',()=>{const f=setup();assert.throws(()=>f.A.parse(score('4.1.1','GURU_LAIN'),base+'pengisianskor','GURU_A'),/tidak sepadan/);assert.throws(()=>f.A.parse(score('4.1.1','GURU_A',true),base+'pengisianskor'),/NAMA GURU/);});

test('literal onclick/data navigation is read without executing JavaScript or leaving allowed pages',()=>{
 const f=setup(),node=(attrs,label='')=>({textContent:label,getAttribute:k=>attrs[k]||null});let executed=false;
 const nodes=[node({onclick:`window.location.href='${base}pengisianskor?id_individu=A&id_serahan_item_individu=A&id_aspek=2'`},'Aspek 4.2'),node({'data-url':base+'pengisianskor?id_individu=A&id_serahan_item_individu=A&id_aspek=3'}),node({onclick:"evil('https://external.test/steal')"}),node({href:'javascript:alert(1)'}),node({href:base+'saveskor'})];
 const doc={querySelectorAll:s=>s==='[data-href],[data-url],[onclick]'?nodes:[]};const found=f.A.navigation(doc,base+'pengisianskor');assert.equal(found.length,2);assert.ok(found.every(n=>n.href.includes('/pengisianskor?')));assert.equal(executed,false);
});
test('active item URL disambiguates equal-length subaspects in a full eight-link menu',()=>{
 const f=setup(),doc=score('4.2.1','GURU_A'),original=doc.querySelectorAll;
 doc.querySelectorAll=s=>s==='a'?Object.keys(counts).map(c=>anchor(c,base+'pengisianskor?id_item_aspek='+c)):original(s);
 assert.equal(f.A.parse(doc,base+'pengisianskor?id_item_aspek=4.2.1','GURU_A').code,'4.2.1');
 assert.throws(()=>f.A.parse(doc,base+'pengisianskor','GURU_A'),/Subaspek/);
});
test('roster rows retain separate names and non-default MOEIS ports are rejected',()=>{
 const f=setup(),a=anchor('Skor',base+'pengisianskor?id_individu=A'),rows=['GURU A','GURU B'].map(name=>({cells:[{}, {textContent:name}],querySelectorAll:()=>[a]}));
 const doc={querySelector:s=>s==='#tablepengisian'?{querySelectorAll:s=>s==='thead th'?[]:rows}:null};
 assert.deepEqual(Array.from(f.A.listRows(doc,base+'senaraiguru'),r=>r.name),['GURU A','GURU B']);
 assert.throws(()=>f.A.safe('https://moeisins.moe.gov.my:8443'+new URL(base).pathname+'pengisianskor',base));
});
test('an incomplete teacher is reported without blocking the next complete teacher',async()=>{
 const f=setup(false,true);f.ctx.DOMParser=class{parseFromString(url){const u=new URL(url);if(u.pathname.endsWith('senaraiguru'))return list(Number(u.searchParams.get('page')));const doc=score(u.searchParams.get('code'),u.searchParams.get('id_individu'),true);if(u.searchParams.get('id_individu')==='GURU_A'){const original=doc.querySelectorAll;doc.querySelectorAll=s=>s==='a[href]'?[]:original(s);}return doc;}};
 f.A.start({school:'TRY001',year:'2026',scope:'all',category:'all'});const s=await wait(f);assert.equal(s.failed,undefined);assert.equal(s.records.length,1);assert.equal(s.records[0].meta.nama_guru,'GURU_B');assert.match(s.errors.join('\n'),/GURU_A.*1\/8/);assert.equal(s.processed,2);
});
test('fully blank forms are skipped, while genuine zero scores remain records',async()=>{
 const f=setup(false,true);f.ctx.DOMParser=class{parseFromString(url){const u=new URL(url);if(u.pathname.endsWith('senaraiguru'))return list(Number(u.searchParams.get('page')));const doc=score(u.searchParams.get('code'),u.searchParams.get('id_individu'),true);if(u.searchParams.get('id_individu')==='GURU_A')for(const r of doc.querySelector('form#myForm').querySelectorAll())r.checked=false;return doc;}};
 f.A.start({school:'TRY001',year:'2026',scope:'all',category:'all'});const s=await wait(f);assert.equal(s.records.length,1);assert.equal(s.records[0].scores['4.1.1:a'],0);assert.match(s.errors.join('\n'),/Semua skor kosong/);
});

async function until(f,predicate){for(let i=0;i<500;i++){if(predicate(f.state().auto))return f.state().auto;await new Promise(r=>setTimeout(r,5));}throw Error('Expected collector state did not arrive');}
function manyTeachers(f,count){
 f.ctx.DOMParser=class{parseFromString(url){const u=new URL(url);if(!u.pathname.endsWith('senaraiguru'))return score(u.searchParams.get('code'),u.searchParams.get('id_individu'),true);
 const rows=Array.from({length:count},(_,i)=>{const name='GURU_'+String(i).padStart(3,'0'),a=anchor('Skor',base+'pengisianskor?id_individu='+name+'&id_serahan_item_individu='+name+'&code=4.1.1');return {cells:[{}, {textContent:name}],querySelectorAll:()=>[a]};});
 return {querySelector:s=>s==='#tablepengisian'?{querySelectorAll:s=>s==='thead th'?[]:rows}:null,querySelectorAll:()=>[]};
 }};
}
const options={school:'TRY001',year:'2026',scope:'all',category:'all'};
test('two GETs at most, exactly eight score pages per teacher, no redundant known subaspects',async()=>{
 const f=setup(false,true);let active=0,max=0;f.ctx.fetch=async(url,init)=>{f.gets.push(url);assert.equal(init.method,'GET');active++;max=Math.max(max,active);await new Promise(r=>setTimeout(r,2));active--;return {ok:true,text:async()=>url};};f.ctx.setTimeout=setTimeout;
 f.A.start(options);const s=await wait(f);assert.equal(s.records.length,2);assert.equal(max,2);assert.equal(f.gets.filter(u=>u.includes('/pengisianskor?')).length,16);
});
for(const stallAt of ['headers','body'])test('timeout releases hung '+stallAt+' even when fetch ignores abort; next teacher still completes',async()=>{
 const f=setup(false,true);let signal;
 f.ctx.setTimeout=(fn,ms)=>setTimeout(fn,ms===20000?15:ms);
 f.ctx.fetch=async(url,init)=>{f.gets.push(url);if(new URL(url).searchParams.get('id_individu')==='GURU_A'){signal=init.signal;if(stallAt==='headers')return new Promise(()=>{});return {ok:true,text:()=>new Promise(()=>{})};}return {ok:true,text:async()=>url};};
 f.A.start(options);const s=await wait(f);assert.equal(s.records.length,1);assert.equal(s.records[0].meta.nama_guru,'GURU_B');assert.equal(s.processed,2);assert.equal(signal.aborted,true);assert.match(s.errors.join('\n'),/GURU_A.*Had masa 20 saat/);
});
test('stop aborts in-flight work immediately and resume retains complete records without re-reading them',async()=>{
 const f=setup(false,true);let stalledSignal;
 f.ctx.setTimeout=setTimeout;
 f.ctx.fetch=async(url,init)=>{f.gets.push(url);if(new URL(url).searchParams.get('id_individu')==='GURU_B'){stalledSignal=init.signal;return new Promise(()=>{});}return {ok:true,text:async()=>url};};
 f.A.start(options);await until(f,s=>s?.records.length===1&&stalledSignal);f.A.stop();const paused=await wait(f);assert.equal(paused.phase,'stopped');assert.equal(paused.nextIndex,1);assert.equal(paused.records.length,1);assert.equal(stalledSignal.aborted,true);const aCount=f.gets.filter(u=>u.includes('GURU_A')).length;
 f.ctx.fetch=async url=>{f.gets.push(url);return {ok:true,text:async()=>url};};
 f.A.start({...options,resumeState:paused});await new Promise(r=>setImmediate(r));const complete=await wait(f);assert.equal(complete.records.length,2);assert.equal(complete.phase,'done');assert.equal(complete.nextIndex,2);assert.equal(f.gets.filter(u=>u.includes('GURU_A')).length,aCount);
});
test('default 20-teacher checkpoint resumes the remaining teachers and keeps preview-send offsets',async()=>{
 const f=setup(false,true);manyTeachers(f,25);f.A.start(options);const first=await wait(f);assert.equal(first.phase,'paused');assert.equal(first.csvBatchSize,20);assert.equal(first.records.length,20);assert.equal(first.nextIndex,20);assert.equal(first.total,25);first.sent=20;
 f.A.start({...options,resumeState:first});await new Promise(r=>setImmediate(r));const last=await wait(f);assert.equal(last.records.length,25);assert.equal(last.processed,25);assert.equal(last.phase,'done');assert.equal(last.sent,20);assert.equal(f.gets.filter(u=>u.includes('/pengisianskor?')).length,200);
 assert.throws(()=>f.A.start({...options,school:'TRY002',resumeState:first}),/tidak sepadan/);assert.equal(f.state().auto.records.length,25);
});
test('three consecutive slow teachers pause the queue and report all timed-out names',async()=>{
 const f=setup(false,true);manyTeachers(f,5);f.ctx.setTimeout=(fn,ms)=>setTimeout(fn,ms===20000?10:ms);
 f.ctx.fetch=async url=>{if(url.includes('pengisianskor'))return new Promise(()=>{});return {ok:true,text:async()=>url};};f.A.start(options);const s=await wait(f);assert.equal(s.phase,'paused');assert.equal(s.nextIndex,3);assert.equal(s.records.length,0);assert.equal(s.errors.length,3);assert.match(s.message,/3 guru.*had masa/);assert.match(s.errors[2],/GURU_002/);
});
test('an unresponsive progress store is bounded instead of leaving the collector running forever',async()=>{
 const f=setup();let calls=0;const send=f.ctx.chrome.runtime.sendMessage;f.ctx.chrome.runtime.sendMessage=message=>++calls===1?new Promise(()=>{}):send(message);f.ctx.setTimeout=(fn,ms)=>setTimeout(fn,ms===8000?10:ms);
 f.A.start(options);const s=await wait(f);assert.equal(s.running,false);assert.equal(s.phase,'error');assert.match(s.message,/Penyimpanan status mengambil terlalu lama/);
});
test('query ordering and URL fragments cannot create duplicate score requests',()=>{
 const f=setup();assert.equal(f.A.safe(base+'pengisianskor?b=2&a=1#old',base),f.A.safe(base+'pengisianskor?a=1&b=2',base));
});
