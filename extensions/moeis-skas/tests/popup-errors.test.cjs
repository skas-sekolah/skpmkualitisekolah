const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
for(const mode of ['auto','strength'])test(mode+' startup failure stays beside the clicked button after refresh',async()=>{
 const nodes=new Map(),node=id=>{if(!nodes.has(id))nodes.set(id,{value:id==='autoSchool'?'BBA8284':id==='autoYear'?'2026':'all',textContent:'',disabled:false});return nodes.get(id);};let refresh;
 const ctx=vm.createContext({document:{getElementById:node},chrome:{tabs:{query:async()=>{throw Error('Sesi tab ujian gagal');}},storage:{session:{get:async()=>({}),set:async()=>{},remove:async()=>{}}}},setInterval:f=>refresh=f,confirm:()=>true});
 vm.runInContext(fs.readFileSync(__dirname+'/../'+(mode==='auto'?'auto-popup.js':'strength-popup.js'),'utf8'),ctx);
 await node(mode==='auto'?'autoStart':'strengthStart').onclick();await refresh();
 assert.match(node(mode==='auto'?'autoProgress':'strengthProgress').textContent,/Sesi tab ujian gagal/);
});
test('Stop sends only serializable executeScript arguments, including an explicit null option',async()=>{
 const nodes=new Map(),node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',dataset:{},removeAttribute(){}});return nodes.get(id);};let args;
 const ctx=vm.createContext({document:{getElementById:node},setInterval:()=>{},chrome:{storage:{session:{get:async()=>({})}},tabs:{query:async()=>[{id:1,url:'https://moeisins.moe.gov.my/'}]},scripting:{executeScript:async request=>{if(request.files)return [];args=request.args;assert.ok(args.every(value=>value!==undefined));return [{result:true}];}}}});
 vm.runInContext(fs.readFileSync(__dirname+'/../auto-popup.js','utf8'),ctx);await node('autoStop').onclick();assert.equal(args[0],'stop');assert.equal(args[1],null);assert.match(node('autoProgress').textContent,/dibatalkan/);
});
