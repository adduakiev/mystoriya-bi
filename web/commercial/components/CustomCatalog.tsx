"use client";
import { useMemo, useRef, useState } from "react";
import { format, margin, percent, type Result } from "../lib/model";

import type {Assignment} from "../lib/site-import";
import {categoryPath, structures, type Structure} from "../lib/taxonomy";

export type Assignments = [string, string][];
export const storageKey = "myastoriya:assortment:sku-categories:v1";
const fallback = "Без власної категорії";
const headers = ["Артикул", "Назва страви", "Власна категорія", "Початкова категорія", "Структура"];
type Props = {
  structure: Structure; info: Record<string, string[]>; data: Result; entries: Assignments;
  effective: Assignment[]; siteImport?: React.ReactNode;
  save: (value: Assignments) => boolean;
};
export function CustomCatalog({ structure, info, data, entries, effective, siteImport, save }: Props) {
  const [edit, setEdit] = useState(false), [query, setQuery] = useState(""),
    [name, setName] = useState(""), [selected, setSelected] = useState<string[]>([]),
    [active, setActive] = useState<string | null>(null), [message, setMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const map = useMemo(() => new Map(entries), [entries]);
  const products = useMemo(() => Object.values(info).sort((a,b) => a[1].localeCompare(b[1], "uk")), [info]);
  const defaults = useMemo(() => new Map(products.map(p => [p[0], categoryPath(p,structure)[0]])), [products,structure]);
  const shown = useMemo(()=>new Map(effective.map(a=>[a[0],a[1]])),[effective]);
  const matches = products.filter(p => [p[0],p[1],map.get(p[0]) || "",shown.get(p[0]) || defaults.get(p[0]),structures[structure]].join(" ").toLocaleLowerCase("uk").includes(query.trim().toLocaleLowerCase("uk")));
  const ready = data.catalogKey === JSON.stringify([structure,effective]);
  const groups = ready ? data.rows.group || [] : [];
  const activeGroup = groups.find(r => r.key === active);
  const details = !activeGroup ? [] : (data.rows.catalogSku || []).flatMap(r => { const [group,sku,unit] = JSON.parse(r.key); return group === active ? [{...r,sku,unit}] : []; });
  function apply(patch: Assignments) {
    const next = new Map(map);
    for (const [sku, category] of patch) {
      if (category) next.set(sku,category);
      else next.delete(sku);
    }
    const saved = save([...next].sort(([a],[b]) => a.localeCompare(b)));
    setMessage(saved ? "Довідник збережено. Оброблено артикулів: " + patch.length : "Зміни діють у цій сесії. Щоб зберегти їх, експортуйте Excel.");
    setSelected([]);
  }
  async function download() {
    try {
      const x = await import("xlsx"), book = x.utils.book_new();
      const sheet = x.utils.aoa_to_sheet([headers,...products.map(p => [p[0],p[1],map.get(p[0]) || "",shown.get(p[0]) || defaults.get(p[0]),structures[structure]])]);
      sheet["!cols"] = [{wch:18},{wch:55},{wch:36}];
      x.utils.book_append_sheet(book,sheet,"Власні категорії");
      x.writeFile(book,"asortyment-"+structure+".xlsx");
    } catch {setMessage("Не вдалося створити файл Excel.");}
  }
  async function upload(file: File) {
    try {
      const x = await import("xlsx"), book = x.read(await file.arrayBuffer());
      const sheet = book.Sheets[book.SheetNames[0]];
      const [head, ...rows] = x.utils.sheet_to_json<string[]>(sheet,{header:1,raw:false,defval:""});
      const skuCol = head?.indexOf(headers[0]), catCol = head?.indexOf(headers[2]);
      if (skuCol === undefined || skuCol < 0 || catCol === undefined || catCol < 0) throw Error("Потрібні колонки «Артикул» і «Власна категорія» на першій вкладці.");
      const patch = new Map<string,string>();
      for (const row of rows) {
        const sku = String(row[skuCol] || "").trim(), category = String(row[catCol] || "").trim();
        if (!sku && !category) continue;
        const structureCol = head.indexOf("Структура");
        if (structureCol >= 0 && row[structureCol] !== structures[structure] && !(structure === "broad" && row[structureCol] === "Наші великі групи")) throw Error("Цей файл належить іншій структурі довідника.");
        if (structureCol < 0 && structure !== "broad") throw Error("Файл попередньої версії належить до «Великі групи».");
        if (!Object.hasOwn(info,sku)) throw Error("Невідомий артикул «" + sku + "». Перевірте початкові нулі.");
        if (category === fallback) throw Error("Назву «"+fallback+"» зарезервовано. Для зняття категорії залиште клітинку порожньою.");
        if (patch.has(sku) && patch.get(sku) !== category) throw Error("Дві різні категорії для артикула " + sku + ".");
        patch.set(sku,category);
      }
      if (!patch.size) throw Error("У файлі немає артикулів.");
      apply([...patch]);
    } catch (e) {setMessage("Імпорт скасовано. " + (e as Error).message);}
  }
  return <section className="panel customcatalog">
    <header className="panelhead"><div><h2>Асортимент · {structures[structure]}</h2>
      <p>Натисніть категорію, щоб побачити її страви, артикули й одиниці виміру.</p></div>
      {structure !== "raw" && <button className="control" aria-expanded={edit} onClick={() => setEdit(!edit)}>{edit ? "Закрити редактор" : "Редагувати довідник"}</button>}</header>
    {siteImport}
    {edit && <div className="catalogedit">
      <label>Пошук у довіднику<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Страва, артикул або категорія" /></label>
      <div className="catalogitems">{matches.slice(0,100).map(p=><label key={p[0]}>
        <input type="checkbox" checked={selected.includes(p[0])} onChange={e=>setSelected(e.target.checked ? [...selected,p[0]] : selected.filter(v=>v!==p[0]))}/>
        <span>{p[1]} <small>· {p[0]} · {shown.get(p[0]) || defaults.get(p[0])}</small></span></label>)}
        {!matches.length && <p>Страв за цим запитом немає.</p>}</div>
      <p className="ovnote">Показано {Math.min(matches.length,100)} із {matches.length}. Вибрано артикулів · {selected.length}.</p>
      <div className="ovcontrols"><label>Назва категорії<input list="owncategorynames" value={name} onChange={e=>setName(e.target.value)} placeholder="Наприклад, Стейки · сирі"/></label>
        <datalist id="owncategorynames">{[...new Set([...map.values(),...defaults.values()])].sort().map(n=><option key={n} value={n}/>)}</datalist>
        <button className="gold" disabled={!selected.length || !name.trim() || name.trim() === fallback} onClick={()=>apply(selected.map(s=>[s,name.trim()]))}>Призначити</button>
        <button className="control" disabled={!selected.length} onClick={()=>apply(selected.map(s=>[s,""]))}>Відновити початкову</button></div>
      <p className="ovnote">Довідник зберігається у цьому браузері. Передайте файл Excel колегам або відредагуйте його й імпортуйте назад. У колонці «Власна категорія» введіть виправлення або залиште порожньою, щоб застосувати початкову категорію.</p>
      <div className="ovcontrols"><button className="control" onClick={download}>Експорт Excel</button>
        <button className="control" onClick={()=>input.current?.click()}>Імпорт Excel</button>
        <input hidden type="file" accept=".xlsx" ref={input} onChange={e=>{const f=e.target.files?.[0]; e.target.value=""; if(f) void upload(f);}}/></div>
      <p aria-live="polite" className="ovnote">{message}</p>
    </div>}
    {!ready ? <p className="ovnote">Розраховуємо категорії…</p> : <div className="ovscroll"><table className="simple ovtable"><thead><tr>
      {["Категорія","Виручка, ₴","Частка виручки","Унікальні чеки","GM Syrve"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
      {groups.map(r=><tr key={r.key}><th><button className="numberlink" aria-expanded={active===r.key} onClick={()=>setActive(active===r.key ? null : r.key)}>{r.key || fallback} ›</button></th>
      <td>{format(r.net)}</td><td>{percent(r.net,data.all.net)}</td><td>{format(r.checks)}</td><td>{percent(margin(r),r.net)}</td></tr>)}</tbody></table></div>}
    {activeGroup && <div className="ovdetail"><h3>{activeGroup.key || fallback} · страви</h3><div className="ovscroll"><table className="simple ovtable"><thead><tr>
      {["Страва","Артикул","Кількість","Од.","Виручка, ₴","Чеки"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
      {details.map(r=>{const {sku,unit}=r;return <tr key={r.key}><th>{info[sku]?.[1] || sku}</th><td>{sku}</td><td>{format(r.q,2)}</td><td>{unit}</td><td>{format(r.net)}</td><td>{format(r.checks)}</td></tr>})}</tbody></table></div></div>}
  </section>;
}
