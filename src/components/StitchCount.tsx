import {useEffect,useRef,useState} from "react";

type Props={src:string; count?:number; attempted?:boolean; onDetected:(src:string,count:number|null)=>void};
/** Read-only: recognition is the only source for the stitch count. */
export function StitchCount({src,count,attempted,onDetected}:Props){
  const callback=useRef(onDetected);callback.current=onDetected;
  const [retry,setRetry]=useState(0);
  const [status,setStatus]=useState<"reading"|"missing"|"error">("reading");
  useEffect(()=>{
    if(!src || (retry===0 && (count!==undefined || attempted))){setStatus("missing");return;}
    let active=true;setStatus("reading");
    void import("../lib/stitchOcr").then(({readStitches})=>readStitches(src)).then(value=>{
      if(!active)return;
      setStatus("missing");callback.current(src,value);
    }).catch(()=>{if(active)setStatus("error");});
    return()=>{active=false;};
  },[src,retry]);
  if(!src)return null;
  const reading=count===undefined && status==="reading";
  return <div className="stitch-count" aria-live="polite">
    <strong>عدد الغرز (Stitches): </strong>
    <output>{count!==undefined?count.toLocaleString("en-US"):reading?"جارٍ القراءة…":status==="error"?"تعذر قراءة الصورة":"لم يتم التعرف على عدد الغرز"}</output>
    {count===undefined && !reading && <button type="button" className="ghost-btn compact" onClick={()=>setRetry(value=>value+1)}>إعادة قراءة الغرز</button>}
  </div>;
}
