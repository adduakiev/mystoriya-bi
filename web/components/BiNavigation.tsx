"use client";

import Link from "next/link";
import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import {
  BarChart3, ChevronDown, CircleDollarSign, Database, Globe2, LayoutDashboard, LogOut,
  MapPin, Menu, Network, PackageSearch, PanelLeftClose, PanelLeftOpen,
  ShoppingBag, SlidersHorizontal, Sparkles, Truck, Utensils, X
} from "lucide-react";
import { screens } from "@/commercial/screens";

const NAV = [
  ["Огляд", LayoutDashboard, "/"],
  ["Оперативне керування", Sparkles, "/operating"],
  ["Доставка", Truck, "/delivery"],
  ["Агрегатори", Network, "/aggregators"],
  ["Заклади", MapPin, "/locations"],
  ["Динаміка", BarChart3, "/dynamics"],
  ["P&L", CircleDollarSign, "/pnl"],
  ["Digital", Globe2, "/digital"],
  ["Data Explorer", PackageSearch, "/explorer"],
  ["Insights", Sparkles, "/insights"]
] as const;

const menuIcons = [LayoutDashboard, MapPin, ShoppingBag, Utensils, SlidersHorizontal];
const glovoHref = "/aggregators/glovo";
const mobileQuery = "(max-width: 720px)";
const preferenceKey = "myastoriya:bi-sidebar-collapsed";

type Props = {
  activeHref: string;
  lfl?: boolean;
  status: ReactNode;
  menuScreen?: number;
  onMenuScreen?: (index: number) => void;
};

function normalClick(event: MouseEvent) {
  return event.button === 0 && !(event.metaKey || event.ctrlKey || event.altKey || event.shiftKey);
}

