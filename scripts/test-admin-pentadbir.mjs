import assert from 'node:assert/strict';
import {domain,scoring,compile,read,fixture,A,R,complete} from './achievement-fixtures.mjs';
const D=await import(domain),S=await import(scoring),sm=compile(read('migration/backend/strength-model.ts')),mm=compile(read('migration/backend/management-model.ts'));
const SM=await import(sm),MM=await import(mm),ST=await import(compile(read('migration/backend/strength-api.ts').replace("'./domain.ts'",JSON.stringify(domain)).replace("'./strength-model.ts'",JSON.stringify(sm)))),MG=await import(compile(read('migration/backend/management-api.ts').replace("'./domain.ts'",JSON.stringify(domain)).replace("'./scoring.ts'",JSON.stringify(scoring)).replace("'./management-model.ts'",JSON.stringify(mm))));
function setup(){const d=fixture();d.teachers=[{id:'pyd',name:'Guru Rekaan',position:'GAB',type:'perdana'},...['GURU BESAR','PK','PK HEM','PK KOKU','PK PETANG','PK PEND. KHAS'].map((position,i)=>({id:'leader'+i,name:'Pentadbir Rekaan '+i,position,type:'perdana'}))];d.members=[{id:'admin',role:'admin',active:1,displayName:'Admin Rekaan'},{id:'pyd',teacherId:'pyd',active:1,role:'member'},...d.teachers.slice(1).map(t=>({id:'m-'+t.id,teacherId:t.id,displayName:t.name,active:1,role:'member'}))];d.pdpc={version:2,epoch:'roles',revision:0,assignments:{}};return d;}
const d=setup(),admin=d.members[0],one=d.members.find(m=>m.teacherId==='leader0'),two=d.members.find(m=>m.teacherId==='leader1'),pyd=d.members[1];
assert.equal(D.assignmentPeople(d,2026).filter(p=>p.kind==='teacher'&&p.schoolLeader).length,6);assert.equal(D.session(d,one).isSchoolLeader,true);assert.equal(D.session(d,admin).isSchoolLeader,false);
const row={teacherId:'pyd',observerId:'teacher:leader0',observer2Id:'teacher:leader1',reviewerId:'teacher:leader0'};
D.dataCommand(d,admin,{action:'pdpc-assignments',year:2026,revision:0,rows:[row]});
assert.equal(D.mayWrite(d,one,d.teachers[0],'pertama',2026),true);assert.equal(D.mayWrite(d,one,d.teachers[0],'kedua',2026),false);assert.equal(D.mayWrite(d,two,d.teachers[0],'kedua',2026),true);assert.equal(D.mayWrite(d,two,d.teachers[0],'pertama',2026),false);assert.equal(D.mayWrite(d,admin,d.teachers[0],'pertama',2026),false);assert.equal(D.mayWrite(d,pyd,d.teachers[0],'kendiri',2026),false);assert.ok(D.getData(d,two).teachers.some(t=>t.id==='pyd'));
const form={teacherId:'pyd',year:2026,stage:'pertama',epoch:'roles',status:'draft',revision:0,scores:Array(38).fill(4),evaluator:'Forged',date:'2026-10-23',subject:'Matematik',classroom:'4 Rekaan',notes:'Rekaan',evidence:['https://example.test/proof'],mutationId:crypto.randomUUID()};
for(const [stage,actor] of [['pertama',one],['kedua',two]]){let a=D.dataCommand(d,actor,{action:'save',assessment:{...form,stage,mutationId:crypto.randomUUID()}}).assessment;assert.equal(a.evaluator,actor.displayName);a=D.dataCommand(d,actor,{action:'save',assessment:{...form,stage,revision:1,status:'submitted',mutationId:crypto.randomUUID()}}).assessment;const verify={action:'pdpc-review',id:a.id,revision:2,decision:'verify'};if(actor===one){assert.throws(()=>D.dataCommand(d,one,verify),e=>e.status===403);}else{D.dataCommand(d,one,verify);assert.equal(d.assessments.find(x=>x.id===a.id).status,'verified');}}
assert.equal(new Set(d.assessments.map(a=>a.id)).size,2);
// PK1 monitors all years; other assigned observers remain limited to assigned years.
d.assessments.push({...d.assessments[0],id:'prior-year',year:2025});assert.equal(D.getData(d,two).assessments.some(a=>a.id==='prior-year'),true);assert.equal(D.getData(d,admin).assessments.some(a=>a.id==='prior-year'),true);assert.equal(D.mayWrite(d,one,d.teachers.find(t=>t.id===one.teacherId),'kendiri',2026),true);

