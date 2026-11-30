import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source=fs.readFileSync('migration/pages/cloud-transport.ts','utf8');
const js=ts.transpile(source.replace('export function installCloudTransport','function installCloudTransport')+'\ninstallCloudTransport();', {target:ts.ScriptTarget.ES2022});
const fixtureTokens={accessToken:'fixture-access',refreshToken:'fixture-refresh',sid:'fixture-session',schoolId:'fixture-school'};
function harness(tokens=null){
 const stored=new Map(tokens?[['standard4-online-session-v1',JSON.stringify(tokens)]]:[]),calls=[];
 const scope={Headers,Response,URL,sessionStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)},
  fetch:async(input,init)=>{
   const body=JSON.parse(init.body);calls.push({input,init,body});
   const result=body.body?.action==='logout'?{ok:true,clearTokens:true}:body.body?.action==='login'?{session:{memberId:'fixture-member'},tokens:fixtureTokens}:{session:{memberId:'fixture-member'},configured:true};
   return new Response(JSON.stringify(result),{status:200});
  }};
 vm.createContext(scope);vm.runInContext(js,scope);
 return {request:scope.fetch,calls,stored};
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
