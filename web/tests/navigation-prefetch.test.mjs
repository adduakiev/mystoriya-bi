import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const {createElement} = require("react");
const {renderToStaticMarkup} = require("react-dom/server");

function loadTsx(path, dependencies = {}) {
  const {outputText} = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022}
  });
  const module = {exports: {}};
  new Function("require", "module", "exports", outputText)(
    name => Object.hasOwn(dependencies, name) ? dependencies[name] : require(name), module, module.exports
  );
  return module.exports;
}

// Observe the actual Next Link props: SSR HTML alone cannot prove prefetch=false.
function captureLinks() {
  const links = [];
  function Link({prefetch, ...props}) {
    links.push({prefetch, ...props});
    return createElement("a", props);
  }
  return {links, Link};
}

const sidebarRoutes = ["/", "/operating", "/delivery", "/aggregators", "/aggregators/glovo", "/locations",
  "/dynamics", "/pnl", "/digital", "/explorer", "/insights"];
const menuRoutes = ["/menu", "/menu?tab=1", "/menu?tab=2", "/menu?tab=3", "/menu?tab=4"];

function loadSidebar(Link) {
  return loadTsx("../components/BiNavigation.tsx", {
    "next/link": {default: Link},
    "@/commercial/screens": loadTsx("../commercial/screens.ts")
  });
}

for (const lfl of [false, true]) {
  test(`sidebar routes preserve prefetch and provide one list of applicable links (LFL=${lfl})`, () => {
    const {links, Link} = captureLinks();
    const navigation = loadSidebar(Link);
    const {DashboardSidebar} = loadTsx("../components/DashboardSidebar.tsx", {
      "@/components/BiNavigation": navigation,
      "@/components/SidebarBrand": {SidebarBrand: () => createElement("span", null, "Fixture sales status")}
    });
    for (const activeHref of sidebarRoutes) {
      links.length = 0;
      const html = renderToStaticMarkup(createElement(DashboardSidebar, {
        activeHref, lfl, statusTitle: "Fixture", statusDetail: "Fixture route status"
      }));
      for (const target of menuRoutes) {
        assert.equal(html.split('href="' + target + '"').length, 2, target);
      }
      assert.equal(html.split('Fixture sales status').length, 2);
      assert.equal(html.split('Fixture route status').length, 2);
      assert.match(html, /<form action="\/api\/auth\/logout" method="post">/);
      assert.match(html, /src="\/myastoriya-logo.png"/);
      assert.match(html, /src="\/myastoriya-mark.png"/);
      const routes = sidebarRoutes.filter(href => href !== "/aggregators/glovo" || activeHref.startsWith("/aggregators"));
      assert.deepEqual(links.map(link => link.href), routes.map(href => lfl && href !== "/aggregators/glovo" ? `${href}?lfl=1` : href));
      for (const [index, link] of links.entries()) {
        assert.equal(link.prefetch, false, `${link.href} must explicitly disable Next Link prefetch`);
        assert.equal(link["aria-current"], routes[index] === activeHref ? "page" : undefined);
      }
      if (activeHref === "/aggregators/glovo") {
        assert.equal(links.find(link => link.href === (lfl ? "/aggregators?lfl=1" : "/aggregators"))["data-parent-active"], true);
      }
    }
  });
}

test("Pages Router menu keeps a native BI return link and identifies its current screen", () => {
  const {links, Link} = captureLinks();
  const {BiNavigation} = loadSidebar(Link);
  for (const [menuScreen, target] of menuRoutes.entries()) {
    const html = renderToStaticMarkup(createElement(BiNavigation, {activeHref: "/menu", menuScreen, onMenuScreen() {}}));
    assert.match(html, /href="\/" title="Основний BI"/);
    assert.ok(html.includes(`href="${target}" class="bi-nav-item bi-nav-child" aria-current="page"`));
    assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1);
    assert.equal(links.length, 0);
  }
});

test("Digital overview and every report tab disable prefetch for every active tab", () => {
  const {links, Link} = captureLinks();
  const {DIGITAL_REPORTS} = loadTsx("../lib/digital-reports.ts");
  const {DigitalTabs} = loadTsx("../components/DigitalReportShell.tsx", {
    "next/link": {default: Link},
    "@/components/DashboardSidebar": {DashboardSidebar: () => null},
    "@/lib/digital-reports": {DIGITAL_REPORTS}
  });
  const tabs = [{slug: "overview", label: "Огляд"}, ...DIGITAL_REPORTS];
  for (const active of tabs.map(tab => tab.slug)) {
    links.length = 0;
    renderToStaticMarkup(createElement(DigitalTabs, {active}));
    assert.deepEqual(links.map(link => link.href), ["/digital", ...DIGITAL_REPORTS.map(report => `/digital/${report.slug}`)]);
    assert.deepEqual(links.map(link => link.children), tabs.map(tab => tab.label));
    for (const [index, link] of links.entries()) {
      assert.equal(link.prefetch, false, `${link.href} must explicitly disable Next Link prefetch`);
      assert.equal(link.className, tabs[index].slug === active ? "active" : "");
    }
  }
});
