import type { ReactNode } from "react";
import { BiNavigation } from "@/components/BiNavigation";
import { SidebarBrand } from "@/components/SidebarBrand";

type DashboardSidebarProps = {
  activeHref: string;
  lfl: boolean;
  statusTitle: string;
  statusDetail: ReactNode;
};

export function DashboardSidebar({ activeHref, lfl, statusTitle, statusDetail }: DashboardSidebarProps) {
  return (
    <BiNavigation key={activeHref} activeHref={activeHref} lfl={lfl} status={
      <>
        <SidebarBrand />
        <div className="bi-report-status">
          <b>{statusTitle}</b>
          <small>{statusDetail}</small>
        </div>
      </>
    } />
  );
}
