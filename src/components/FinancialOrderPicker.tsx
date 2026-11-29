import {useEffect,useState} from 'react';
export type FinancialOrderOption={id:string;order_number:string;customer_name?:string};
export default function FinancialOrderPicker({value,onChange}:{value:FinancialOrderOption|null;onChange:(order:FinancialOrderOption|null)=>void}){
 const [search,setSearch]=useState(''),[options,setOptions]=useState<FinancialOrderOption[]>([]),[error,setError]=useState('');
 useEffect(()=>{
  if(value||!search.trim()){setOptions([]);return;}
  const controller=new AbortController(),timer=setTimeout(()=>{
   void fetch('/api/finance/order-options?q='+encodeURIComponent(search.trim()),{credentials:'include',cache:'no-store',signal:controller.signal}).then(async response=>{
    if(response.status===423)window.dispatchEvent(new Event('finance-locked'));
    if(!response.ok)throw Error('تعذر تحميل أرقام الأوردرات');const result=await response.json();setOptions(result.orders);setError('');
   }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
  },200);
  return()=>{clearTimeout(timer);controller.abort();};
 },[search,value]);
 return <div className="fr-order-picker"><label>رقم الأوردر (اختياري)<input value={value?value.order_number:search} maxLength={100} onChange={e=>{onChange(null);setSearch(e.target.value);}} placeholder="ابحث برقم الأوردر" /></label>
  {value&&<button type="button" onClick={()=>{onChange(null);setSearch('');}}>إلغاء ربط الأوردر</button>}
  {!value&&options.map(order=><button key={order.id} type="button" onClick={()=>{onChange(order);setSearch('');setOptions([]);}}>{order.order_number}{order.customer_name?' — '+order.customer_name:''}</button>)}
  {error&&<p role="alert">{error}</p>}
 </div>;
}
