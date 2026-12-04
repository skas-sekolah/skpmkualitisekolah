import assert from 'node:assert/strict';
import {compile,read,scoring,domain,fixture,strength} from './achievement-fixtures.mjs';
const modelURL=compile(read('app/transfer-model.ts').replace("'./scoring'",JSON.stringify(scoring)));
const M=await import(modelURL),S=await import(scoring),D=await import(domain);
const API=await import(compile(read('migration/backend/transfer-api.ts').replace("'./domain.ts'",JSON.stringify(domain)).replace("'./scoring.ts'",JSON.stringify(scoring)).replace("'./strength-model.ts'",JSON.stringify(strength))));
const teacher={id:'fictional-teacher',name:'GURU UJIAN',type:'perdana',position:'GAB'},bundle={school:{id:'fixture-school',code:'UJI-STD5',name:'Fictional'},year:2026,epoch:'test-epoch',teachers:[{...teacher,canImport:['kendiri']}],assessments:[]};
const record={...M.emptyTransfer(),teacherId:teacher.id,teacherName:teacher.name,schoolCode:bundle.school.code,year:2026,stage:'kendiri',type:'perdana',scores:Array.from({length:38},(_,i)=>i%5),date:'2026-11-22',subject:'Matematik',classroom:'4 Ujian'};
assert.equal(M.TRANSFER_ITEMS.length,38);
assert.deepEqual(M.parseScoreCsv(M.scoresCsv([record]),'test.csv'),[record]);
const zero={...record,scores:Array(38).fill(0)};assert.deepEqual(M.parseScoreCsv(M.scoresCsv([zero]),'test.csv')[0].scores,zero.scores);
assert.equal(M.previewTransfer(zero,bundle,'zero').errors.length,0);
assert.equal(M.parseScoreCsv(M.scoresCsv([record],true),'KENDIRI-GURU UJIAN.csv')[0].stage,'kendiri');
assert.throws(()=>M.parseScoreCsv('sub_aspek,item,skor\n4.1.1,a,5','bad.csv'),/0 hingga 4/);
assert.throws(()=>M.parseScoreCsv('sub_aspek,item,skor\n4.1.1,a,1\n4.1.1,a,2','bad.csv'),/berulang/);
assert.throws(()=>M.parseScoreCsv('sub_aspek,item,skor\n4.1.1,a,1','bad.csv'),/38/);
assert.throws(()=>M.parseCsv('a,b\n"unfinished'),/ditutup/);
assert.ok(M.previewTransfer({...record,schoolCode:'FOREIGN'},bundle,'foreign').errors.length);
assert.ok(M.previewTransfer({...record,year:2025},bundle,'year').errors.length);
assert.ok(M.previewTransfer({...record,teacherName:'WRONG'},bundle,'name').errors.length);
assert.ok(M.previewTransfer({...record,stage:'kedua'},bundle,'observer').errors.some(e=>e.includes('ditugaskan')));
assert.ok(M.previewTransfer({...record,scores:Array(38).fill(4)},bundle,'all4').warnings.some(w=>w.includes('Semua 38')));
assert.ok(M.previewTransfer({...record,scores:Array(38).fill(null)},bundle,'empty').errors.length);
const duplicateNames={...bundle,teachers:[{...teacher,canImport:['kendiri']},{...teacher,id:'other',canImport:['kendiri']}]};assert.ok(M.previewTransfer({...record,teacherId:''},duplicateNames,'ambiguous').errors.some(e=>e.includes('berulang')));
const d=fixture();d.teachers=[teacher];d.pdpc={version:2,epoch:'test-epoch',revision:0,assignments:{}};const admin=d.members[0];
const command={year:2026,epoch:'test-epoch',schoolCode:d.school.code,rows:[{...record,revision:0,replace:false}]};
const view=API.transferView(d,admin,2026);assert.deepEqual(view.teachers[0].canImport,['kendiri','pertama','kedua']);assert.equal(view.teachers[0].ic,undefined);
const saved=API.transferImport(d,admin,command);assert.equal(saved.saved,1);assert.equal(d.assessments[0].status,'draft');assert.deepEqual(d.assessments[0].scores,record.scores);
let before=structuredClone(d);assert.throws(()=>API.transferImport(d,d.members[1],command),e=>e.status===403);assert.deepEqual(d,before);
for(const patch of [{schoolCode:'FOREIGN'},{epoch:'old'},{rows:[{...command.rows[0],revision:0,replace:true}]}]){before=structuredClone(d);assert.throws(()=>API.transferImport(d,admin,{...command,...patch}));assert.deepEqual(d,before);}
// Original metadata and evidence stay intact when replacing a draft.
d.assessments[0].notes='Keep this note';d.assessments[0].evidence=['https://example.test/proof'];
API.transferImport(d,admin,{...command,rows:[{...command.rows[0],scores:Array(38).fill(0),revision:1,replace:true}]});assert.equal(d.assessments[0].notes,'Keep this note');assert.deepEqual(d.assessments[0].evidence,['https://example.test/proof']);assert.equal(d.assessments[0].revision,2);
// A later invalid row must not leave the earlier row mutated.
before=structuredClone(d);assert.throws(()=>API.transferImport(d,admin,{...command,rows:[{...command.rows[0],revision:2,replace:true},{...command.rows[0],teacherId:'missing'}]}));assert.deepEqual(d,before);
d.assessments[0].status='verified';before=structuredClone(d);assert.throws(()=>API.transferImport(d,admin,{...command,rows:[{...command.rows[0],revision:2,replace:true}]}),e=>e.status===409);assert.deepEqual(d,before);
assert.ok(M.previewTransfer(record,{...bundle,assessments:d.assessments},'locked').errors.some(e=>e.includes('dikunci')));
// Spreadsheet formula injection is escaped in metadata, never in numeric scores.
assert.ok(M.scoresCsv([{...record,teacherName:'=HYPERLINK("bad")'}]).includes("'=HYPERLINK"));
console.log('PASS transfer: 38-item CSV round trip, zero/blank, metadata scope, duplicate names/items, invalid scores, locked/stale/foreign/unauthorized rejection, atomic batch, draft-only save and preserved evidence/notes');
// Exercise real workbook creation and extraction using fictional data only.
const {createRequire}=await import('node:module'),{pathToFileURL}=await import('node:url');
const require=createRequire(import.meta.url),excelURL=pathToFileURL(require.resolve('exceljs')).href;
const transform=s=>s.replaceAll("'./scoring'",JSON.stringify(scoring)).replaceAll("await import('exceljs')",'await import('+JSON.stringify(excelURL)+').then(m=>m.default)');
const teacherBook=compile(transform(read('app/teacher-workbook.ts')));
const W=await import(compile(transform(read('app/transfer-workbook.ts')).replace("'./teacher-workbook'",JSON.stringify(teacherBook)).replace("'./transfer-model'",JSON.stringify(modelURL))));
for(const type of ['perdana','khas']){
 const input={...record,type,scores:record.scores.map((s,i)=>i===0?null:s)},wb=await W.scoreTemplateWorkbook(input),file=new File([await wb.xlsx.writeBuffer()],'fictional.xlsx');
 const back=await W.readScoreWorkbook(file);assert.deepEqual(back,[input]);
 wb.getWorksheet('STANDARD 4').getCell(12,2).value=5;await assert.rejects(async()=>W.readScoreWorkbook(new File([await wb.xlsx.writeBuffer()],'bad.xlsx')),/0–4/);
}
const macroExtension=await W.scoreTemplateWorkbook(record);assert.deepEqual(await W.readScoreWorkbook(new File([await macroExtension.xlsx.writeBuffer()],'fixture.xlsm')),[record]);
const {Workbook}=await import(excelURL).then(m=>m.default),foreign=new Workbook();foreign.addWorksheet('Other');await assert.rejects(async()=>W.readScoreWorkbook(new File([await foreign.xlsx.writeBuffer()],'foreign.xlsx')),/MUKA DEPAN/);
// Formula-linked option controls preserve the intended score, including zero.
const radio=await W.scoreTemplateWorkbook(record),sheet=radio.getWorksheet('STANDARD 4');
// Shift 4.1.1 to column D, leave other seven labels unchanged.
sheet.getCell(10,2).value=null;sheet.getCell(10,3).value='Aspek 4.1.1';
// This ordinary-cell fixture verifies cached formulas independently of macros.
sheet.getCell(11,3).value={formula:'1+1',result:2};sheet.getCell(12,3).value=0;sheet.getCell(13,3).value=4;
const cached=await W.readScoreWorkbook(new File([await radio.xlsx.writeBuffer()],'formula.xlsx'));assert.deepEqual(cached[0].scores.slice(0,3),[2,0,4]);
console.log('PASS workbook: generated Excel round trip for Perdana/PKhas, real zero/blank, .xlsm file container, cached formula values, malformed/foreign template rejection');
// Importing existing MOEIS scores is an Admin operation, independent of observer assignments.
for(const actor of ['admin','owner']){
 const doc=fixture();doc.teachers=[teacher];doc.pdpc={version:2,epoch:'test-epoch',revision:9,assignments:{2026:[{teacherId:teacher.id,observerId:'assigned-observer',observer2Id:'other-observer',reviewerId:null}]}};
 const member=actor==='admin'?doc.members[0]:{id:'owner-fixture',role:'admin',active:1,displayName:'Super Admin'};
 const assignments=structuredClone(doc.pdpc),rows=['pertama','kedua'].map(stage=>({...record,stage,revision:0,replace:false}));
 assert.deepEqual(API.transferView(doc,member,2026).teachers[0].canImport,['kendiri','pertama','kedua']);
 for(const stage of ['pertama','kedua']){
  assert.equal(D.mayWrite(doc,member,teacher,stage,2026),false,'Ordinary edit permissions must stay scoped to observers');
  assert.throws(()=>D.dataCommand(doc,member,{action:'save',adminImportDraft:true,assessment:{...record,stage,status:'draft',revision:0}}),e=>e.status===403,'Untrusted request-body flags cannot bypass assigned editing');
 }
 assert.equal(API.transferImport(doc,member,{year:2026,epoch:'test-epoch',schoolCode:doc.school.code,rows}).saved,2);
 assert.equal(doc.assessments.length,2);assert.ok(doc.assessments.every(a=>a.status==='draft'&&a.updatedBy===member.id&&a.evaluator===''));assert.deepEqual(doc.pdpc,assignments);
 const first=doc.assessments.find(a=>a.stage==='pertama');first.evaluator='PENCERAP ASAL';first.notes='CATATAN ASAL';first.evidence=['https://example.test/asli'];
 API.transferImport(doc,member,{year:2026,epoch:'test-epoch',schoolCode:doc.school.code,rows:[{...rows[0],replace:true,revision:first.revision}]});
 const replaced=doc.assessments.find(a=>a.stage==='pertama');assert.equal(replaced.evaluator,'PENCERAP ASAL');assert.equal(replaced.notes,'CATATAN ASAL');assert.deepEqual(replaced.evidence,['https://example.test/asli']);
 for(const status of ['submitted','verified']){replaced.status=status;const before=structuredClone(doc);assert.throws(()=>API.transferImport(doc,member,{year:2026,epoch:'test-epoch',schoolCode:doc.school.code,rows:[{...rows[0],replace:true,revision:replaced.revision}]}),e=>e.status===409);assert.deepEqual(doc,before);}
 const before=structuredClone(doc);assert.throws(()=>API.transferImport(doc,doc.members[1],{year:2026,epoch:'test-epoch',schoolCode:doc.school.code,rows}),e=>e.status===403);assert.deepEqual(doc,before);
}
console.log('PASS Admin/Superadmin import both observation sessions: assignments unchanged, ordinary editing restricted, untrusted bypass rejected, draft-only records, original evaluator/evidence preserved and submitted/verified locks retained.');

