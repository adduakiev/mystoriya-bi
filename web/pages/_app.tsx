import type { AppProps } from "next/app";
import "../commercial/menu.generated.css";

export default function MenuApp({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />;
}
