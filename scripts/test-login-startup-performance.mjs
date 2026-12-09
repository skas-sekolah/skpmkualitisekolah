import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source=fs.readFileSync('migration/pages/cloud-transport.ts','utf8');
const js=ts.transpile(source.replace('export function installCloudTransport','function installCloudTransport')+'\ninstallCloudTransport();', {target:ts.ScriptTarget.ES2022});
const fixtureTokens={accessToken:'fixture-access',refreshToken:'fixture-refresh',sid:'fixture-session',schoolId:'fixture-school'};
function harness(tokens=null,respond){
 let time=0;
 const stored=new Map(tokens?[['standard4-online-session-v1',JSON.stringify(tokens)]]:[]),calls=[];
 const scope={Date:{now:()=>time},Headers,Response,URL,sessionStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)},
  fetch:async(input,init)=>{
   const body=JSON.parse(init.body);calls.push({input,init,body});
   if(respond){const response=respond(body);if(response)return response;}
   const result=body.body?.action==='logout'?{ok:true,clearTokens:true}:body.body?.action==='login'?{session:{memberId:'fixture-member'},tokens:fixtureTokens}:{session:{memberId:'fixture-member'},configured:true};
   return new Response(JSON.stringify(result),{status:200});
  }};
 vm.createContext(scope);vm.runInContext(js,scope);
 return {request:scope.fetch,calls,stored,advance:ms=>{time+=ms;}};
}

// 300 simultaneous fresh visits, each with its own browser session storage.
const visitors=Array.from({length:300},()=>harness());
const start=performance.now();
const responses=await Promise.all(visitors.map(v=>v.request('/api/session',{method:'GET'}).then(r=>r.json())));
assert(responses.every(r=>r.session===null&&r.configured===true));
assert.equal(visitors.reduce((n,v)=>n+v.calls.length,0),0,'Fresh visits must not contact the login server');
console.log(`PASS 300 fresh startup simulations: 0 server requests (${Math.round(performance.now()-start)} ms locally; not a live authentication capacity test).`);

const signed=visitors[0];
await signed.request('/api/session',{method:'POST',body:JSON.stringify({action:'login',schoolCode:'FIXTURE',username:'fixture'})});
assert.equal(signed.calls.length,1,'Credential login always reaches the server');
assert.equal(signed.calls[0].body.body.action,'login');
await signed.request('/api/session',{method:'GET'});
assert.equal(signed.calls.length,2,'Existing tokens must be verified by the server');
assert.equal(signed.calls[1].init.headers.Authorization,'Bearer fixture-access');
await signed.request('/api/session',{method:'POST',body:JSON.stringify({action:'logout'})});
await signed.request('/api/session',{method:'GET'});
assert.equal(signed.calls.length,3,'Logout clears tokens; only the following empty-session check is local');
const restored=harness(fixtureTokens);
await restored.request('/api/session',{method:'GET'});assert.equal(restored.calls.length,1);

let limited=true;
const throttled=harness(fixtureTokens,body=>body.path==='/api/data'&&limited?new Response(JSON.stringify({error:'Terlalu banyak percubaan.'}),{status:429,headers:{'Retry-After':'120'}}):null);
const firstLimit=await throttled.request('/api/data');assert.equal(firstLimit.status,429);assert.equal((await firstLimit.json()).retryAfterSeconds,120);
for(let i=0;i<300;i++)assert.equal((await throttled.request('/api/strength',{method:'POST',body:JSON.stringify({action:'load',year:2026})})).status,429);
assert.equal(throttled.calls.length,1,'A 429 must pause new module requests instead of repeatedly hitting the server');
throttled.advance(30000);assert.equal((await (await throttled.request('/api/data')).json()).retryAfterSeconds,90);
throttled.advance(90001);limited=false;assert.equal((await throttled.request('/api/data')).status,200);assert.equal(throttled.calls.length,2,'Normal requests resume after cooldown without an automatic write retry');
const outage=harness(fixtureTokens,body=>body.path==='/api/data'?new Response('{}',{status:429}):null);
assert.equal((await (await outage.request('/api/data')).json()).retryAfterSeconds,60);
await outage.request('/api/session',{method:'POST',body:JSON.stringify({action:'logout'})});
await outage.request('/api/session',{method:'POST',body:JSON.stringify({action:'login'})});
assert.equal((await outage.request('/api/strength',{method:'POST',body:JSON.stringify({action:'load',year:2026})})).status,200,'A logged-out account cannot leave another session throttled');
let oldReply;
const late=harness(fixtureTokens,body=>body.path==='/api/data'?new Promise(resolve=>{oldReply=resolve;}):null);
const oldRequest=late.request('/api/data');
await late.request('/api/session',{method:'POST',body:JSON.stringify({action:'logout'})});
oldReply(new Response('{}',{status:429}));await oldRequest;
await late.request('/api/session',{method:'POST',body:JSON.stringify({action:'login'})});
assert.equal((await late.request('/api/strength',{method:'POST',body:JSON.stringify({action:'load',year:2026})})).status,200,'A late response from a logged-out session cannot throttle the next login');
console.log('PASS 429 cooldown: one rejected read prevents 300 further network calls, Retry-After is respected, errors remain 429, session recovery is available, and writes are never retried automatically.');

const backend=fs.readFileSync('migration/backend/index.ts','utf8');
const ast=ts.createSourceFile('index.ts',backend,ts.ScriptTarget.Latest,true);
const auth=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='auth');
const compiled=ts.transpile(auth.getText(ast)+';this.auth=auth;', {target:ts.ScriptTarget.ES2022});
for(const [status,expected,match] of [[429,429,/banyak permintaan/],[503,503,/belum dapat dihubungi/],[401,401,/kata laluan tidak betul/]]){
 const scope={url:'https://fixture.invalid',anon:'fixture-public',AbortSignal,
  fetch:async()=>({status,ok:false}),fail:(message,status)=>{const e=new Error(message);e.status=status;throw e;}};
 vm.createContext(scope);vm.runInContext(compiled,scope);
 await assert.rejects(()=>scope.auth('token?grant_type=password',{}),e=>e.status===expected&&match.test(e.message));
}
console.log('PASS login transport: real sign-in, restored sessions and logout still reach the server; upstream traffic limits and outages retain their correct status.');
