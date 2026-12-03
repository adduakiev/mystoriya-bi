import {cm,format,type Row} from "./model";
export function unitLabel(unit:string) {
  return ({serv:"порц.",pcs:"шт.",kg:"кг"} as Record<string,string>)[unit] || unit || "од.";
}
export function matrixDetails(r:Row,name:string) {
  const [sku,unit]=r.key.split("\t"),u=unitLabel(unit);
  const contribution=cm(r);
  const qty=new Intl.NumberFormat("uk-UA",{maximumFractionDigits:3}).format(r.q);
  return [
    name, "Артикул "+sku, "Продано · "+qty+" "+u,
    "Чистий внесок за одиницю · "+format(contribution===null || !r.q ? null : contribution/r.q,2)+" грн/"+u,
    "Чистий внесок разом · "+format(contribution)+" грн",
    "Виручка після знижок · "+format(r.net)+" грн",
    "Унікальні чеки · "+format(r.checks),
  ];
}
