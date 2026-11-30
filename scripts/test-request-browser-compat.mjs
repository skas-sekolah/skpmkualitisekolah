import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

// Run the real transport with the browser feature that triggered this failure absent.
const source=fs.readFileSync('app/app-client.ts','utf8');
const ast=ts.createSourceFile('app-client.ts',source,ts.ScriptTarget.Latest,true);
const declarations=ast.statements.filter(n=>
 ts.isClassDeclaration(n)&&n.name?.text==='RequestError'||
 ts.isFunctionDeclaration(n)&&n.name?.text==='requestJSON'
).map(n=>n.getText(ast)).join('\n').replaceAll('export ','');
const compiled=ts.transpile(declarations+';this.requestJSON=requestJSON;', {target:ts.ScriptTarget.ES2022});
function harness(fetcher){
 const timers=new Map(),durations=[],calls=[];let id=0;
 const context={AbortController,fetch:async(path,init)=>{calls.push({path,init});return fetcher(path,init);},
  setTimeout:(fn,ms)=>{timers.set(++id,fn);durations.push(ms);return id;},clearTimeout:id=>timers.delete(id)};
 vm.createContext(context);vm.runInContext(compiled,context);
 return {request:context.requestJSON,timers,durations,calls};
}
const ok=value=>({ok:true,status:200,json:async()=>value});
const h=harness(async()=>ok({session:null}));
assert.equal((await h.request('/api/session')).session,null);
assert.equal(h.calls.length,1,'Missing AbortSignal.timeout must not prevent the first fetch');
assert.equal(h.calls[0].init.signal.aborted,false);
assert.deepEqual(h.durations,[25000]);assert.equal(h.timers.size,0);

await h.request('/api/resources',{action:'script-upload'});
assert.equal(h.durations.at(-1),150000);assert.equal(h.timers.size,0);

const offline=harness(async()=>{throw new TypeError('Failed to fetch');});
await assert.rejects(()=>offline.request('/api/session',{action:'login'}),e=>e.status===0&&/pelayan login tidak tersedia/.test(e.message)&&!/Draf/.test(e.message));
assert.equal(offline.timers.size,0);
await assert.rejects(()=>offline.request('/api/data',{action:'save'}),/Draf belum dihantar/);

const timeout=harness((_path,init)=>new Promise((_resolve,reject)=>init.signal.addEventListener('abort',()=>reject(new Error('aborted')))));
const waiting=timeout.request('/api/session',{action:'login'});
[...timeout.timers.values()][0]();
await assert.rejects(()=>waiting,/mengambil masa terlalu lama/);assert.equal(timeout.timers.size,0);

const denied=harness(async()=>({ok:false,status:401,json:async()=>({error:'Kod sekolah, ID atau kata laluan tidak betul.'})}));
await assert.rejects(()=>denied.request('/api/session',{action:'login'}),e=>e.status===401&&/kata laluan tidak betul/.test(e.message));
assert.equal(denied.calls.length,1,'Login errors must not trigger a credential retry');assert.equal(denied.timers.size,0);

let attempt=0;
const refresh=harness(async path=>path==='/api/session'?ok({session:{memberId:'fixture-member'}}):++attempt===1
 ?{ok:false,status:401,json:async()=>({error:'Sesi tamat'})}:ok({saved:true}));
assert.equal((await refresh.request('/api/data',{action:'save'},'fixture-member')).saved,true);
assert.deepEqual(refresh.calls.map(c=>c.path),['/api/data','/api/session','/api/data']);
assert.equal(refresh.calls.at(-1).init.headers['X-S4-Member'],'fixture-member');
assert.equal(refresh.timers.size,0);
console.log('PASS browser transport: no AbortSignal.timeout dependency, bounded requests, timer cleanup, login/network/timeout errors, unchanged offline-draft protection and authenticated retry.');
