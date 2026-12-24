import { Html, Head, Main, NextScript } from 'next/document';

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        {/* Apply the remembered play-layout preference before first paint (no flash). */}
        <script
          dangerouslySetInnerHTML={{
            __html: "try{if(localStorage.getItem('arcade-layout')==='bar')document.documentElement.dataset.arcadeLayout='bar'}catch(e){}",
          }}
        />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
