import {useRef,useState} from 'react';
import {DraggableDialog} from './DraggableDialog';
type Kind='week'|'month'|'quarter'|'year';
type Period={id:string;kind:Kind;from_date:string;to_date:string;closed_at:string|null;opening_balance:string;closing_balance:string|null};
const labels:Record<Kind,string>={week:'أسبوع',month:'شهر',quarter:'ربع سنوي',year:'سنوي'};
async function periodApi(path:string,body?:unknown){
 const response=await fetch(`/api/finance/periods${path}`,{credentials:'include',cache:'no-store',signal:AbortSignal.timeout(30000),...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 const payload=await response.json().catch(()=>({}));if(response.status===423)window.dispatchEvent(new Event('finance-locked'));
 if(!response.ok)throw Error(payload.message||'تعذر تأكيد العملية');return payload;
}
export default function FinancialPeriodActions({period,canManage}:{period:string;canManage:boolean}){
 const [mode,setMode]=useState<Kind|'transfer'|null>(null),[anchor,setAnchor]=useState(`${period}-01`),[periods,setPeriods]=useState<Period[]>([]),[source,setSource]=useState(''),[target,setTarget]=useState(''),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const busy=useRef(false);
 const load=async()=>{const data=await periodApi('');setPeriods(data.periods);};
 const open=(value:Kind|'transfer')=>{setMode(value);setError('');setNotice('');void load().catch(e=>setError(e.message));};
 const choices: Array<[Kind,string]>=[['week','فتح أسبوع جديد'],['month','فتح شهر جديد'],['quarter','فتح حساب ربع سنوي'],['year','فتح حساب سنوي']];
 const inclusiveEnd=(date:string)=>new Date(Date.parse(date.slice(0,10)+'T00:00:00Z')-86400000).toISOString().slice(0,10);
 const display=(p:Period)=>`${labels[p.kind]}: ${p.from_date} — ${inclusiveEnd(p.to_date)}`;
 return <>
  <div className="fr-period-actions" aria-label="إجراءات الفترات المحاسبية"><span className="fr-period-caption">الفترة: {period}</span><button type="button" disabled={!canManage} onClick={()=>open('transfer')}>ترحيل الصافي</button>{choices.map(([kind,label])=><button key={kind} type="button" disabled={!canManage} onClick={()=>open(kind)}>{label}</button>)}</div>
  {mode&&<DraggableDialog modal portal overlayClassName="finance-lock-overlay" dialogClassName="fr-entry-dialog" headClassName="finance-window-head" title={<h2>{mode==='transfer'?'ترحيل الصافي':choices.find(([kind])=>kind===mode)?.[1]}</h2>} ariaLabel="إدارة الفترات المالية" closeDisabled={saving} onClose={()=>setMode(null)}>
   <div className="panel finance-form-card" dir="rtl">
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    <form className="finance-form" onSubmit={async event=>{event.preventDefault();if(busy.current)return;busy.current=true;setSaving(true);setError('');setNotice('');
     try{const result=mode==='transfer'?await periodApi('/transfer',{sourceId:source,targetId:target}):await periodApi('',{kind:mode,anchor});
      if(mode==='transfer'&&!result.transfer?.id||mode!=='transfer'&&!result.period?.id)throw Error('لم يؤكد الخادم حفظ العملية');
      await load();window.dispatchEvent(new Event('finance-period-changed'));setNotice(mode==='transfer'?'تم بحمد الله ترحيل الصافي مرة واحدة وإغلاق الفترة المصدر؛ الترحيل ليس إيراداً أو مصروفاً جديداً.':`تم بحمد الله فتح ${labels[mode as Kind]}: ${result.period.from_date?.slice(0,10)} — ${inclusiveEnd(result.period.to_date)}`);
     }catch(e){setError(e instanceof Error?e.message:'تعذر الحفظ');}finally{busy.current=false;setSaving(false);}
    }}>
     <fieldset disabled={saving} className="finance-fields">
     {mode==='transfer'?<><p>اختر فترتين متتاليتين من نفس النوع. يجب أن تكون الفترة المصدر قد انتهت. يشمل الرصيد المرحّل الرصيد الافتتاحي وصافي حركات الفترة، وتُمنع التعديلات على حركاتها بعد الإغلاق.</p>
      <label>الفترة المصدر<select required value={source} onChange={e=>setSource(e.target.value)}><option value="">اختر الفترة</option>{periods.map(p=><option value={p.id} key={p.id}>{display(p)}{p.closed_at?' — مغلقة':''}</option>)}</select></label>
      <label>الفترة التالية<select required value={target} onChange={e=>setTarget(e.target.value)}><option value="">اختر الفترة</option>{periods.filter(p=>!p.closed_at&&p.id!==source).map(p=><option value={p.id} key={p.id}>{display(p)}</option>)}</select></label></>:<label>تاريخ داخل الفترة المطلوبة<input type="date" required value={anchor} onChange={e=>setAnchor(e.target.value)} /></label>}
     <button className="primary-btn" disabled={saving||!canManage} type="submit">{saving?'جارٍ التأكيد...':mode==='transfer'?'تأكيد ترحيل الصافي':'فتح الفترة'}</button>
     </fieldset>
    </form>
    <div className="fr-table-wrap"><table><thead><tr><th>الحساب</th><th>الرصيد المرحّل إليه</th><th>رصيد الإغلاق</th><th>الحالة</th></tr></thead><tbody>{periods.map(p=><tr key={p.id}><td>{display(p)}</td><td dir="ltr">{p.opening_balance}</td><td dir="ltr">{p.closing_balance??'—'}</td><td>{p.closed_at?'مغلقة':'مفتوحة'}</td></tr>)}</tbody></table></div>
   </div>
  </DraggableDialog>}
 </>;
}