export function BiNavigation({ activeHref, lfl, status, menuScreen, onMenuScreen }: Props) {
  const id = useId();
  const panel = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const collapse = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const backdropPress = useRef(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const inMenu = activeHref === "/menu";
  const inAggregators = activeHref === "/aggregators" || activeHref === glovoHref;
  const [showGlovo, setShowGlovo] = useState(inAggregators);

  function closeMobile(returnFocus = true) {
    const dialog = panel.current;
    if (!dialog?.matches(":modal")) return;
    dialog.close();
    // The same panel is a modeless sidebar on desktop. CSS hides it on mobile.
    dialog.setAttribute("open", "");
    setMobileOpen(false);
    if (returnFocus) trigger.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(preferenceKey) === "1");
    } catch { /* The sidebar remains usable with storage disabled. */ }

    const mobile = window.matchMedia(mobileQuery);
    const resize = () => {
      if (!mobile.matches && panel.current?.matches(":modal")) {
        closeMobile(false);
        collapse.current?.focus({ preventScroll: true });
      } else if (mobile.matches && panel.current?.contains(document.activeElement)) {
        trigger.current?.focus({ preventScroll: true });
      }
    };
    const dismiss = () => closeMobile();
    mobile.addEventListener("change", resize);
    window.addEventListener("popstate", dismiss);
    window.addEventListener("pagehide", dismiss);
    return () => {
      mobile.removeEventListener("change", resize);
      window.removeEventListener("popstate", dismiss);
      window.removeEventListener("pagehide", dismiss);
    };
  }, []);

  function openMobile() {
    const dialog = panel.current;
    if (!dialog || dialog.matches(":modal")) return;
    dialog.removeAttribute("open");
    dialog.showModal();
    setMobileOpen(true);
    closeButton.current?.focus({ preventScroll: true });
  }

  function saveCollapsed(value: boolean) {
    setCollapsed(value);
    try {
      localStorage.setItem(preferenceKey, value ? "1" : "0");
    } catch { /* The current choice still works. */ }
  }

  function expandForDetails(event: MouseEvent<HTMLElement>) {
    if (!collapsed || panel.current?.matches(":modal")) return;
    event.preventDefault();
    (event.currentTarget.parentElement as HTMLDetailsElement).open = true;
    saveCollapsed(false);
  }

  function follow(event: MouseEvent) {
    if (normalClick(event) && !event.defaultPrevented) closeMobile();
  }

  function cycleFocus(event: KeyboardEvent<HTMLDialogElement>) {
    if (!event.currentTarget.matches(":modal")) return;
    if (event.key === "Escape") event.stopPropagation();
    if (event.key !== "Tab") return;
    const focusable = [...event.currentTarget.querySelectorAll<HTMLElement>("a[href], button:enabled, summary")]
      .filter(element => element.getClientRects().length > 0 && !element.closest("details:not([open]) > :not(summary)"));
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }

  const ReportLink = inMenu ? "a" : Link;
  const linkOptions = inMenu ? {} : { prefetch: false as const };
  const toggleLabel = collapsed ? "Розгорнути бічне меню" : "Згорнути бічне меню";
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <div className="bi-navigation" data-collapsed={collapsed}>
      <div className="bi-mobile-bar">
        <img src="/myastoriya-logo.png" alt="М'ЯСТОРІЯ" width={378} height={108} />
        <button ref={trigger} type="button" className="bi-nav-button" aria-controls={id}
          aria-expanded={mobileOpen} aria-haspopup="dialog" onClick={openMobile}>
          <Menu size={20} aria-hidden="true" /> Розділи
        </button>
      </div>
      <dialog ref={panel} id={id} open className="sidebar bi-nav-panel" aria-label="Розділи BI"
        onCancel={event => { event.preventDefault(); closeMobile(); }}
        onKeyDown={cycleFocus}
        onPointerDown={event => { backdropPress.current = event.target === event.currentTarget; }}
        onClick={event => {
          if (backdropPress.current && event.target === event.currentTarget) closeMobile();
          backdropPress.current = false;
        }}>
        <div className="bi-nav-frame">
          <div className="bi-nav-header">
            <img className="bi-logo" src="/myastoriya-logo.png" alt="М'ЯСТОРІЯ" width={378} height={108} />
            <img className="bi-mark" src="/myastoriya-mark.png" alt="М'ЯСТОРІЯ" width={32} height={32} />
            <button ref={collapse} type="button" className="bi-nav-button bi-collapse" title={toggleLabel}
              aria-label={toggleLabel} aria-expanded={!collapsed} aria-controls={id + "-links"}
              onClick={() => saveCollapsed(!collapsed)}>
              <ToggleIcon size={19} aria-hidden="true" />
            </button>
            <button ref={closeButton} type="button" className="bi-nav-button bi-close" title="Закрити розділи"
              aria-label="Закрити розділи" onClick={() => closeMobile()}>
              <X size={22} aria-hidden="true" />
            </button>
          </div>

          <div className="bi-nav-scroll">
            <nav id={id + "-links"} aria-label="Звіти BI">
              {NAV.map(([label, Icon, href]) => (
                <Fragment key={href}>
                  <div className={href === "/aggregators" ? "bi-nav-row bi-nav-group" : "bi-nav-row"}>
                    <ReportLink {...linkOptions} href={lfl ? href + "?lfl=1" : href} onClick={follow}
                      title={inMenu && href === "/" ? "Основний BI" : label} aria-label={label}
                      aria-current={href === activeHref ? "page" : undefined}
                      className="bi-nav-item"
                      data-parent-active={href === "/aggregators" && activeHref === glovoHref || undefined}>
                      <Icon size={18} aria-hidden="true" />
                      <span className="bi-nav-label">{inMenu && href === "/" ? "Огляд BI" : label}</span>
                    </ReportLink>
                    {href === "/aggregators" && (
                      <button type="button" className="bi-nav-button bi-group-toggle"
                        aria-label="Підрозділи агрегаторів" title="Підрозділи агрегаторів"
                        aria-expanded={showGlovo} aria-controls={id + "-aggregators"}
                        onClick={() => setShowGlovo(!showGlovo)}>
                        <ChevronDown size={15} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {href === "/aggregators" && (
                    <div id={id + "-aggregators"} hidden={!showGlovo}>
                      {showGlovo && (
                        <ReportLink {...linkOptions} href={glovoHref} onClick={follow} title="Glovo · Аналітика брендів"
                          aria-label="Агрегатори → Glovo · Аналітика брендів" className="bi-nav-item bi-nav-child"
                          aria-current={activeHref === glovoHref ? "page" : undefined}>
                          <BarChart3 size={17} aria-hidden="true" />
                          <span className="bi-nav-label">Glovo · Аналітика брендів</span>
                        </ReportLink>
                      )}
                    </div>
                  )}
                  {href === "/locations" && (
                    <details className="bi-menu-links" open={inMenu || undefined}>
                      <summary className="bi-nav-item" title="МЕНЮ" aria-label="МЕНЮ"
                        data-parent-active={inMenu || undefined} onClick={expandForDetails}>
                        <Utensils size={18} aria-hidden="true" />
                        <span className="bi-nav-label">МЕНЮ</span>
                        <ChevronDown className="bi-nav-chevron" size={14} aria-hidden="true" />
                      </summary>
                      {screens.map((name, index) => {
                        const MenuIcon = menuIcons[index];
                        return (
                          <a key={name} href={index ? "/menu?tab=" + index : "/menu"}
                            className="bi-nav-item bi-nav-child"
                            aria-current={menuScreen === index ? "page" : undefined}
                            onClick={event => {
                              if (normalClick(event) && onMenuScreen) {
                                event.preventDefault();
                                onMenuScreen(index);
                                closeMobile();
                              } else follow(event);
                            }}>
                            <MenuIcon size={16} aria-hidden="true" />
                            <span>{name}</span>
                          </a>
                        );
                      })}
                    </details>
                  )}
                </Fragment>
              ))}
            </nav>
            <details className="bi-nav-services">
              <summary className="bi-nav-item" title="Дані й доступ" aria-label="Дані й доступ" onClick={expandForDetails}>
                <Database size={18} aria-hidden="true" />
                <span className="bi-nav-label">Дані й доступ</span>
                <ChevronDown className="bi-nav-chevron" size={14} aria-hidden="true" />
              </summary>
              <div className="bi-nav-status">{status}</div>
              <form action="/api/auth/logout" method="post">
                <button className="bi-nav-item" type="submit">
                  <LogOut size={17} aria-hidden="true" /> Вийти
                </button>
              </form>
            </details>
          </div>
        </div>
      </dialog>
    </div>
  );
}
