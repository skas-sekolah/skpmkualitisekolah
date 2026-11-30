// Run only against an isolated deployment containing synthetic LOADTEST schools.
// k6 run -e TARGET_PROJECT_REF=<staging-ref> -e ACCOUNTS_FILE=<private-fixtures.json> scripts/load-test-login.k6.js
// Fixtures: [{schoolCode:"LOADTEST001",username:"fixture001",password:"..."}, ...] (at least 1,000).
// Keep fixture credentials outside the repository. Responses and tokens are never logged.
import http from 'k6/http';
import {check} from 'k6';
import exec from 'k6/execution';
import {SharedArray} from 'k6/data';
import {Rate,Trend} from 'k6/metrics';

const project=__ENV.TARGET_PROJECT_REF;
if(!/^[a-z]{20}$/.test(project||'')||project==='zuyapvltmvkdgifvhhkj')throw Error('An isolated non-production project is required.');
if(!__ENV.ACCOUNTS_FILE)throw Error('Provide a private synthetic account fixture file.');
const accounts=new SharedArray('synthetic-accounts',()=>JSON.parse(open(__ENV.ACCOUNTS_FILE)));
if(accounts.length<1000||accounts.some(a=>!/^LOADTEST[A-Z0-9-]*$/.test(a.schoolCode)||!a.username||!a.password))throw Error('At least 1,000 synthetic LOADTEST accounts are required.');
const success=new Rate('login_success'),loginTime=new Trend('login_duration',true),dashboardTime=new Trend('dashboard_duration',true);
export const options={scenarios:{launch:{executor:'shared-iterations',vus:300,iterations:1000,maxDuration:'3m'}},thresholds:{
 login_success:['rate>0.99'],login_duration:['p(95)<3000'],dashboard_duration:['p(95)<5000'],http_req_failed:['rate<0.01']
}};
const endpoint=`https://${project}.supabase.co/functions/v1/standard4-api`;
function call(body,token){return http.post(endpoint,JSON.stringify(body),{headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},timeout:'25s'});}
export default function(){
 const account=accounts[exec.scenario.iterationInTest];
 const login=call({path:'/api/session',method:'POST',body:{action:'login',...account}});
 loginTime.add(login.timings.duration);
 let data;try{data=login.json();}catch{success.add(false);return;}
 const valid=login.status===200&&data.session?.schoolCode===account.schoolCode&&data.tokens?.accessToken&&data.tokens?.sid&&data.tokens?.schoolId;
 success.add(!!valid);if(!check(login,{'login verified':()=>!!valid}))return;
 const context={schoolId:data.tokens.schoolId,sid:data.tokens.sid,expected:data.session.memberId};
 try{
  const dashboard=call({...context,path:'/api/data',method:'GET'},data.tokens.accessToken);
  dashboardTime.add(dashboard.timings.duration);
  check(dashboard,{'dashboard loaded':r=>r.status===200});
 }finally{
  const logout=call({...context,path:'/api/session',method:'POST',body:{action:'logout'}},data.tokens.accessToken);
  check(logout,{'logout completed':r=>r.status===200});
 }
}
