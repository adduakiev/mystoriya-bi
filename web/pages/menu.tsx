import Head from "next/head";
import Commercial from "../commercial/components/Commercial";

export default function MenuPage() {
  return (
    <>
      <Head>
        <title>МЕНЮ · Мʼясторія BI</title>
        <meta name="robots" content="noindex,nofollow" />
        <link rel="icon" href="/myastoriya-mark.png" type="image/png" />
        <link rel="apple-touch-icon" href="/myastoriya-mark.png" />
      </Head>
      <Commercial />
    </>
  );
}
