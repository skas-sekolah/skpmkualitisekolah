// Browser holds only its own short-lived session in sessionStorage. Private
// service keys and operational school documents never enter the public bundle.
const API='https://zuyapvltmvkdgifvhhkj.supabase.co/functions/v1/standard4-api';
const key='standard4-online-session-v1';
type Tokens={accessToken:string;refreshToken:string;sid:string;schoolId:string};
let current:Tokens|null=null;
let ratePause:{scope:string;until:number}|null=null;
try{current=JSON.parse(sessionStorage.getItem(key)||'null');}catch{}
function save(t:Tokens|null){if(t?.sid!==current?.sid||t?.schoolId!==current?.schoolId)ratePause=null;current=t;try{if(t)sessionStorage.setItem(key,JSON.stringify(t));else sessionStorage.removeItem(key);}catch{}}
const scope=()=>current?current.schoolId+':'+current.sid:'';
function pausedResponse(until:number,details:Record<string,unknown>={}){
 const seconds=Math.max(1,Math.ceil((until-Date.now())/1000));
 return new Response(JSON.stringify({...details,error:'Had permintaan sementara dicapai. Cuba semula dalam '+seconds+' saat.',retryAfterSeconds:seconds}),{status:429,headers:{'Content-Type':'application/json','Retry-After':String(seconds)}});
}
let refresh:Promise<Response>|null=null;
async function send(path:string,init:RequestInit={},retry=true):Promise<Response>{
 // No online tokens means there is no session to restore. Render the login
 // immediately instead of sending one database-backed request per visitor.
 if(path==='/api/session'&&(!init.method||init.method==='GET')&&!init.body&&!current)return new Response(JSON.stringify({session:null,configured:true}),{status:200,headers:{'Content-Type':'application/json'}});
 // A rejected request must not trigger another wave from mounted forms or
 // repeated refresh clicks. Do not retry writes or hide a successful response.
 if(path!=='/api/session'&&ratePause?.scope===scope()&&ratePause.until>Date.now())return pausedResponse(ratePause.until);
 const requestScope=scope();
 const headers=new Headers(init.headers);const body=typeof init.body==='string'?JSON.parse(init.body):undefined;
 const r=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json',...(current?{Authorization:'Bearer '+current.accessToken}:{})},body:JSON.stringify({path,method:init.method||'GET',body,expected:headers.get('x-s4-member'),schoolId:current?.schoolId,sid:current?.sid,...(path==='/api/session'&&(!body||body.action==='logout')?{refreshToken:current?.refreshToken}:{})}),cache:'no-store',signal:init.signal});
 const d=await r.clone().json().catch(()=>({})) as {tokens?:Tokens;clearTokens?:boolean;retryAfterSeconds?:number};if(r.ok&&d.tokens)save(d.tokens);if(r.ok&&d.clearTokens)save(null);
 if(r.status===429&&path!=='/api/session'&&current&&requestScope===scope()){const wait=Number(r.headers.get('Retry-After')??d.retryAfterSeconds),seconds=Number.isFinite(wait)&&wait>0?Math.min(600,wait):60;ratePause={scope:requestScope,until:Date.now()+seconds*1000};return pausedResponse(ratePause.until,d);}
 if(r.status===401&&retry&&path!=='/api/session'&&current){if(!refresh)refresh=send('/api/session',{},false).finally(()=>{refresh=null;});const refreshed=await refresh;if(refreshed.ok)return send(path,init,false);}
 if(r.status===401&&path==='/api/session')save(null);return r;
}
export function installCloudTransport(){const native=globalThis.fetch.bind(globalThis);globalThis.fetch=((input:RequestInfo|URL,init?:RequestInit)=>{const path=typeof input==='string'?input:'';return ['/api/ppd','/api/owner','/api/session','/api/data','/api/school','/api/strength','/api/management','/api/resources','/api/achievement'].includes(path)?send(path,init):native(input,init);}) as typeof fetch;}
