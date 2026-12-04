import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import * as fixtures from './achievement-fixtures.mjs';

async function run(){
 const M=await import(fixtures.management),A=await import(fixtures.model),S=await import(fixtures.strength),scoring=await import(fixtures.scoring);
 let source="import React from 'react';\n"+fs.readFileSync('app/progress-summary.tsx','utf8');
 source=source.replace(/import \{managementPending[^\n]+from '.\/app-client';/,'const managementPending=()=>[],achievementPending=()=>[],strengthPending=()=>[];');
 for(const [from,to] of Object.entries({'react':import.meta.resolve('react'),'../migration/backend/strength-model':fixtures.strength,'../migration/backend/management-model':fixtures.management,'../migration/backend/achievement-model':fixtures.model,'./scoring':fixtures.scoring}))source=source.replaceAll("'"+from+"'",JSON.stringify(to));
 const compiled=ts.transpileModule(source,{fileName:'progress-summary.tsx',compilerOptions:{jsx:ts.JsxEmit.React,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const P=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
 const row=(status,extra={})=>({status,data:{},...extra});
 assert.deepEqual(P.progressCounts([row('submitted'),row('verified'),row('draft'),row('returned'),row('verified',{pending:true}),row('submitted',{complete:false})]),{done:2,verified:1,total:6,percent:33.3});
 assert.equal(P.progressCounts([]).percent,null);assert.equal(P.progressCounts([row('verified')],true).done,0);
 const management=M.MANAGEMENT_UNITS.map(u=>({...M.emptyManagementRecord(u.id,2026),canRead:true}));
 const clubs=management.find(r=>r.aspect==='3.2.2.1');clubs.data={...clubs.data,mode:'unit-actions',rows:[{id:'c1',name:'Fixture Club 1',status:'submitted',data:{scores:{a:0}}},{id:'c2',name:'Fixture Club 2',status:'draft',data:{scores:{a:4}}}]};
 const flattened=P.managementProgressRows(clubs);assert.equal(flattened.length,2);assert.equal(P.progressCounts(flattened).percent,50);assert.equal(P.progressCounts(P.managementProgressRows(clubs,true)).done,0);
 const hem=management.filter(r=>M.MANAGEMENT_UNITS.find(u=>u.id===r.aspect).group==='3.3');hem[0].status='submitted';hem[1].status='verified';
 const strength=S.ASPECTS.map((a,i)=>({...S.emptyStrengthRecord(a.id,2026),canRead:true,status:i===0?'verified':i===2?'submitted':'draft'}));
 const achievement=A.ACHIEVEMENT_ITEMS.map((a,i)=>({...A.emptyAchievementRecord(a.id,2026),canRead:true,status:i===0?'verified':'draft'}));
 const data={teachers:[{id:'p',name:'Fixture Primary',type:'perdana'},{id:'k',name:'Fixture Special',type:'khas'},{id:'old',name:'Inactive',type:'perdana',inactiveFromYear:2026}],assessments:[],pdpc:{epoch:'current'}};
 const assessment=(teacher,stage,status,extra={})=>({id:teacher+stage,teacherId:teacher,year:2026,stage,status,epoch:'current',scores:Array(scoring.rubric[teacher==='k'?'khas':'perdana'].groups.reduce((n,g)=>n+g.items.length,0)).fill(0),updatedAt:'2026-12-01T00:00:00Z',...extra});
 data.assessments=[assessment('p','kendiri','submitted'),assessment('p','pertama','verified'),assessment('p','kedua','draft'),assessment('k','kendiri','verified',{scores:[4]}),assessment('k','pertama','submitted',{localPending:true}),assessment('k','kedua','verified'),assessment('p','kendiri','draft',{updatedAt:'2026-01-01T00:00:00Z'}),assessment('p','pertama','draft',{epoch:'archived',updatedAt:'2027-01-01T00:00:00Z'}),assessment('old','kendiri','submitted'),assessment('p','kedua','verified',{year:2025})];
 const before=JSON.stringify(data);const four=P.progressCounts(P.standard4Progress(data,2026));assert.deepEqual(four,{done:3,verified:2,total:6,percent:50});assert.equal(JSON.stringify(data),before,'Calculation must not mutate assessment order or scores');
 const clicked=[],props={moduleData:{management,achievement},year:2026,strength:{records:strength},schoolWide:true,canStandard4:true,standard4Data:data,onOpen:(...args)=>clicked.push(args),onStandard4:()=>clicked.push(['standard4','4'])};
 const element=P.default(props);
 const elements=[];function visit(node){if(!node||typeof node!=='object')return;if(Array.isArray(node)){node.forEach(visit);return;}elements.push(node);visit(node.props?.children);}visit(element);
 const button=(module,id)=>elements.find(e=>e.type==='button'&&e.props['data-progress-module']===module&&e.props['data-progress-standard']===id);
 button('management','3.3').props.onClick();button('strength','A3').props.onClick();button('achievement',A.ACHIEVEMENT_ITEMS[0].id).props.onClick();button('standard4','4').props.onClick();
 assert.deepEqual(clicked,[['management','3.3'],['strength','A3'],['achievement',A.ACHIEVEMENT_ITEMS[0].id],['standard4','4']]);
 const html=renderToStaticMarkup(element);
 const compact=renderToStaticMarkup(P.default({...props,compact:true}));
 assert(!compact.includes('data-progress-standard='),'Dashboard must not render individual aspect/unit/teacher tiles');
 for(const schoolWide of [true,false]){const overview=renderToStaticMarkup(P.default({...props,compact:true,schoolWide}));for(const title of ['Status pengisian sekolah','Status tugasan anda','Buka halaman Status Pengisian'])assert(!overview.includes(title),'Dashboard must not restore the removed status heading or its link: '+title);}
 assert(html.includes('Status pengisian sekolah'),'Detailed status page retains its own heading');
 for(const label of ['Kekuatan Kami','Pengurusan Kami','Pencapaian Kami','Standard 4','3 / 6 penilaian'])assert(compact.includes(label),label);
 const compactActions=[],compactElements=[];
 const compactElement=P.default({...props,compact:true,onOpen:(...v)=>compactActions.push(v),onStandard4:()=>compactActions.push(['standard4'])});
 function compactVisit(n){if(!n||typeof n!=='object')return;if(Array.isArray(n)){n.forEach(compactVisit);return;}compactElements.push(n);compactVisit(n.props?.children);}compactVisit(compactElement);
 for(const id of ['strength','management','achievement','standard4'])compactElements.find(n=>n.type==='button'&&n.props['data-progress-overview']===id).props.onClick();
 assert.deepEqual(compactActions,[['strength'],['management'],['achievement'],['standard4']],'All four compact module cards must navigate');

 assert(html.includes('data-progress-standard="A3"'),'Status Pengisian retains detailed aspects');
 for(const label of ['Kemajuan Kekuatan Kami','Kemajuan Pengurusan Kami','Kemajuan Pencapaian Kami','Kemajuan Standard 4','50%','3 / 6 penilaian'])assert(html.includes(label),label);
 const managementSection=elements.find(e=>e.type==='section'&&e.props['aria-label']==='Kemajuan Pengurusan Kami');
 assert(!JSON.stringify(managementSection).includes('data-progress-standard":"4"'),'Standard 4 must not be included in management’s denominator');
 assert(!renderToStaticMarkup(P.default({...props,canStandard4:false})).includes('aria-label="Kemajuan Standard 4"'));
 const notMine={...props,schoolWide:false,moduleData:{management:management.map(r=>({...r,canRead:r.aspect==='3.3.1.1'})),achievement:[]},strength:{records:strength.map(r=>({...r,canRead:r.aspect==='A3'}))},canStandard4:false};
 const restricted=renderToStaticMarkup(P.default(notMine));assert(!restricted.includes('data-progress-standard="A1"'));assert(!restricted.includes('data-progress-standard="3.2.2.1"'));
 assert(html.includes('bukan markah penilaian'));

 // Exercise the real portal callback and its guarded navigation, not a copied route map.
 const portalText=fs.readFileSync('app/skas-portal.tsx','utf8'),portal=ts.createSourceFile('portal.tsx',portalText,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 let navigation;const summaries=[],modules=[];
 function walk(n){if(ts.isVariableDeclaration(n)&&n.name.getText(portal)==='navigate')navigation=n.initializer;if(ts.isJsxSelfClosingElement(n)){const name=n.tagName.getText(portal);if(name==='ProgressSummary')summaries.push(n);if(name==='ManagementModule')modules.push(n);}ts.forEachChild(n,walk);}walk(portal);
 assert.equal(summaries.length,2,'Dashboard compact totals and Status Pengisian detail are both required');assert.equal(summaries.filter(n=>n.attributes.properties.some(p=>p.name?.getText(portal)==='compact')).length,1,'Only dashboard uses the four-module compact overview');
 const expression=s=>ts.transpile('const result='+s+';',{target:ts.ScriptTarget.ES2022}).replace('const result =','return');
 for(const summary of summaries){const callback=summary.attributes.properties.find(p=>p.name?.getText(portal)==='onOpen').initializer.expression;const calls=[];const handler=new Function('navigate',expression(callback.getText(portal)))((...args)=>calls.push(args));handler('management','3.3');assert.deepEqual(calls,[['management',undefined,'3.3']]);handler('strength','A3');assert.deepEqual(calls.at(-1),['strength','A3']);}
 const changes=[],context={standard4Allowed:true,uploadsActive:()=>false,dirty:false,window:{confirm:()=>false},session:{isAdmin:true},nav:[],records:[],setError:()=>{},setDirty:()=>{},setMobileOpen:()=>{},setPage:v=>changes.push(['page',v]),setManagementTarget:v=>changes.push(['management',v]),setAchievementTarget:v=>changes.push(['achievement',v]),setTaskModule:()=>{},setTaskTarget:()=>{},setAspect:v=>changes.push(['aspect',v]),setNotice:()=>{}};
 const makeNav=ctx=>new Function(...Object.keys(ctx),expression(navigation.getText(portal)))(...Object.values(ctx));
 makeNav(context)('management',undefined,'3.3');assert.deepEqual(changes,[['page','management'],['management','3.3']]);changes.length=0;makeNav({...context,dirty:true})('management',undefined,'3.3');assert.equal(changes.length,0,'Unsaved changes must still block navigation when declined');
 makeNav({...context,standard4Allowed:false})('standard4');assert.equal(changes.length,0,'Standard 4 privacy guard remains enforced');

 const ppsButtons=[];function findPps(n){if(ts.isJsxElement(n)&&n.openingElement.tagName.getText(portal)==='button'&&n.children.some(c=>ts.isJsxText(c)&&c.text.includes('Lihat senarai PPS')))ppsButtons.push(n);ts.forEachChild(n,findPps);}findPps(portal);assert.equal(ppsButtons.length,1);
 const ppsAction=ppsButtons[0].openingElement.attributes.properties.find(p=>p.name?.getText(portal)==='onClick').initializer.expression;
 const taskChanges=[],taskContext={...context,setPage:v=>taskChanges.push(['page',v]),setTaskModule:v=>taskChanges.push(['tab',v]),setTaskTarget:()=>{},setShowIncompletePps:v=>taskChanges.push(['incomplete',v])};
 const clickPps=ctx=>new Function('navigate','setShowIncompletePps',expression(ppsAction.getText(portal)))(makeNav(ctx),ctx.setShowIncompletePps);
 clickPps(taskContext)();assert.deepEqual(taskChanges,[['page','tasks'],['tab','pss'],['incomplete',true]],'PPS alert must open the actual PPS board rather than My Tasks');
 taskChanges.length=0;clickPps({...taskContext,dirty:true})();assert.deepEqual(taskChanges,[],'Cancelled navigation must not change PPS filters or tab');
 assert(!portalText.includes('Ruang kerja sekolah'));assert(!portalText.includes('TIGA BAHAGIAN INSTRUMEN'),'The duplicate lower dashboard module cards are removed');
 const ppsSource=fs.readFileSync('app/pps-board.tsx','utf8'),ppsAst=ts.createSourceFile('pps.tsx',ppsSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let visible;
 function ppsWalk(n){if(ts.isVariableDeclaration(n)&&n.name.getText(ppsAst)==='visible')visible=n.initializer;ts.forEachChild(n,ppsWalk);}ppsWalk(ppsAst);
 const pick=new Function('rows','subjectStandard','group','onlyIncomplete','gapAspects','query','members','people',expression(visible.getText(ppsAst)));
 const ppsRows=[{module:'management',aspect:'1.1.1',title:'School direction',pssIds:[]},{module:'management',aspect:'3.3.1.1',title:'HEM tasks',pssIds:[]},{module:'achievement',aspect:'5.1.1',title:'Achievement',pssIds:[]}];
 assert.deepEqual(pick(ppsRows,M.subjectStandard,'all',true,new Set(['3.3.1.1']),'',r=>r.pssIds,[]).map(r=>r.aspect),['3.3.1.1']);
 assert.equal(pick(ppsRows,M.subjectStandard,'all',false,new Set(),' ',r=>r.pssIds,[]).length,3,'All-standard PPS view must show tasks across modules');
 const module=modules.find(n=>n.attributes.properties.some(p=>p.name?.getText(portal)==='initialGroup'));
 const view=module.attributes.properties.find(p=>p.name?.getText(portal)==='initialView').initializer.expression;
 assert.equal(new Function('page','managementTarget',expression(view.getText(portal)))('management','3.3'),'form','Group links must open forms instead of the generic management overview');
 const managementText=fs.readFileSync('app/management-ui.tsx','utf8'),managementAst=ts.createSourceFile('management.tsx',managementText,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 let selectedInit;function find(n){if(ts.isVariableDeclaration(n)&&ts.isArrayBindingPattern(n.name)&&n.name.elements[0]?.getText(managementAst)==='selected')selectedInit=n.initializer.arguments[0];ts.forEachChild(n,find);}find(managementAst);
 const first=new Function('initialAspect','initialGroup','MANAGEMENT_UNITS',expression(selectedInit.getText(managementAst)))(undefined,'3.3',M.MANAGEMENT_UNITS);assert.equal(first,'3.3.1.1');
 if(process.argv.includes('--preview')){
  const theme=fs.readFileSync('app/portal-theme.ts','utf8').match(/`([\s\S]*)`/)?.[1]??'';
  fs.writeFileSync('/tmp/skas-dashboard-preview.html','<!doctype html><meta charset="utf-8"><style>body{font:16px system-ui;background:#f5f1fb;color:#26324b;margin:24px}.progress-section{margin:16px 0;border:1px solid #ddd;padding:20px;background:white}.progress-section header{display:flex;justify-content:space-between;align-items:center}.progress-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}.progress-tile{border:0;background:#fff4d0;color:#785500}.progress-verified{background:#e6f5ec;color:#176640}.progress-submitted{background:#e8f1ff;color:#2055a0}.progress-empty{background:#fcebec;color:#9a3440}.progress-legend{display:flex;gap:20px}'+theme+'</style><main class="skas-shell" data-page="home">'+html+'</main>');
 }
 console.log('PASS dashboard completion and links: weighted unit counts, zero/draft/pending handling, Standard 4 year/roster/epoch/rubric completeness, all four modules, shared Status overview, direct 3.3/A3/achievement/4 links and navigation guards.');
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
