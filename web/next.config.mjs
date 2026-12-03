import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants.js";

export default async function nextConfig(phase) {
  if ([PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD].includes(phase)) {
    const { prepareMenu } = await import("./scripts/prepare-menu.mjs");
    await prepareMenu();
  }
  return {
    reactStrictMode: true,
    outputFileTracingIncludes: { "/api/commercial/*": ["./menu-snapshot/**/*"] }
  };
}
