"use client";
import {useRef,useState} from "react";
import {readSiteRows,siteHeaders,type SiteRow} from "../lib/site-import";
type Props = {rows:SiteRow[];statuses:string[];count:number;save:(rows:SiteRow[])=>boolean};
export function SiteImport({rows,statuses,count,save}:Props){
  const input=useRef<HTMLInputElement>(null), [message,setMessage]=useState("");
  async function upload(file:File){
    try{
      const x=await import("xlsx");
      const csv=/\.csv$/i.test(file.name);
      const wb=csv ? x.read(await file.text(),{type:"string",raw:true}) : x.read(await file.arrayBuffer(),{type:"array",raw:true});
      const next=readSiteRows(x.utils.sheet_to_json<string[]>(wb.Sheets[wb.SheetNames[0]],{header:1,raw:false,defval:""}));
      setMessage(save(next)?"Довідник сайту збережено у цьому браузері.":"Довідник діє лише до закриття вкладки.");
    }catch(e){setMessage("Імпорт скасовано. "+(e as Error).message);}
  }
  async function template(){
    try {
      const x=await import("xlsx"),wb=x.utils.book_new();
      const sheet=x.utils.aoa_to_sheet([siteHeaders,...rows.map(r=>[r.name,r.group,r.sub,r.sku])]);
      sheet["!cols"]=[{wch:55},{wch:32},{wch:32},{wch:20}];
      x.utils.book_append_sheet(wb,sheet,"Каталог сайту");x.writeFile(wb,"myastoriya-site-catalog.xlsx");
    }catch{setMessage("Не вдалося створити файл.");}
  }
  return <div className="catalogedit"><h3>Файл каталогу сайту</h3>
    <p className="ovnote">{rows.length ? "Рядків у файлі · "+rows.length+". Зіставлено артикулів Syrve · "+count+"." : "Очікуємо перелік із сайту. Продажі без прив’язки потрапляють у групу «Не зіставлено із сайтом»."} Завантажте весь перелік, включно з вимкненими товарами й товарами без залишку. Збіг визначаємо за артикулом Syrve або однозначною назвою.</p>
    <div className="ovcontrols"><button className="control" onClick={template}>{rows.length?"Експорт каталогу":"Шаблон Excel"}</button><button className="control" onClick={()=>input.current?.click()}>{rows.length?"Замінити каталог сайту":"Імпорт каталогу сайту"}</button>
    <input ref={input} type="file" hidden accept=".xlsx,.csv" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void upload(f);}}/></div>
    {rows.length>0 && <details><summary>Переглянути рядки й результат зіставлення</summary><div className="ovscroll"><table className="simple"><thead><tr>{[...siteHeaders,"Результат"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}><td>{r.name}</td><td>{r.group}</td><td>{r.sub}</td><td>{r.sku}</td><td>{statuses[i]}</td></tr>)}</tbody></table></div></details>}
    <p role="status" className="ovnote">{message}</p></div>;
}
