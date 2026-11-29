import { useRef, useState } from 'react';
export type FinancialIdentity={id:string;name:string};
export default function FinanceCatalogAdd({kind,onSaved}:{kind:'suppliers'|'payment-sources';onSaved:(record:FinancialIdentity)=>void}){
 const [open,setOpen]=useState(false),[name,setName]=useState(''),[error,setError]=useState(''),[saving,setSaving]=useState(false);
 const busy=useRef(false);const label=kind==='suppliers'?'مورد':'مصدر دفع';
 return <div className="fr-catalog-add">
  {!open?<button type="button" className="ghost-btn" onClick={()=>setOpen(true)}>+ إضافة {label}</button>:<div>
   <label>اسم {label}<input value={name} maxLength={kind==='suppliers'?150:100} disabled={saving} onChange={e=>setName(e.target.value)} /></label>
   <button type="button" disabled={saving||!name.trim()} onClick={async()=>{
    if(busy.current)return;busy.current=true;setSaving(true);setError('');
    try{const r=await fetch(`/api/finance/${kind}`,{method:'POST',credentials:'include',signal:AbortSignal.timeout(30000),headers:{'Content-Type':'application/json'},body:JSON.stringify({name:name.trim()})});const p=await r.json().catch(()=>({}));
     if(r.status===423)window.dispatchEvent(new Event('finance-locked'));
     if(!r.ok||!p.record?.id)throw Error(p.message||'تعذر تأكيد الحفظ');
     onSaved(p.record);setName('');setOpen(false);window.dispatchEvent(new Event('finance-catalog-changed'));
    }catch(e){setError(e instanceof Error?e.message:'تعذر الحفظ');}finally{busy.current=false;setSaving(false);}
   }}>{saving?'جارٍ الحفظ...':'حفظ'}</button>
   <button type="button" disabled={saving} onClick={()=>setOpen(false)}>إلغاء</button>
   {error&&<p role="alert">{error}</p>}
  </div>}
 </div>;
}
