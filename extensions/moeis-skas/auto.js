(()=>{
if(globalThis.SKASAuto)return;
const C=globalThis.SKASCore,origin='https://moeisins.moe.gov.my',base='/SJN/penilaian-kendiri/pengurusan-kami/standard4/';
let running=false,stopped=false;
const activeRequests=new Set(),requestTimeout=20000,teacherTimeout=90000;
async function bounded(work,ms,message,onTimeout=()=>{}){
 let timer;try{return await Promise.race([Promise.resolve().then(work),new Promise((_,reject)=>{timer=setTimeout(()=>{onTimeout();reject(Error(message));},ms);})]);}finally{clearTimeout(timer);}
}
async function persistState(value){const result=await bounded(()=>chrome.runtime.sendMessage({kind:'SKAS_AUTO_STATE_V1',value}),8000,'Penyimpanan status mengambil terlalu lama. Hentikan dan sambung semula.');if(!result?.ok)throw Error(result?.message||'Status kutipan tidak dapat disimpan.');}
function safe(raw,from){const u=new URL(raw,from);if(u.hostname!=='moeisins.moe.gov.my'||!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port)throw Error('Pautan luar MOEIS ditolak.');u.protocol='https:';if(!['senaraiguru','pengisianskor'].some(p=>u.pathname===base+p))throw Error('Pautan bukan senarai / borang skor ditolak.');u.hash='';u.searchParams.sort();return u.href;}
// Read literal navigation URLs only. Never execute inline JavaScript.
function navigation(doc,url){const result=new Map(),nodes=[...doc.querySelectorAll('a[href]'),...doc.querySelectorAll('a.page-link[href]'),...doc.querySelectorAll('[data-href],[data-url],[onclick]')];for(const node of nodes){const raws=['href','data-href','data-url'].map(k=>node.getAttribute(k)).filter(Boolean);const inline=node.getAttribute('onclick')||'';for(const m of inline.matchAll(/["']([^"']+)["']/g))raws.push(m[1]);for(const raw of raws){if(raw==='#'||/^javascript:/i.test(raw))continue;try{const href=safe(raw,url);result.set(href,{href,label:String(node.textContent||'').replace(/\s+/g,' ').trim()});}catch{}}}return [...result.values()];}
function sameTeacher(from,to){const a=new URL(from),b=new URL(to),keys=['id_individu','id_serahan_item_individu'];const known=keys.filter(k=>a.searchParams.has(k));if(!known.length)throw Error('ID guru tiada pada pautan borang; padanan selamat tidak dapat dibuat.');if(known.some(k=>a.searchParams.get(k)!==b.searchParams.get(k)))throw Error('Pautan subaspek bertukar guru.');}
function readCode(doc,url,names){const all=[...doc.querySelectorAll('a')].map(a=>({code:String(a.textContent||'').trim(),href:a.getAttribute('href')})).filter(a=>Object.hasOwn(C.counts,a.code));const id=new URL(url).searchParams.get('id_item_aspek');let candidates=id?all.filter(a=>a.href&&new URL(a.href,url).searchParams.get('id_item_aspek')===id).map(a=>a.code):[];if(new Set(candidates).size!==1)candidates=all.map(a=>a.code).filter(c=>C.counts[c]===names.length);candidates=[...new Set(candidates)];if(candidates.length!==1||C.counts[candidates[0]]!==names.length)throw Error('Subaspek tidak dapat dikenal pasti. Tiada skor direka atau ditukar daripada peratus.');return candidates[0];}
function parse(doc,url,listedTeacher){
 globalThis.SKASLastReadDocuments??={};globalThis.SKASLastReadDocuments.s4=doc;
 const form=doc.querySelector('form#myForm');if(!form||new URL(form.getAttribute('action'),url).pathname!==base+'saveskor')throw Error('Borang skor tidak ditemui. Sesi mungkin tamat.');
 const field=label=>C.readField(doc,label);let teacherName;try{teacherName=field('NAMA GURU');}catch(e){if(!listedTeacher||!String(e.message).includes('(0 padanan)'))throw e;teacherName=listedTeacher;}
 if(listedTeacher&&C.norm(teacherName)!==C.norm(listedTeacher))throw Error('Nama guru borang tidak sepadan dengan baris senarai.');
 const meta={nama_guru:teacherName,mata_pelajaran:field('MATA PELAJARAN'),kelas:field('KELAS'),sesi:C.stage(field('SESI PENGISIAN'))};if(!meta.nama_guru||!meta.sesi)throw Error('Identiti borang tidak lengkap.');
 const rs=[...form.querySelectorAll('input[type=radio]')],names=[...new Set(rs.map(r=>r.name))],code=readCode(doc,url,names),scores={};
 names.forEach((n,i)=>{if(n!=='skor'+(i+1))throw Error('Susunan item berubah.');const group=rs.filter(r=>r.name===n),selected=group.filter(r=>r.checked);if(group.length!==5||new Set(group.map(r=>r.value)).size!==5||group.some(r=>! /^[0-4]$/.test(r.value))||selected.length>1)throw Error('Pilihan skor berubah.');scores[code+':'+String.fromCharCode(97+i)]=selected.length?Number(selected[0].value):null;});return {meta,code,scores};
}
function listRows(doc,url){const table=doc.querySelector('#tablepengisian');if(!table)throw Error('Senarai guru tidak ditemui. Log masuk semula jika sesi tamat.');const headers=[...table.querySelectorAll('thead th')].map(h=>C.norm(h.textContent)),index=headers.indexOf('NAMA GURU'),out=[];for(const row of table.querySelectorAll('tbody tr')){const name=row.cells?.[index<0?1:index]?.textContent.trim();if(!name)continue;const targets=navigation(row,url).filter(n=>new URL(n.href).pathname===base+'pengisianskor');if(targets.length>1)throw Error('Lebih satu pautan skor ditemui untuk '+name+'. Semak senarai MOEIS.');out.push({name,url:targets[0]?.href||null});}return out;}
function checkContext(url,options,expectedStage){const u=new URL(url),y=u.searchParams.get('tahun');if(y&&y!==options.year)throw Error('Tahun pautan MOEIS tidak sepadan.');const stage=C.stage(u.searchParams.get('sesi')||'');if(expectedStage&&stage&&stage!==expectedStage)throw Error('Sesi pautan MOEIS berubah.');}
function prepare(options){
 if(running)throw Error('Kutipan masih berjalan.');
 if(location.origin!==origin)throw Error('Buka MOEIS dahulu.');
 const start=safe(location.href,location.href),limit=Number(options.limit??20);
 if(!/^20\d{2}$/.test(options.year)||! /^[A-Z0-9][A-Z0-9-]{2,15}$/.test(options.school)||!['all','one'].includes(options.scope)||!['all','perdana','khas'].includes(options.category)||![20,50,2000].includes(limit))throw Error('Sekolah / tahun / pilihan kutipan tidak sah.');
 const expectedStage=C.stage(new URL(start).searchParams.get('sesi')||'');checkContext(start,options,expectedStage);
 if(options.scope==='all'&&!new URL(start).pathname.endsWith('/senaraiguru'))throw Error('Untuk semua guru, buka Senarai Guru bagi sesi MOEIS yang dikehendaki.');
 const previous=options.resumeState;
 if(previous){
  if(previous.schema!==2||previous.running||previous.source!==start||previous.school!==options.school||previous.year!==options.year||previous.category!==options.category||previous.scope!==options.scope||!Array.isArray(previous.targets)||previous.targets.length>2000||!Number.isInteger(previous.nextIndex)||previous.nextIndex<0||previous.nextIndex>previous.targets.length||!Array.isArray(previous.records)||!Array.isArray(previous.errors))throw Error('Kutipan lama tidak sepadan. Buka semula halaman senarai asal dan gunakan sekolah, tahun serta kategori yang sama.');
  const seen=new Set();for(const target of previous.targets){const url=safe(target.url,start);checkContext(url,options,expectedStage);if(!new URL(url).pathname.endsWith('/pengisianskor')||seen.has(url))throw Error('Senarai sambungan tidak sah.');seen.add(url);}
  const teachers=new Set();for(const record of previous.records){const m=record?.meta;if(!m||m.kod_sekolah!==options.school||m.tahun!==options.year||!m.nama_guru||expectedStage&&m.sesi!==expectedStage||!record.scores||Object.keys(record.scores).length!==38)throw Error('Rekod sambungan tidak lengkap / konteks berubah.');const key=C.norm(m.nama_guru)+'|'+m.sesi;if(teachers.has(key))throw Error('Rekod sambungan berulang.');teachers.add(key);for(const [code,item] of C.items){const v=record.scores[code+':'+item];if(v!==null&&(!Number.isInteger(v)||v<0||v>4))throw Error('Skor sambungan tidak sah.');}}
 }
 return {options:{school:options.school,year:options.year,scope:options.scope,category:options.category,limit},start,expectedStage,previous};
}
async function collect({options,start,expectedStage,previous}){
 running=true;stopped=false;
 const state=previous?{...previous,records:[...previous.records],errors:[...previous.errors],running:true,failed:false,phase:'reading',finishedAt:undefined,resumedAt:Date.now(),message:'Menyambung guru yang belum diperiksa…'}:{schema:2,source:start,scope:options.scope,running:true,done:0,processed:0,nextIndex:0,total:0,csvBatchSize:Math.min(options.limit,50),targets:[],records:[],errors:[],sent:0,category:options.category,school:options.school,year:options.year,phase:'listing',startedAt:Date.now(),requestCount:0,message:'Menyemak senarai…'};
 const persist=async()=>{state.updatedAt=Date.now();return persistState({auto:{...state}});};
 const check=()=>{if(stopped)throw Error('Kutipan dihentikan. Hasil lengkap setakat ini dikekalkan.');};
 async function get(url,deadline=Date.now()+requestTimeout){
  check();checkContext(url,options,expectedStage);
  const ms=Math.min(requestTimeout,deadline-Date.now());if(ms<=0)throw Error('Had masa 90 saat bagi guru ini dicapai; semak amaran sebelum mencuba semula.');
  const controller=new AbortController();let expired=false,cancel;
  const stopPromise=new Promise((_,reject)=>{cancel=()=>{expired=true;controller.abort();reject(Error('Kutipan dihentikan.'));};});activeRequests.add(cancel);state.requestCount++;
  try{return await bounded(()=>Promise.race([stopPromise,(async()=>{
   const response=await fetch(safe(url,start),{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});
   if(expired)throw Error('Permintaan telah dibatalkan.');if(!response.ok)throw Error('MOEIS memberi ralat '+response.status+'. Log masuk semula jika sesi tamat.');
   const html=await response.text();if(expired)throw Error('Permintaan telah dibatalkan.');check();if(html.length>5000000)throw Error('Halaman terlalu besar.');
   return new DOMParser().parseFromString(html,'text/html');
  })()]),ms,`Had masa ${Math.ceil(ms/1000)} saat: respons MOEIS belum lengkap; rekod ini perlu disemak.`,()=>{expired=true;controller.abort();});}finally{activeRequests.delete(cancel);}
 }
 try{
  await persist();
  if(!previous){
   const targets=new Map();
   if(options.scope==='one'){if(!new URL(start).pathname.endsWith('/pengisianskor'))throw Error('Buka borang skor seorang guru dahulu.');targets.set(start,null);}
   else{
    const queue=[start],seen=new Set();
    while(queue.length){
     check();const u=queue.shift();if(seen.has(u))continue;if(seen.size>=200)throw Error('Had halaman senarai dicapai.');seen.add(u);
     // The already-open roster is safe to reuse; score forms always come from the server.
     const doc=u===start&&typeof document!=='undefined'&&document.querySelector('#tablepengisian')?document:await get(u);
     for(const row of listRows(doc,u)){
      if(!row.url){state.errors.push(row.name+': Tiada pautan skor; rekod dilangkau.');continue;}
      if(targets.has(row.url)&&C.norm(targets.get(row.url))!==C.norm(row.name))throw Error('Pautan yang sama dipadankan kepada dua guru.');targets.set(row.url,row.name);
     }
     for(const nav of navigation(doc,u)){const nu=new URL(nav.href),su=new URL(start);if(nu.pathname!==base+'senaraiguru')continue;if(['id_sesi','tahun','id_dimensi_std','indicator','sesi'].some(k=>nu.searchParams.get(k)!==su.searchParams.get(k)))continue;if(!seen.has(nav.href)&&!queue.includes(nav.href))queue.push(nav.href);}
     state.total=targets.size;state.pagesRead=seen.size;state.message=`${seen.size} halaman senarai dibaca; ${targets.size} guru mempunyai pautan skor.`;await persist();
    }
   }
   state.targets=[...targets].map(([url,label])=>({url,label}));state.total=state.targets.length;
  }
  state.phase='reading';if(!state.total)throw Error('Tiada pautan skor ditemui. Buka Senarai Guru bagi sesi yang telah diisi.');
  let batchCount=0,consecutiveTimeouts=0;
  for(let index=state.nextIndex;index<state.targets.length;index++){
   check();const {url,label}=state.targets[index];state.message='Membaca '+(label||'guru semasa');state.currentTeacher=label||'Guru semasa';state.subaspects=0;state.itemCount=0;await persist();
   try{
    const queue=[{url,hint:''}],seen=new Set(),codes=new Set(),deadline=Date.now()+teacherTimeout;let record=null,identity=null;
    while(queue.length&&codes.size<8){
     check();if(Date.now()>=deadline)throw Error('Had masa 90 saat bagi guru ini dicapai; rekod tidak dieksport separuh.');
     const batch=[];
     while(queue.length&&batch.length<2){const next=queue.shift();if(seen.has(next.url)||next.hint&&codes.has(next.hint))continue;if(seen.size>=24)throw Error('Terlalu banyak halaman subaspek.');sameTeacher(url,next.url);seen.add(next.url);batch.push(next);}
     if(!batch.length)continue;
     // Only two read-only requests at once; merge and validate each result in order.
     // allSettled prevents an old request from surviving a failed teacher into the next one.
     const results=await Promise.allSettled(batch.map(next=>get(next.url,deadline)));
     for(let i=0;i<results.length;i++){
      check();const result=results[i];if(result.status==='rejected')throw result.reason;
      const u=batch[i].url,doc=result.value,p=parse(doc,u,label);
      if(expectedStage&&p.meta.sesi!==expectedStage)throw Error('Sesi borang berbeza daripada senarai.');if(identity)C.assertMatch(identity,p.meta);else identity=p.meta;
      if(codes.has(p.code)&&Object.entries(p.scores).some(([k,v])=>record.scores[k]!==v))throw Error('Skor subaspek berubah semasa bacaan. Cuba semula selepas pengisian selesai.');
      codes.add(p.code);record=C.merge(record,p,{...p.meta,kod_sekolah:options.school,tahun:options.year,kategori:''});state.currentTeacher=label||p.meta.nama_guru;state.subaspects=codes.size;state.itemCount=Object.keys(record.scores).length;state.message=`${label||p.meta.nama_guru}: ${codes.size}/8 subaspek · ${state.itemCount}/38 item`;await persist();
      if(codes.size===8)break;
      for(const nav of navigation(doc,u)){if(new URL(nav.href).pathname!==base+'pengisianskor')continue;sameTeacher(url,nav.href);const hint=Object.hasOwn(C.counts,nav.label)?nav.label:'';if(hint&&codes.has(hint))continue;if(!seen.has(nav.href)&&!queue.some(next=>next.url===nav.href))queue.push({url:nav.href,hint});}
     }
    }
    if(!record||codes.size!==8||Object.keys(record.scores).length!==38)throw Error(`Hanya ${codes.size}/8 subaspek ditemui; rekod tidak dieksport separuh.`);
    if(Object.values(record.scores).every(v=>v===null))throw Error('Semua skor kosong; rekod dilangkau, bukan dianggap sifar.');
    if(Object.values(record.scores).every(v=>v===0))state.errors.push((label||record.meta.nama_guru)+': Semua 38 skor sifar; semak dengan MOEIS sebelum simpan di SK@S.');
    state.records.push(record);state.done++;consecutiveTimeouts=0;
   }catch(e){
    if(stopped)throw e;state.errors.push((label||'Guru semasa')+': '+e.message);
    if(/sesi mungkin tamat|ralat 40[13]/i.test(e.message))throw e;
    consecutiveTimeouts=/Had masa/.test(e.message)?consecutiveTimeouts+1:0;
   }
   state.nextIndex=index+1;state.processed=state.nextIndex;state.currentTeacher='';state.subaspects=0;state.itemCount=0;batchCount++;state.message=`${state.processed}/${state.total} guru diperiksa · ${state.done} rekod tersedia`;await persist();
   if(state.nextIndex<state.total&&(batchCount>=options.limit||consecutiveTimeouts>=3)){
    state.phase='paused';state.message=consecutiveTimeouts>=3?'Kutipan dijeda selepas 3 guru mengalami had masa. Semak sambungan MOEIS; hasil lengkap boleh dimuat turun. Tekan Sambung kutipan apabila tersedia.':`Kelompok selesai: ${batchCount} guru diperiksa. Muat turun hasil lengkap atau tekan Sambung kutipan (${state.total-state.nextIndex} guru berbaki).`;break;
   }
  }
  if(state.nextIndex>=state.total){state.phase='done';state.message=`Selesai: ${state.done} rekod tersedia; ${state.errors.length} amaran. Muat turun CSV atau hantar ke pratonton SK@S.`;}
 }catch(e){state.message=e.message;state.failed=true;state.phase=stopped?'stopped':'error';}
 finally{running=false;state.running=false;state.finishedAt=Date.now();await persist();}
}
globalThis.SKASAuto={safe,parse,navigation,listRows,start:options=>{
 const prepared=prepare(options);running=true;
 void collect(prepared).catch(e=>{console.error('SK@S: status akhir tidak dapat disimpan:',e.message);});return true;
},stop:()=>{stopped=true;for(const cancel of activeRequests)cancel();return true;}};
})();
