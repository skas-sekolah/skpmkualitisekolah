import {ASPECTS,type AspectId,type StrengthRecord} from '../migration/backend/strength-model';
import {progressLabels,progressState} from './progress-summary';

export const strengthAspectTabStyles=`
.skas-shell .skas-aspect-tabs button.skas-aspect-tab[data-aspect-state]{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:130px;padding:14px 8px;background:var(--aspect-bg)!important;color:var(--aspect-ink)!important;border-color:var(--aspect-edge)!important;font-size:16px;line-height:1.4}
.skas-shell .skas-aspect-tabs .aspect-status-empty{--aspect-bg:#fff0f1;--aspect-ink:#942e38;--aspect-edge:#d88b95;--aspect-dot:#df484f}
.skas-shell .skas-aspect-tabs .aspect-status-draft{--aspect-bg:#fff6d5;--aspect-ink:#795600;--aspect-edge:#d8b750;--aspect-dot:#e9b71d}
.skas-shell .skas-aspect-tabs .aspect-status-submitted{--aspect-bg:#eaf2ff;--aspect-ink:#1e5297;--aspect-edge:#80a8df;--aspect-dot:#3c80cf}
.skas-shell .skas-aspect-tabs .aspect-status-verified{--aspect-bg:#e7f6ec;--aspect-ink:#17633f;--aspect-edge:#80bb99;--aspect-dot:#23a56b}
.skas-shell .skas-aspect-tabs .skas-aspect-tab.active{outline:3px solid var(--page-accent,#164bb0);outline-offset:2px;box-shadow:0 0 0 5px #fff}
.skas-shell .skas-aspect-tabs .skas-aspect-tab:focus-visible{outline:3px solid #164bb0;outline-offset:3px}
.skas-shell .skas-aspect-tabs .skas-aspect-tab b{font-size:18px;margin:0}.skas-shell .skas-aspect-tabs .skas-aspect-status-label{display:flex;align-items:center;justify-content:center;gap:7px;font-size:14px;line-height:1.35;margin-top:4px}
.skas-aspect-status-label i{display:inline-block;flex:0 0 12px;width:12px;height:12px;background:var(--aspect-dot);border:1px solid #0003;border-radius:3px}
.skas-aspect-legend{display:flex;gap:10px 20px;align-items:center;flex-wrap:wrap;margin:0 0 16px;font-size:14px;color:#34425c}.skas-aspect-legend span{display:flex;align-items:center;gap:7px}.skas-aspect-legend i{display:inline-block;width:14px;height:14px;border-radius:3px;border:1px solid #0003}.skas-aspect-legend .empty{background:#df484f}.skas-aspect-legend .draft{background:#e9b71d}.skas-aspect-legend .submitted{background:#3c80cf}.skas-aspect-legend .verified{background:#23a56b}
@media(max-width:850px){.skas-shell .skas-aspect-tabs .skas-aspect-tab{min-width:130px;max-width:160px}}
`;

export default function StrengthAspectTabs({records,pending,selected,isAdmin,onSelect}:{records:StrengthRecord[];pending:AspectId[];selected:AspectId;isAdmin:boolean;onSelect:(id:AspectId)=>void}){
 return <><style>{strengthAspectTabStyles}</style><div className="skas-aspect-legend no-print" aria-label="Petunjuk status aspek">{Object.entries(progressLabels).map(([state,label])=><span key={state}><i className={state} aria-hidden="true"/>{label}</span>)}</div><div className="skas-aspect-tabs no-print" role="tablist" aria-label="Aspek Kekuatan Kami">
  {ASPECTS.filter(a=>isAdmin||records.find(r=>r.aspect===a.id)?.canRead).map(a=>{
   const record=records.find(r=>r.aspect===a.id),state=progressState(record?[record]:[],pending.includes(a.id));
   return <button type="button" role="tab" key={a.id} aria-selected={selected===a.id} aria-label={a.id+' '+a.short+' · '+progressLabels[state]} className={'skas-aspect-tab aspect-status-'+state+(selected===a.id?' active':'')} data-aspect={a.id} data-aspect-state={state} onClick={()=>onSelect(a.id)}><b>{a.id}</b><span>{a.short}</span><small className="skas-aspect-status-label"><i aria-hidden="true"/>{progressLabels[state]}</small></button>;
  })}
 </div></>;
}
