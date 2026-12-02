import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import * as F from './achievement-fixtures.mjs';
async function run(){
const M=await import(F.management),A=await import(F.compile(F.read('migration/backend/management-api.ts').replace("'./domain.ts'",JSON.stringify(F.domain)).replace("'./scoring.ts'",JSON.stringify(F.scoring)).replace("'./management-model.ts'",JSON.stringify(F.management))));
const fixture=()=>({school:{id:'support-fixture',code:'TEST',name:'Support fixture'},teachers:[{id:'tw',name:'Writer',position:'GAB',type:'perdana'},{id:'to',name:'Other',position:'GAB',type:'perdana'},{id:'tp',name:'PGB',position:'GURU BESAR',type:'perdana'}],members:[{id:'admin',role:'admin',active:1},{id:'writer',role:'member',teacherId:'tw',active:1},{id:'other',role:'member',teacherId:'to',active:1},{id:'pgb',role:'member',teacherId:'tp',active:1},{id:'inactive',role:'member',teacherId:'tw',active:0}],assessments:[],audit:[],sessions:[],invitations:[],imports:[]});
const member=(d,id)=>d.members.find(m=>m.id===id),view=(d,id='writer',aspect='1.1.1',year=2026)=>A.managementView(d,member(d,id),year).records.find(r=>r.aspect===aspect);
const cmd=(d,id,b)=>A.managementCommand(d,member(d,id),{year:2026,aspect:'1.1.1',...b});
let sequence=0;const mutation=()=>`feed1234-abcd-${String(++sequence).padStart(8,'0')}`;
const raw=aspect=>({...M.emptyManagementData(),scores:Object.fromEntries(M.MANAGEMENT_UNITS.find(u=>u.id===aspect).actions.map(a=>[a.id,0])),evidence:['https://example.test/common']});
function save(d,id,data,aspect='1.1.1'){const b={action:'save',aspect,revision:view(d,id,aspect).revision,mutationId:mutation(),data};return cmd(d,id,b);}
function denied(d,id,b,status){const before=structuredClone(d);assert.throws(()=>cmd(d,id,b),e=>e.status===status);assert.deepEqual(d,before,'Rejected changes must not alter records, revisions or audit');}
function submitted(){const d=fixture();cmd(d,'admin',{action:'assign',revision:0,assigneeId:'writer',pssIds:['writer'],reviewerId:null});save(d,'writer',raw('1.1.1'));cmd(d,'writer',{action:'submit',revision:2});return d;}
const d=submitted(),original=structuredClone(view(d));
assert.equal(original.canEdit,false);assert.equal(original.canSupplement,true);assert.equal(view(d,'pgb').canSupplement,false);assert.equal(view(d,'other').canSupplement,false);
let support={...structuredClone(original.data),notes:'Additional reference',actionEvidence:{a:{document:'',documents:['DOKUMEN PEMANTAUAN'],notes:'Meeting reference',url:'',urls:['https://example.test/action-a']}}};
const request={action:'save',revision:original.revision,data:support,mutationId:mutation()};cmd(d,'writer',request);
let current=view(d);assert.equal(current.status,'submitted');assert.equal(current.submittedAt,original.submittedAt);assert.deepEqual(current.data.scores,original.data.scores);assert.equal(current.data.actionEvidence.a.notes,'Meeting reference');assert.equal(current.revision,original.revision+1);
const retry=structuredClone(d);cmd(d,'writer',request);assert.deepEqual(d,retry,'Repeated support save is idempotent');
denied(d,'writer',{...request,revision:current.revision,mutationId:mutation(),data:{...support,scores:{...support.scores,a:4}}},409);
denied(d,'writer',{...request,revision:current.revision,mutationId:mutation(),data:{...support,scores:{...support.scores,a:null}}},409);
denied(d,'writer',{...request,mutationId:mutation()},409);denied(d,'other',{...request,revision:current.revision,mutationId:mutation()},403);denied(d,'inactive',{...request,revision:current.revision,mutationId:mutation()},403);
denied(d,'writer',{...request,year:2025,revision:0,mutationId:mutation()},403);denied(fixture(),'writer',{...request,revision:0,mutationId:mutation()},403);
cmd(d,'pgb',{action:'verify',revision:current.revision});assert.equal(view(d).canSupplement,false);
denied(d,'writer',{action:'save',revision:view(d).revision,mutationId:mutation(),data:{...support,notes:'After verification'}},409);
cmd(d,'pgb',{action:'reopen',revision:view(d).revision,feedback:'Correct the original scores.'});save(d,'writer',{...support,scores:{...support.scores,a:4}});assert.equal(view(d).data.scores.a,4,'PGB reopening restores full editing');

const units=fixture(),aspect='3.2.4.1';
cmd(units,'admin',{action:'assign-units',aspect,revision:0,rows:[{id:'football',name:'Bola sepak',memberIds:['writer']},{id:'netball',name:'Bola jaring',memberIds:['other']}]});
let data=structuredClone(view(units,'writer',aspect).data);data.rows[0].data=raw(aspect);save(units,'writer',data,aspect);cmd(units,'writer',{action:'submit',aspect,revision:2});
assert.equal(view(units,'admin',aspect).status,'draft','Another PPS may still be working');
let football=view(units,'writer',aspect);assert.equal(football.canEdit,false);assert.equal(football.canSupplement,true);assert.equal(football.data.rows[0].canSupplement,true);assert.equal(football.data.rows[0].canEdit,false);assert.deepEqual(football.data.rows.map(r=>r.id),['football']);
data=structuredClone(football.data);data.rows[0].data.actionEvidence={a:{document:'',documents:['DOKUMEN PENGURUSAN UNIT KOKURIKULUM'],notes:'Sports reference',url:'',urls:['https://example.test/football']}};save(units,'writer',data,aspect);
assert.equal(view(units,'writer',aspect).data.rows[0].status,'submitted');assert.deepEqual(view(units,'writer',aspect).data.rows[0].data.scores,raw(aspect).scores);assert.deepEqual(view(units,'other',aspect).data.rows[0].data.scores,{});
let forged=structuredClone(view(units,'writer',aspect).data);forged.rows[0].data.scores.a=4;denied(units,'writer',{action:'save',aspect,revision:4,mutationId:mutation(),data:forged},409);
forged=structuredClone(view(units,'admin',aspect).data);denied(units,'writer',{action:'save',aspect,revision:4,mutationId:mutation(),data:forged},403);
let mixed=structuredClone(view(units,'admin',aspect).data);mixed.rows[0].data.notes='Admin supporting note';mixed.rows[1].data=raw(aspect);save(units,'admin',mixed,aspect);
assert.equal(view(units,'admin',aspect).data.rows[0].status,'submitted');assert.equal(view(units,'admin',aspect).data.rows[1].status,'draft','Saving a draft must not withdraw another submitted unit');

const resource=(who,b)=>F.R.resourcesCommand(units,member(units,who),{year:2026,...b});
resource('admin',{action:'settings',revision:0,settings:{folderUrl:'',clientId:'fixture.apps.googleusercontent.com',apiKey:'fixture_key_for_browser_restricted',projectNumber:'123456789012',moduleFolders:{management:'https://drive.google.com/drive/folders/SUPPORT_ROOT_FIXTURE'}}});
const upload={action:'reserve-upload',module:'management',aspect,unitId:'football',actionId:'a',extension:'pdf',size:20};
const ticket=resource('writer',upload).upload;assert.match(ticket.name,/BolaSepak/);assert.equal(resource('writer',{action:'folder-id',uploadId:ticket.id,level:'year',candidate:'SUPPORT_YEAR_FIXTURE'}).parent,'SUPPORT_ROOT_FIXTURE');
assert.throws(()=>resource('other',upload),e=>e.status===403);assert.throws(()=>resource('writer',{...upload,unitId:'netball'}),e=>e.status===403);
cmd(units,'other',{action:'submit',aspect,revision:view(units,'other',aspect).revision});cmd(units,'pgb',{action:'verify',aspect,revision:view(units,'pgb',aspect).revision});
assert.equal(view(units,'writer',aspect).canSupplement,false);assert.throws(()=>resource('writer',upload),e=>e.status===403);assert.throws(()=>resource('writer',{action:'folder-id',uploadId:ticket.id,level:'year',candidate:'LATE_SUPPORT_FIXTURE'}),e=>e.status===403);

// The encrypted offline path retains submitted status and individual unit permissions.
const offlineDoc=submitted(),session={memberId:'writer',schoolId:'support-fixture',schoolCode:'TEST',schoolName:'Support fixture',displayName:'Writer',username:'writer',isAdmin:false,teacherId:'tw'};let online=true;
const engine=new F.C.OfflineEngine(session,()=>online,async(path,b)=>{if(!online)throw new F.C.RequestError('offline',0);if(path==='/api/data')return {teachers:[],assessments:[],rosterInfo:null,session};if(path==='/api/management'){try{return b.action==='load'?A.managementView(offlineDoc,member(offlineDoc,'writer'),b.year):cmd(offlineDoc,'writer',b);}catch(e){throw new F.C.RequestError(e.message,e.status,e.details);}}throw Error(path);},async()=>{});
await engine.load();await engine.managementCall({action:'load',year:2026});engine.meta=F.V.vaultMeta(session);engine.key=await F.V.deriveVaultKey('fictional-support-password',engine.meta.salt);await engine.persist();online=false;
const queued={...view(offlineDoc).data,notes:'Offline supporting note'};const overlay=await engine.managementCall({action:'save',aspect:'1.1.1',year:2026,revision:view(offlineDoc).revision,data:queued});
let overlayRecord=overlay.records.find(r=>r.aspect==='1.1.1');assert.equal(overlayRecord.status,'submitted');assert.equal(overlayRecord.canEdit,false);assert.equal(overlayRecord.canSupplement,true);assert.equal(overlayRecord.data.notes,queued.notes);online=true;await engine.syncManagement();assert.equal(engine.managementPending().length,0);assert.equal(view(offlineDoc).status,'submitted');assert.equal(view(offlineDoc).data.notes,queued.notes);
const cache=A.managementView(units,member(units,'admin'),2026);cache.records.find(r=>r.aspect===aspect).data.rows[0].status='submitted';cache.records.find(r=>r.aspect===aspect).data.rows[0].canSupplement=true;cache.records.find(r=>r.aspect===aspect).canSupplement=true;engine.snapshot.managementPending=[{year:2026,aspect,revision:99,mutationId:mutation(),data:M.cleanManagementData(aspect,cache.records.find(r=>r.aspect===aspect).data)}];
const unitOverlay=engine.managementOverlay(cache).records.find(r=>r.aspect===aspect).data.rows;assert.equal(unitOverlay[0].status,'submitted');assert.equal(unitOverlay[0].canEdit,false);assert.equal(unitOverlay[0].canSupplement,true);assert.equal(unitOverlay[1].status,'verified');assert.equal(unitOverlay[1].canSupplement,false);engine.lock();

// Render the actual score fields: supporting inputs work while score controls stay disabled.
let source="import React from 'react';\n"+F.read('app/management-scoring.tsx');
source=source.replace(/import SortableTable[^\n]+\n/,'const SortableTable=()=>null;\n').replace(/import TableScroller[^\n]+\n/,'const TableScroller=()=>null;\n');
source=source.replaceAll("'react'",JSON.stringify(import.meta.resolve('react'))).replace("'lucide-react'",JSON.stringify(import.meta.resolve('lucide-react'))).replace("'../migration/backend/management-model'",JSON.stringify(F.management));
source=source.replace(/import \{EvidenceInput,Pilot\}[^\n]+\n/,"const EvidenceInput=({disabled})=>React.createElement('input',{'data-support-upload':true,disabled}),Pilot=()=>null;\n");
source=source.replace(/import rubrics[^\n]+\n/,'const rubrics='+F.read('app/management-rubric.json')+';\n').replace(/import \{MANAGEMENT_CRITERIA\}[^\n]+\n/,'const MANAGEMENT_CRITERIA={};\n');
const code=ts.transpileModule(source,{fileName:'fields.tsx',compilerOptions:{jsx:ts.JsxEmit.React,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {ScoreFields}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const html=renderToStaticMarkup(React.createElement(ScoreFields,{aspect:'1.1.1',year:2026,status:'submitted',dirty:false,scoresLocked:true,supportLocked:false,data:raw('1.1.1'),change:()=>{}}));
assert.match(html,/<button[^>]*disabled=""[^>]*aria-label="1.1.1 a: skor 0"/);assert.match(html,/<input type="checkbox"(?! disabled)/);assert.match(html,/<input data-support-upload="true"\/>/);
assert.ok(d.audit.some(a=>a.action==='management_save'&&JSON.parse(a.after).status==='submitted'),'Supplement changes are auditable');
console.log('PASS submitted supporting data: immutable scores/status, independent unit lifecycle, writer/tenant/year/revision checks, idempotency, verified lock, live upload permissions, encrypted offline recovery and rendered score locks. Fictional local data only.');

}
run().catch(e=>{console.error(e.message);console.error((e.stack??'').split('\n').filter(l=>!l.includes('data:')).slice(0,4).join('\n'));process.exitCode=1;});
