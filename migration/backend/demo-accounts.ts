import {fail,audit,schoolLeader,type Row} from './domain.ts';
import {managementCommand} from './management-api.ts';
import {achievementCommand} from './achievement-api.ts';
import {strengthCommand} from './strength-api.ts';
import {aggregateUnit} from './management-model.ts';
export function demoTeachers(d:Row){
 if(d.school.code!=='TRY001'||d.demo?.fictional!==true||d.teachers.length!==55)fail('Fungsi ini hanya untuk 55 guru rekaan TRY001.',403);
 const order=['GURU BESAR','PK','PK HEM','PK KOKU','PK PETANG'];
 return [...d.teachers].sort((a,b)=>{const ai=order.indexOf(a.position),bi=order.indexOf(b.position);return (ai<0?99:ai)-(bi<0?99:bi)||a.name.localeCompare(b.name);});
}
export function demoAccountTarget(d:Row,index:unknown){const teachers=demoTeachers(d);if(!Number.isInteger(index)||Number(index)<0||Number(index)>55)fail('Nombor akaun tidak sah.');if(index===55){const m=d.members.find((x:Row)=>x.username==='gdm'&&x.role==='admin');if(!m)fail('Admin gdm tidak ditemui.');return {memberId:m.id};}return {teacherId:teachers[Number(index)].id,username:'GURU'+String(Number(index)+1).padStart(3,'0'),role:'member'};}
export function assignDemoPPS(d:Row,m:Row){
 const teachers=demoTeachers(d),pool=teachers.filter(t=>!schoolLeader(t.position));
 // The verified platform owner delegates validation to the school's existing
 // Admin; persist the real owner identity in every resulting audit/update.
 const delegate=d.members.find((x:Row)=>x.role==='admin'&&x.active===1);if(!delegate)fail('Admin sekolah aktif diperlukan.',409);
 const beforeAudit=d.audit.length;
 for(let i=pool.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[pool[i],pool[j]]=[pool[j],pool[i]];}
 const jobs=[...Object.values(d.management?.['2026']??{}).filter((r:any)=>['draft','returned'].includes(r.status)&&!aggregateUnit(r.aspect)).map((r:any)=>({module:'management',record:r})),...Object.values(d.achievement?.['2026']??{}).filter((r:any)=>['draft','returned'].includes(r.status)).map((r:any)=>({module:'achievement',record:r}))] as {module:string;record:Row}[];
 if(!jobs.length)fail('Tiada borang draf untuk penugasan PPS.',409);
 const buckets=jobs.map(()=>[] as string[]);pool.forEach((t,i)=>buckets[i%jobs.length].push('teacher:'+t.id));
 jobs.forEach(({module,record:r},i)=>{if(!buckets[i].length)return;const b={action:'assign',year:2026,aspect:r.aspect,revision:r.revision,pssIds:buckets[i],assigneeId:buckets[i][0],reviewerId:null};if(module==='management')managementCommand(d as any,delegate,b);else achievementCommand(d as any,delegate,b);});
 const leaders=teachers.filter(t=>schoolLeader(t.position)&&!/^GURU BESAR/.test(t.position));let strength=0;
 for(const r of Object.values(d.strength?.['2026']??{}) as Row[]){if(!['draft','returned'].includes(r.status))continue;const t=leaders[crypto.getRandomValues(new Uint32Array(1))[0]%leaders.length];strengthCommand(d as any,delegate,{action:'assign',year:2026,aspect:r.aspect,revision:r.revision,assigneeId:'teacher:'+t.id,reviewerId:null});strength++;}
 for(const event of d.audit.slice(beforeAudit))event.actorId=m.id;
 for(const job of jobs){const r=d[job.module]['2026'][job.record.aspect];if(r)r.updatedBy=m.id;}
 for(const r of Object.values(d.strength?.['2026']??{}) as Row[])if(['draft','returned'].includes(r.status))r.updatedBy=m.id;
 audit(d as any,m,'demo_pps_assigned','2026',null,{teachers:pool.length,forms:jobs.length,strength});return {teachers:pool.length,forms:jobs.length,strength};
}