// One explicit batch approval authorizes only selected valid rows, including
// draft replacement. Existing server-side locks and revision checks still apply.
{
 const doc=fixture(),secondTeacher={...teacher,id:'teacher-two',name:'GURU DUA'},thirdTeacher={...teacher,id:'teacher-three',name:'GURU TIGA'};
 doc.teachers=[teacher,secondTeacher,thirdTeacher];doc.pdpc={version:2,epoch:'test-epoch',revision:0,assignments:{}};const actor=doc.members[0];
 const initial={...record,schoolCode:doc.school.code};
 API.transferImport(doc,actor,{year:2026,epoch:'test-epoch',schoolCode:doc.school.code,rows:[{...initial,revision:0,replace:false},{...initial,teacherId:thirdTeacher.id,teacherName:thirdTeacher.name,revision:0,replace:false}]});
 const first=doc.assessments.find(a=>a.teacherId===teacher.id);first.notes='CATATAN DIKEKALKAN';first.evidence=['https://example.test/keep'];
 const thirdBefore=structuredClone(doc.assessments.find(a=>a.teacherId===thirdTeacher.id));
 const view=API.transferView(doc,actor,2026);
 const changed={...initial,scores:Array(38).fill(0)},newRecord={...initial,teacherId:secondTeacher.id,teacherName:secondTeacher.name};
 const selected=[{...M.previewTransfer(changed,view,'draft.csv'),selected:true},{...M.previewTransfer(newRecord,view,'new.csv'),selected:true}];
 const excluded={...M.previewTransfer({...initial,teacherId:thirdTeacher.id,teacherName:thirdTeacher.name},view,'excluded.csv'),selected:false};
 const invalid={...M.previewTransfer({...initial,teacherId:'not-found'},view,'invalid.csv'),selected:false};
 const previews=[...selected,excluded,invalid],before=structuredClone(previews);
 assert.throws(()=>M.transferImportRows(previews,false),/Sahkan/,'No overwrite permission before batch approval');
 assert.throws(()=>M.transferImportRows([],true),/1 hingga 50/);
 assert.throws(()=>M.transferImportRows([...selected,selected[0]],true),/lebih daripada sekali/);
 assert.throws(()=>M.transferImportRows([{...invalid,selected:true}],true),/Selesaikan ralat/);
 assert.throws(()=>M.transferImportRows(Array(51).fill(selected[0]),true),/50/);
 const approved=M.transferImportRows(previews,true);
 assert.deepEqual(approved.map(r=>({id:r.teacherId,replace:r.replace,revision:r.revision})),[{id:teacher.id,replace:true,revision:first.revision},{id:secondTeacher.id,replace:false,revision:0}]);
 assert.deepEqual(previews,before,'Approval never modifies the preview, selection or input scores');
 assert.equal(API.transferImport(doc,actor,{year:2026,epoch:'test-epoch',schoolCode:doc.school.code,rows:approved}).saved,2);
 const updated=doc.assessments.find(a=>a.teacherId===teacher.id);assert.deepEqual(updated.scores,changed.scores);assert.equal(updated.status,'draft');assert.equal(updated.notes,'CATATAN DIKEKALKAN');assert.deepEqual(updated.evidence,['https://example.test/keep']);
 assert.deepEqual(doc.assessments.find(a=>a.teacherId===thirdTeacher.id),thirdBefore,'Unselected draft remains untouched');
 for(const status of ['submitted','verified']){
  updated.status='draft';const currentView=API.transferView(doc,actor,2026),ready=[{...M.previewTransfer(changed,currentView,'ready.csv'),selected:true}];const approved=M.transferImportRows(ready,true);updated.status=status;
  const unchanged=structuredClone(doc);assert.throws(()=>API.transferImport(doc,actor,{year:2026,epoch:'test-epoch',schoolCode:doc.school.code,rows:approved}),e=>e.status===409);assert.deepEqual(doc,unchanged,'Batch approval cannot replace a record locked after preview');
  assert.throws(()=>M.transferImportRows([{...M.previewTransfer(changed,API.transferView(doc,actor,2026),'locked.csv'),selected:true}],true),/Selesaikan ralat/);
 }
}
console.log('PASS single batch approval: explicit consent required; selected new/existing rows only; invalid/duplicate/oversized batches rejected; draft replacement preserves notes/evidence and existing locks remain enforced');
