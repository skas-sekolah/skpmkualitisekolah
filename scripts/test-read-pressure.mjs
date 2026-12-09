import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {webcrypto} from 'node:crypto';

const text=fs.readFileSync('app/app-client.ts','utf8');
const ast=ts.createSourceFile('app-client.ts',text,ts.ScriptTarget.Latest,true);
const names=new Set(['SharedRead','OfflineEngine','RequestError','canAccessStandard4','visibleStandard4']);
const source=ast.statements.filter(n=>ts.isClassDeclaration(n)&&names.has(n.name?.text)||ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>names.has(d.name.getText(ast)))).map(n=>n.getText(ast)).join('\n').replaceAll('export ','');
const compiled=ts.transpile(source,{target:ts.ScriptTarget.ES2022});
const validYear=y=>Number.isInteger(y)&&y>=2020&&y<=2100;
const {SharedRead,OfflineEngine}=new Function('crypto','structuredClone','validYear','validManagementYear','validAchievementYear',compiled+';return {SharedRead,OfflineEngine};')(webcrypto,structuredClone,validYear,validYear,validYear);
const gate=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve:v=>resolve(v)};};

let clock=0,count=0;
const shared=new SharedRead(30000,()=>clock),first=gate();
const readers=Array.from({length:400},()=>shared.read('2026',async()=>{count++;return first.promise;}));
await Promise.resolve();assert.equal(count,1,'400 identical reads must make one request');
first.resolve({folder:'fixture-folder'});const values=await Promise.all(readers);
values[0].folder='mutated';assert.equal(values[1].folder,'fixture-folder');
assert.equal((await shared.read('2026',async()=>{count++;return {};})).folder,'fixture-folder');assert.equal(count,1);
clock=30001;await shared.read('2026',async()=>{count++;return {folder:'fresh'};});assert.equal(count,2);
await shared.read('2025',async()=>{count++;return {};});assert.equal(count,3,'Years must have different cache entries');

const older=gate(),newer=gate();shared.clear();
const oldRead=shared.read('2026',()=>older.promise);await Promise.resolve();shared.clear();
const newRead=shared.read('2026',()=>newer.promise);await Promise.resolve();
newer.resolve({folder:'new'});await newRead;older.resolve({folder:'old'});await oldRead;
assert.equal((await shared.read('2026',async()=>({folder:'wrong'}))).folder,'new','An old request must not repopulate an invalidated cache');
shared.clear();let failures=0;await assert.rejects(()=>shared.read('2026',async()=>{failures++;throw Error('fixture outage');}),/outage/);
assert.equal(await shared.read('2026',async()=>{failures++;return 'recovered';}),'recovered');assert.equal(failures,2);

const session=id=>({memberId:id,schoolId:'school-'+id,schoolCode:'FIXTURE',isAdmin:true});
let settingsRevision=1;const calls=[];
const makeEngine=id=>{
 const s=session(id);
 return new OfflineEngine(s,()=>true,async(path,body,expected)=>{
  calls.push({id,path,action:body?.action,year:body?.year,expected});
  await Promise.resolve();
  if(path==='/api/data')return {session:s,teachers:[],assessments:[]};
  if(path==='/api/resources')return {settings:{rootFolder:id,revision:settingsRevision}};
  return {sessionId:id,year:2026,records:[]};
 },async()=>{});
};
const engine=makeEngine('member-a');
await Promise.all([engine.load(),engine.strengthCall({action:'load',year:2026}),engine.managementCall({action:'load',year:2026}),engine.achievementCall({action:'load',year:2026})]);
assert.equal(calls.filter(c=>c.path==='/api/data').length,1,'Concurrent module startup must load the school once');
await engine.load();assert.equal(calls.filter(c=>c.path==='/api/data').length,2,'A later explicit reload must still read the server');
const settings=await Promise.all(Array.from({length:400},()=>engine.evidenceSettings(2026)));
assert.equal(calls.filter(c=>c.path==='/api/resources').length,1,'400 mounted evidence fields share one settings request');
settings[0].rootFolder='mutated';assert.equal(settings[1].rootFolder,'member-a');
await engine.resourcesCall({action:'load',year:2026});assert.equal(calls.filter(c=>c.path==='/api/resources').length,2,'Admin refresh bypasses the evidence-only cache');
settingsRevision=2;await engine.resourcesCall({action:'settings',year:2026});
assert.equal((await engine.evidenceSettings(2026)).revision,2,'Changing settings invalidates evidence data immediately');
const second=makeEngine('member-b');assert.equal((await second.evidenceSettings(2026)).rootFolder,'member-b','Account caches must be isolated');
assert(calls.every(c=>c.expected===c.id),'All reads and writes retain the expected member identity');
engine.lock();const before=calls.length;await engine.evidenceSettings(2026);assert.equal(calls.length,before+1,'Locking clears cached evidence settings');

// Every EvidenceInput uses the shared path, including the upload fallback.
const evidence=fs.readFileSync('app/evidence-ui.tsx','utf8');
assert(!evidence.includes("resourcesAPI({action:'load',year})"));assert(evidence.includes('evidenceSettings(year)'));
console.log('PASS read pressure: 400 evidence fields share one request, module startup shares the school read, explicit reloads remain fresh, failures recover, settings mutations invalidate, old reads cannot poison new data, and accounts/years/responses stay isolated.');
