export type SiteRow = { name: string; sku: string; group: string; sub: string };
export type Assignment = [sku: string, group: string, sub?: string];
export const siteHeaders = ["Назва на сайті","Категорія сайту","Підкатегорія сайту","Артикул Syrve"];
const plain = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[`’ʼ‘]/g,"'").replace(/\s+/g," ").trim();
export function readSiteRows(sheet: string[][]): SiteRow[] {
  const [head,...rows] = sheet;
  const header = (head || []).map(v=>plain(String(v)));
  const index = (...aliases:string[])=>header.findIndex(h=>aliases.includes(h));
  const g=index("категорія сайту","категорія","категория","category"), n=index("назва на сайті","назва","назва товару","назва страви","name"), s=index("артикул syrve","код syrve","dishcode"), sub=index("підкатегорія сайту","підкатегорія","підгрупа","subcategory");
  if (g < 0 || (s < 0 && n < 0)) throw Error("Потрібні категорія та назва товару або артикул Syrve.");
  const result: SiteRow[] = [];
  for (const [i,row] of rows.entries()) {
    const val = (col:number)=>String(row[col] ?? "").trim();
    if (!row.some(v=>String(v ?? "").trim())) continue;
    if (!val(g) || (!val(n) && !val(s))) throw Error("Перевірте категорію та назву або артикул у рядку "+(i+2)+".");
    result.push({group:val(g),name:val(n),sku:val(s),sub:val(sub)});
  }
  if (!result.length) throw Error("Довідник порожній.");
  return result;
}
export function matchSite(rows: SiteRow[], info: Record<string,string[]>) {
  const names = new Map<string,Set<string>>();
  for (const p of Object.values(info)) {
    const name = plain(p[1]);
    for (const key of [name,name.replace(/^\*\s*/,"").replace(/^[дз]\s+/,"").replace(/,\s*(шт|кг|порц)\.?$/,"").trim()]) {
      if (!names.has(key)) names.set(key,new Set());
      names.get(key)!.add(p[0]);
    }
  }
  const paths = new Map<string, Set<string>>();
  const matches = rows.map(r=>{
    const ids = r.sku ? (Object.hasOwn(info,r.sku) ? [r.sku] : []) : [...(names.get(plain(r.name)) || [])];
    if (ids.length === 1) {
      if (!paths.has(ids[0])) paths.set(ids[0],new Set());
      paths.get(ids[0])!.add(JSON.stringify([r.group,r.sub]));
    }
    return ids;
  });
  const assignments: Assignment[] = [];
  for (const [sku,options] of paths) if (options.size === 1) {
    const [g,s] = JSON.parse([...options][0]); assignments.push([sku,g,s]);
  }
  const statuses = matches.map(ids=>ids.length===0 ? "Без відповідності" : ids.length>1 ? "Кілька артикулів" : paths.get(ids[0])!.size>1 ? "Кілька категорій" : "Зіставлено");
  return {assignments,statuses};
}
