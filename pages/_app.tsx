import type { AppProps } from 'next/app';
import { JetBrains_Mono } from 'next/font/google';
import '../styles/global.css';

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '700', '800'],
  variable: '--font-tech',
});

function MyApp({ Component, pageProps }: AppProps) {
  return (
    <div className={jetbrainsMono.variable} style={{ display: 'contents' }}>
      <Component {...pageProps} />
    </div>
  );
}

export default MyApp;
