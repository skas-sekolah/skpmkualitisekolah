import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const text=fs.readFileSync('migration/backend/index.ts','utf8');
const ast=ts.createSourceFile('index.ts',text,ts.ScriptTarget.Latest,true);
const names=['limitPublicIP','memberRateRequest','requireUser'];
const functions=ast.statements.filter(n=>ts.isFunctionDeclaration(n)&&names.includes(n.name?.text)).map(n=>n.getText(ast)).join('\n');
const code=ts.transpile(functions+';this.api={limitPublicIP,memberRateRequest,requireUser};',{target:ts.ScriptTarget.ES2022});
function harness(){
 const counts=new Map();let loads=0,authCalls=0;
 const scope={
  hash:async x=>'hash:'+x,fail:(message,status)=>{const e=new Error(message);e.status=status;throw e;},
  limit:async(key,max)=>{const n=(counts.get(key)||0)+1;counts.set(key,n);if(n>max){const e=new Error('rate limit');e.status=429;throw e;}},
  db:{auth:{getUser:async token=>{authCalls++;return token.startsWith('fixture-')?{data:{user:{id:token}},error:null}:{data:{user:null},error:true};}}},
  isReadOnlySchoolRequest:()=>true,
  load:async()=>{loads++;return {data:{},revision:1};},
  actor:(_doc,uid)=>({id:uid}),initializePdpc:()=>false,commit:async()=>{}
 };
 vm.createContext(scope);vm.runInContext(code,scope);
 return {...scope.api,counts,stats:()=>({loads,authCalls})};
}
const request=token=>({headers:new Headers({'x-forwarded-for':'192.0.2.10',...(token?{Authorization:'Bearer '+token}:{})})});
const body={path:'/api/data',method:'GET',schoolId:'fixture-school',sid:'a'.repeat(64)};
const h=harness();
for(let start=0;start<1000;start+=300){
 await Promise.all(Array.from({length:Math.min(300,1000-start)},async(_,i)=>{
  const uid='fixture-'+(start+i);
  await h.requireUser(request(uid),body);await h.requireUser(request(uid),body);
 }));
}
assert.equal(h.counts.size,1000);assert.equal(h.stats().loads,2000);
assert([...h.counts].every(([key,n])=>key.startsWith('member:fixture-')&&n===2));
for(let i=2;i<300;i++)await h.requireUser(request('fixture-0'),body);
await assert.rejects(()=>h.requireUser(request('fixture-0'),{...body,expected:'different-body-id'}),e=>e.status===429);
assert.equal((await h.requireUser(request('fixture-999'),body)).uid,'fixture-999','One member must not exhaust another member’s budget');

const invalid=harness();
for(let i=0;i<300;i++)await assert.rejects(()=>invalid.requireUser(request('invalid-token'),body),e=>e.status===401);
await assert.rejects(()=>invalid.requireUser(request('invalid-token'),body),e=>e.status===429);
assert.equal(invalid.stats().loads,0);assert.equal(invalid.counts.size,1);
assert([...invalid.counts.keys()][0].startsWith('ip:'));
const anonymous=harness();
await assert.rejects(()=>anonymous.requireUser(request(),body),e=>e.status===401);
assert.equal(anonymous.stats().authCalls,0);assert.equal(anonymous.stats().loads,0);
for(const action of ['login','register-school','logout'])assert.equal(h.memberRateRequest({...body,path:'/api/session',method:'POST',body:{action}}),false);
assert.equal(h.memberRateRequest({...body,path:'/api/session',method:'GET'}),true);
assert.equal(h.memberRateRequest({...body,path:'/api/session',method:'GET',sid:null}),false);
assert.equal(h.memberRateRequest({...body,path:'/api/session',method:'POST',body:{action:'password'}}),true);
for(const schoolId of ['PPD','SUPERADMIN'])assert.equal(h.memberRateRequest({...body,schoolId}),false);
assert.equal(h.memberRateRequest(body),true);
console.log('PASS member rate policy: 1,000 simulated verified users in groups of 300 share a network without sharing request budgets; limits remain enforced for each verified identity and anonymous/invalid callers. Not a live load test.');
