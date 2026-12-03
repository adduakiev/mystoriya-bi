import {managedGroup} from "./managed-category";

export const structures = {
  raw: "Syrve · оригінал",
  managed: "Syrve · AI-редагований",
  site: "Сайт Мʼясторія",
  broad: "Великі групи",
} as const;
export type Structure = keyof typeof structures;
export const structureNotes: Record<Structure, string> = {
  raw: "Категорія і група страви з вихідних полів Syrve.",
  managed: "Категорія кожної позиції визначена за типом товару, групою Syrve та назвою. Відповідності можна уточнювати за артикулом у розділі «Меню».",
  site: "Окремий довідник зі списку сайту. Завантажте його у «Меню». Продажі без відповідності залишаються у звіті.",
  broad: "Управлінські групи за категорією, групою страви й станом стейка. Власне призначення за артикулом має пріоритет.",
};

type Path = [string, string];
const noSub = "Без підгрупи";
const unmatched = "Не зіставлено із сайтом";
function broadGroup(p: string[]): string {
  const [,name,,raw,,kind,state,,sub,,,managed] = p;
  if (kind && kind !== "Товар / страва") return "Інше";
  const rawKey = (raw || "").trim().toLocaleLowerCase("uk");
  const detail = (sub || "").toLocaleLowerCase("uk");
  if (managed === "Бокси для компаній" || /^(мб бокси|гриль бокси|охолоджені бокси|міні гриль бокси)$/.test(rawKey)) return "Бокси для компаній";
  if (managed === "Бургери" || /^(бургери|мб бургери|свч бургери|мр бургери та мелти)$/.test(rawKey)) return "Бургери";
  if (managed === "Шашлики" || /^(шашлики|гм шашлики)$/.test(rawKey)) return "Шашлики";
  if (state === "Сирий") return "Стейки · сирі";
  if (state === "Приготований" || state === "Смажений") return "Стейки · смажені";
  if (managed === "Стейки" || /^(альтернативні )?стейки$/.test(rawKey) || /^\*?(стейк\s)/i.test(name || "")) return "Стейки · стан не визначено";
  if (managed === "Алкогольні напої" || /^(безалкогольні напої|алкоголь|бар( б\/а)?|кава|фруктові соки)$/.test(rawKey) ||
    /напої|напитки|лимонад|комбуча|коктейл|глінтвейн|пиво|ігрист|горілка|(?:^| )(соки|фреші|кава|кави|чаї|чай|вина|вино|джин|текіла)(?: |$)/.test(detail)) return "Усі напої";
  if (["Інші страви ресторану","Інші страви доставки","Інші позиції гриль-меню"].includes(managed) ||
    /^(?:(?:мб|мр) )?(основні страви|перші страви|гарніри|закуски|холодні закуски|гарячі закуски|салати|десерти|сніданки|дитяче меню|пінца|боулы|боули|тако|шаурма)$/.test(rawKey)) return "Ресторанні страви";
  return "Інше";
}

export function categoryPath(product: string[], structure: Structure, override?: string, subgroup?: string): Path {
  const rawSub = product[8] || noSub;
  if (structure === "raw") return [product[3]?.trim() || "Без категорії Syrve", rawSub];
  let path: Path;
  if (structure === "site") return [override || unmatched, subgroup || noSub];
  else if (structure === "broad") path = [broadGroup(product), rawSub];
  else path = [managedGroup(product), product[8] || product[12] || noSub];
  return override && override !== path[0] ? [override, rawSub] : path;
}