const before=structuredClone(d);assert.throws(()=>D.dataCommand(d,admin,{action:'pdpc-assignments',year:2026,revision:1,rows:[{teacherId:'leader0',observerId:'teacher:leader0',observer2Id:'teacher:leader1',reviewerId:'teacher:leader0'}]}),e=>e.status===400);assert.deepEqual(d,before);
assert.equal(S.observationOfficer({observerId:'legacy'},'kedua'),'legacy');assert.equal(S.observationOfficer({observerId:'legacy',observer2Id:null},'kedua'),null);
for(const [module,aspect,command,view,data] of [
 ['strength','A2',ST.strengthCommand,ST.strengthView,{...SM.emptyStrengthData(),values:{previousStandard4:80},notes:'Rujukan rekaan',evidence:['https://example.test/proof']}],
 ['management','1.1.1',MG.managementCommand,MG.managementView,{...MM.emptyManagementData(),scores:{a:4,b:4,c:4,d:4},notes:'Rujukan rekaan',evidence:['https://example.test/proof']}],
 ['achievement','5.3.1',A.achievementCommand,A.achievementView,complete('5.3.1')]]){
 const doc=setup(),ad=doc.members[0],writer=doc.members.find(m=>m.teacherId==='leader1'),reviewer=doc.members.find(m=>m.teacherId==='leader0');
 const assign={action:'assign',aspect,year:2026,revision:0,assigneeId:'teacher:leader1',pssIds:['teacher:leader1'],reviewerId:'teacher:leader0'};
 const untouched=structuredClone(doc);assert.throws(()=>command(doc,ad,{...assign,reviewerId:'pyd'}),e=>e.status===400);assert.deepEqual(doc,untouched);assert.throws(()=>command(doc,ad,{...assign,reviewerId:'teacher:leader1'}),e=>e.status===400);
 command(doc,ad,assign);assert.equal(view(doc,ad,2026).records.find(r=>r.aspect===aspect).canRead,true);assert.equal(view(doc,ad,2026).records.find(r=>r.aspect===aspect).canEdit,true);
 const adminCopy=structuredClone(doc);command(adminCopy,ad,{action:'save',aspect,year:2026,revision:1,data,mutationId:crypto.randomUUID()});assert.equal(view(adminCopy,ad,2026).records.find(r=>r.aspect===aspect).canEdit,true);
 command(doc,writer,{action:'save',aspect,year:2026,revision:1,data,mutationId:crypto.randomUUID()});command(doc,writer,{action:'submit',aspect,year:2026,revision:2});
 assert.throws(()=>command(doc,ad,{action:'verify',aspect,year:2026,revision:3}),e=>e.status===403);command(doc,reviewer,{action:'verify',aspect,year:2026,revision:3});assert.equal(view(doc,reviewer,2026).records.find(r=>r.aspect===aspect).canReopen,true);
 doc.teachers.find(t=>t.id==='leader0').position='GAB';assert.equal(view(doc,reviewer,2026).records.find(r=>r.aspect===aspect).canReopen,false);assert.throws(()=>command(doc,reviewer,{action:'reopen',aspect,year:2026,revision:4,feedback:'Semak semula'}),e=>e.status===403);
 // Legacy member IDs remain authorized only when linked to a school leader.
 doc.teachers.find(t=>t.id==='leader0').position='GURU BESAR';assert.equal(D.eligibleReviewAssignee(doc,reviewer.id,2026),true);doc.teachers.find(t=>t.id==='leader0').inactiveFromYear=2026;assert.equal(D.eligibleReviewAssignee(doc,reviewer.id,2026),false);
}
console.log('PASS Admin/pentadbir: six leadership positions, separate observers, same observer/reviewer permitted for other teachers, own-record rejection, legacy assignments, role-bound marks, Admin entry across all three modules, leadership-only review across three modules, alias identity and immediate demotion/inactive revocation. Fictional data only.');

// Unassigned PK1 reads the full school, including all aggregate rows, without gaining mutation rights.
for(const position of ['PK','PK1','PK 1','GPK1','PENOLONG KANAN PENTADBIRAN','PK HEM','PK KOKU','PK PETANG','PK PEND. KHAS']){
 const doc=setup(),pk=doc.members.find(m=>m.teacherId==='leader1');doc.teachers.find(t=>t.id===pk.teacherId).position=position;
 assert.equal(D.session(doc,pk).isSchoolLeader,true,position);assert.equal(D.canMonitorSchool(doc,pk),true,position);
 for(const [aspect,view,command] of [['A3',ST.strengthView,ST.strengthCommand],['1.1.1',MG.managementView,MG.managementCommand],['5.3.1',A.achievementView,A.achievementCommand]]){
  const r=view(doc,pk,2026).records.find(r=>r.aspect===aspect);assert.equal(r.canRead,true);assert.equal(r.canEdit,false);assert.equal(r.canReview,false);
  for(const action of ['save','submit','verify','assign'])assert.throws(()=>command(structuredClone(doc),pk,{action,aspect,year:2026,revision:0}),e=>e.status===403);
 }
 const r=MM.emptyManagementRecord('3.2.2.1',2026);r.data.rows=[{id:'club-other',name:'Other club',memberIds:['teacher:pyd'],status:'draft',data:{scores:{a:4},notes:'',evidence:[]}}];doc.management={2026:{'3.2.2.1':r}};
 const v=MG.managementView(doc,pk,2026).records.find(r=>r.aspect==='3.2.2.1');assert.equal(v.data.rows.length,1);assert.equal(v.data.rows[0].canEdit,false);assert.equal(v.data.rows[0].data.scores.a,4);
 assert.equal(D.getData(doc,pk).teachers.length,doc.teachers.length);assert.equal(D.mayWrite(doc,pk,doc.teachers[0],'pertama',2026),false);
 const teacher=doc.teachers.find(t=>t.id===pk.teacherId);teacher.position='GAB';assert.equal(D.session(doc,pk).isPK1,false);assert.equal(ST.strengthView(doc,pk,2026).records.find(r=>r.aspect==='A3').canRead,false);
 teacher.position=position;pk.active=0;assert.equal(D.isPK1(doc,pk),false);assert.throws(()=>MG.managementView(doc,pk,2026),e=>e.status===403);
}
console.log('PASS all school leaders: whole-school visibility across modules and Standard 4; aggregate rows retained; no unassigned writes/verification; demotion and inactive account revoke access.');
