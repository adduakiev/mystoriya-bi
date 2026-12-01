export function productsAvailable() {
  return process.env.NODE_ENV === "development" || process.env.VERCEL_ENV === "preview";
}
