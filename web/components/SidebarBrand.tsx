import { LogOut } from "lucide-react";
import { Suspense } from "react";
import { loadSalesDataStatus, type SalesDataStatus } from "@/lib/data/source";

const OFFICIAL_MYASTORIYA_LOGO =
  "https://myastoriya.com.ua/frontend/myastoriya/dist/images/logo.png";

function formatCutoff(value: string | null): string {
  if (!value) return "—";

  const date = new Date(`${value}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) return "—";

  return new Intl.DateTimeFormat("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC"
  }).format(date);
}

function formatWarehouseSync(value: string | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return "—";
  if (formatCutoff(value.slice(0, 10)) === "—") return "—";

  const timestamp = new Date(value);
  if (!Number.isFinite(timestamp.getTime())) return "—";

  return new Intl.DateTimeFormat("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Europe/Kyiv"
  }).format(timestamp);
}

export function SidebarStatusPending() {
  return (
    <div className="data-health" role="status">
      <span className="data-health-dot" aria-hidden="true" />
      <div className="data-health-content">
        <b>Оновлення продажів</b>
        <span>Статус даних перевіряється…</span>
      </div>
    </div>
  );
}

export async function SidebarSalesStatus() {
  const status = await loadSalesDataStatus();
  return <SidebarWarehouseStatus status={status} />;
}

export function SidebarWarehouseStatus({ status }: { status: SalesDataStatus }) {
  const available = status.source === "supabase" && status.status === "success";
  const syrve = available ? status.syrve : undefined;
  const syrveTime = syrve ? formatWarehouseSync(syrve.lastSuccessfulSync) : "—";
  const cutoff = available ? formatCutoff(status.cutoffDate) : "—";
  const updated = available ? formatWarehouseSync(status.lastSuccessfulSync) : "—";

  return (
    <div className="data-health" role="status">
      <span className="data-health-dot" aria-hidden="true" />
      <div className="data-health-content">
        <b>Оновлення продажів</b>
        {syrve && syrveTime !== "—" ? (
          <>
            <span>Останній успішний імпорт із Syrve: {syrveTime} (Київ)</span>
            <span>Перевірено {formatCutoff(syrve.latestDate)}: {syrve.verifiedLocations} з {syrve.expectedLocations} закладів</span>
            <span>Останній день із повними даними: {syrve.lastFullDay ? formatCutoff(syrve.lastFullDay) : "не підтверджено"}</span>
          </>
        ) : (
          <>
            <span>Останній успішний імпорт у сховище: {updated === "—" ? "невідомо" : `${updated} (Київ)`}</span>
            <span>Найновіша дата за журналом імпорту: {cutoff === "—" ? "невідома" : cutoff}</span>
            <span>Повнота даних і останнє оновлення саме з Syrve не підтверджені.</span>
          </>
        )}
        <span>Планове оновлення з Syrve: 03:00 (Київ)</span>
      </div>
    </div>
  );
}

export function SidebarBrand() {
  return (
    <div className="brand brand-stack">
      <div className="brand-official">
        <img
          src={OFFICIAL_MYASTORIYA_LOGO}
          alt="М'ЯСТОРІЯ"
          className="brand-logo-official"
        />
        <span>CONTROL CENTER</span>
      </div>

      <Suspense fallback={<SidebarStatusPending />}>
        <SidebarSalesStatus />
      </Suspense>

      <form action="/api/auth/logout" method="post">
        <button className="logout-button" type="submit" title="Вийти з Control Center">
          <LogOut size={14} />
          <span>Вийти</span>
        </button>
      </form>
    </div>
  );
}
