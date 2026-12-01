import {managementPending,achievementPending,strengthPending} from './app-client';
import {ASPECTS,type StrengthBundle} from '../migration/backend/strength-model';
import {MANAGEMENT_GROUPS,MANAGEMENT_UNITS,type ManagementRecord} from '../migration/backend/management-model';
import {ACHIEVEMENT_ITEMS,type AchievementRecord} from '../migration/backend/achievement-model';
import {rosterActive,rubric,stages} from './scoring';
import type {AppData} from './app-types';
type ProgressRecord={canRead?:boolean;hasEntry?:boolean;status:string;data:unknown;pending?:boolean;complete?:boolean};
type ProgressItem={id:string;target:string;title:string;rows:ProgressRecord[];pending:boolean};
// Assignment metadata alone is not score entry. A numeric score of zero is.
export function hasEntry(value:unknown):boolean{if(value===null||value===undefined||value==='')return false;if(typeof value==='number')return true;if(typeof value==='boolean')return value;if(typeof value==='string')return value.trim().length>0;if(Array.isArray(value))return value.some(hasEntry);return typeof value==='object'&&Object.entries(value).some(([key,v])=>key==='applicable'?v===false:!['mode','name','id'].includes(key)&&hasEntry(v));}
export function progressCounts(rows:ProgressRecord[],pending=false){
 const done=rows.filter(r=>!pending&&!r.pending&&r.complete!==false&&['submitted','verified'].includes(r.status)).length;
 const verified=rows.filter(r=>!pending&&!r.pending&&r.complete!==false&&r.status==='verified').length;
 return {done,verified,total:rows.length,percent:rows.length?Math.round(done/rows.length*1000)/10:null};
}
export function progressState(rows:ProgressRecord[],pending=false){
 if(!rows.length)return 'empty';
 const count=progressCounts(rows,pending);
 if(count.verified===count.total)return 'verified';
 if(count.done===count.total)return 'submitted';
 if(pending||rows.some(r=>r.pending||r.status!=='draft'||(r.hasEntry??hasEntry(r.data))))return 'draft';
 return 'empty';
}
export const progressLabels={empty:'Belum diisi',draft:'Draf / sedang diisi',submitted:'Dihantar',verified:'Disahkan'};
export function dashboardRecords<T extends {canRead?:boolean}>(records:T[],schoolWide:boolean){return schoolWide?records:records.filter(r=>r.canRead);}
export function managementProgressRows(record:ManagementRecord,pending=false):ProgressRecord[]{
 if(['unit-actions','units'].includes(record.data.mode??'')&&record.data.rows?.length){
  return record.data.rows.map(row=>({canRead:record.canRead,status:row.status??(record.data.mode==='units'?record.status:'draft'),data:row.data??{percent:row.percent,notes:row.notes,url:row.url},pending}));
 }
 return [{...record,pending}];
}
export function standard4Progress(data:AppData,year:number):ProgressRecord[]{
 const teachers=data.teachers.filter(t=>rosterActive(t,year));
 return teachers.flatMap(t=>stages.map(stage=>{
  const record=data.assessments.filter(a=>a.teacherId===t.id&&a.year===year&&a.stage===stage&&(!data.pdpc?.epoch||a.epoch===data.pdpc.epoch)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0];
  const expected=rubric[t.type].groups.reduce((n,g)=>n+g.items.length,0);
  return {status:record?.status??'draft',canRead:true,data:record?{scores:record.scores,notes:record.notes,evidence:record.evidence}:{},pending:record?.localPending,
   complete:!!record&&record.scores.length===expected&&record.scores.every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=4)};
 }));
}
export function progressPercent(value:number|null){return value===null?'—':value.toLocaleString('ms-MY',{maximumFractionDigits:1})+'%';}
const completionStyles=`.progress-summary .progress-section-total{display:flex;flex-direction:column;align-items:flex-end;gap:4px;padding:10px 0;text-align:right}.progress-section-total strong{font-size:20px;color:#303e61}.progress-section-total small{font-size:14px;color:#526176}.progress-summary .progress-tile{min-height:126px;gap:6px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:14px 10px}.progress-summary .progress-tile-percent{font-size:18px;font-weight:700}.progress-summary .progress-tile small{line-height:1.35}.progress-summary .completion-note{font-size:14px;line-height:1.6;color:#526176;margin:0 0 18px}.progress-summary .progress-tile:focus-visible{outline:3px solid #359c8c;outline-offset:3px}.progress-summary .progress-tile:not(:disabled):hover{box-shadow:inset 0 0 0 2px currentColor}.progress-summary .progress-section header{flex-wrap:wrap;gap:10px}.progress-summary .progress-section header h3{flex-shrink:0}@media(max-width:600px){.progress-summary .progress-section-total strong{font-size:18px}.progress-summary .progress-section-total small{font-size:13px}.progress-summary .progress-tile{min-height:132px}}`;
export default function ProgressSummary({moduleData,moduleError='',year,strength,onOpen,schoolWide=false,canStandard4=false,onStandard4,standard4Data=null}:{moduleData:{management:ManagementRecord[];achievement:AchievementRecord[]}|null;moduleError?:string;schoolWide?:boolean;canStandard4?:boolean;onStandard4?:()=>void;standard4Data?:AppData|null;year:number;strength:StrengthBundle;onOpen:(module:'strength'|'management'|'achievement',standard?:string)=>void}){
 const pendingStrength=strengthPending().filter(p=>p.year===year),pendingManagement=managementPending().filter(p=>p.year===year),pendingAchievement=achievementPending().filter(p=>p.year===year);
 const sections=[{id:'strength' as const,title:'Kekuatan Kami',items:ASPECTS.map(a=>({id:a.id,target:a.id,title:a.name,rows:dashboardRecords(strength.records,schoolWide).filter(r=>r.aspect===a.id).map(r=>({...r,pending:pendingStrength.some(p=>p.aspect===a.id)})),pending:pendingStrength.some(p=>p.aspect===a.id)}))},...(moduleData?[{id:'management' as const,title:'Pengurusan Kami',items:schoolWide?MANAGEMENT_GROUPS.map(g=>({id:g.id,target:g.id,title:g.name,rows:moduleData.management.filter(r=>MANAGEMENT_UNITS.find(u=>u.id===r.aspect)?.group===g.id).flatMap(r=>managementProgressRows(r,pendingManagement.some(p=>p.aspect===r.aspect))),pending:false})):dashboardRecords(moduleData.management,false).flatMap<ProgressItem>(r=>r.data.mode==='unit-actions'?(r.data.rows??[]).map(row=>({id:r.aspect+' · '+row.name,target:r.aspect,title:MANAGEMENT_UNITS.find(u=>u.id===r.aspect)!.name+' · '+row.name,rows:[{canRead:true,status:row.status??'draft',data:row.data,pending:pendingManagement.some(p=>p.aspect===r.aspect)}],pending:pendingManagement.some(p=>p.aspect===r.aspect)})):[{id:r.aspect,target:r.aspect,title:MANAGEMENT_UNITS.find(u=>u.id===r.aspect)!.name,rows:managementProgressRows(r,pendingManagement.some(p=>p.aspect===r.aspect)),pending:pendingManagement.some(p=>p.aspect===r.aspect)}])},{id:'achievement' as const,title:'Pencapaian Kami',items:ACHIEVEMENT_ITEMS.map(a=>({id:a.id,target:a.id,title:a.name,rows:dashboardRecords(moduleData.achievement,schoolWide).filter(r=>r.aspect===a.id).map(r=>({...r,pending:pendingAchievement.some(p=>p.aspect===a.id)})),pending:pendingAchievement.some(p=>p.aspect===a.id)}))}]:[])].map(section=>({...section,items:section.items.filter(item=>schoolWide||item.rows.length>0)})).filter(section=>section.items.length>0);
 const pdpc=standard4Data?progressCounts(standard4Progress(standard4Data,year)):null;
 return <section className="progress-summary"><style>{completionStyles}</style><h2>{schoolWide?'Status pengisian sekolah':'Status tugasan anda'}</h2><p className="completion-note">Siap = tugasan dihantar atau disahkan ÷ jumlah tugasan. Draf dan perubahan yang belum diselaraskan belum dikira siap. Ini peratus kemajuan tugasan, bukan markah penilaian.</p><div className="progress-legend">{Object.entries(progressLabels).map(([state,label])=><span key={state}><i className={'progress-dot progress-'+state}/>{label}</span>)}</div>{moduleError&&<p role="status">{moduleError}</p>}{!moduleData&&!moduleError&&<p>Memuatkan ringkasan Pengurusan dan Pencapaian…</p>}{sections.map(section=>{
  const total=progressCounts(section.items.flatMap(item=>item.rows));
  return <section key={section.id} className="progress-section" aria-label={'Kemajuan '+section.title}><header><h3>{section.title}</h3><span className="progress-section-total"><strong>{progressPercent(total.percent)} siap</strong><small>{total.done} / {total.total} tugasan · {total.verified} disahkan</small></span></header><div className="progress-tiles">{section.items.map(item=>{
   const state=progressState(item.rows,item.pending),count=progressCounts(item.rows),allowed=item.rows.some(r=>r.canRead);
   return <button disabled={!allowed} key={item.id} data-progress-module={section.id} data-progress-standard={item.target} className={'progress-tile progress-'+state} title={item.title+' · '+progressPercent(count.percent)+' siap'} aria-label={item.id+' '+item.title+': '+progressPercent(count.percent)+' siap · '+progressLabels[state]} onClick={()=>onOpen(section.id,item.target)}><b>{item.id}</b><span className="progress-tile-percent">{progressPercent(count.percent)} siap</span><small>{count.done} / {count.total} tugasan</small><small>{progressLabels[state]}</small></button>;
  })}</div></section>;
 })}{canStandard4&&onStandard4&&<section className="progress-section" aria-label="Kemajuan Standard 4"><header><h3>Standard 4 · PdPc</h3><span className="progress-section-total"><strong>{progressPercent(pdpc?.percent??null)} siap</strong><small>{pdpc?`${pdpc.done} / ${pdpc.total} penilaian · ${pdpc.verified} disahkan`:'Memuatkan penilaian…'}</small></span></header><div className="progress-tiles"><button data-progress-module="standard4" data-progress-standard="4" className={'progress-tile progress-'+(standard4Data?progressState(standard4Progress(standard4Data,year)):'empty')} onClick={onStandard4} aria-label={'Standard 4: '+progressPercent(pdpc?.percent??null)+' siap'}><b>4</b><span className="progress-tile-percent">{progressPercent(pdpc?.percent??null)} siap</span><small>Kendiri · Pencerapan 1 · Pencerapan 2</small><small>{pdpc?`${pdpc.done} / ${pdpc.total} penilaian`:'Memuatkan penilaian…'}</small></button></div></section>}{!schoolWide&&moduleData&&!sections.length&&!canStandard4&&<p>Tiada tugasan ditetapkan untuk tahun ini.</p>}</section>;
}
