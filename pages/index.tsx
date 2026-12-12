import React from 'react';
import Head from 'next/head';
import { JetBrains_Mono } from 'next/font/google';
import styles from '../styles/SnakeGame.module.css';
import SnakeGame from '../components/SnakeGame';

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '700', '800'],
  variable: '--font-tech',
});

const Home = () => {
  return (
    <>
      <Head>
        <title>Snake Game | Govardhan Portfolio</title>
        <meta name="description" content="A modern, responsive Snake game built with Next.js and React by Vijay G Meena." />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#0a1420" />
      </Head>
      <div className={`${styles.container} ${jetbrainsMono.variable}`}>
        <span className={styles.cornerMark} data-corner="tl" />
        <span className={styles.cornerMark} data-corner="tr" />
        <span className={styles.cornerMark} data-corner="bl" />
        <span className={styles.cornerMark} data-corner="br" />

        <div className={styles.bgDecor} aria-hidden="true">
          <div className={styles.bgGrid} />
        </div>

        <header className={styles.header}>
          <div className={styles.overline}>snake.sys — rev 2.0</div>
          <h1 className={styles.title}>SNAKE<span className={styles.cursor}>_</span></h1>
          <p className={styles.subtitle}>Grid survival protocol // eat · grow · survive</p>
        </header>

        <SnakeGame />

        <footer className={styles.footer}>
          <span>&copy; {new Date().getFullYear()} Vijay G Meena</span>
          <a href="https://github.com/VijayMeena701" target="_blank" rel="noopener noreferrer">github</a>
        </footer>
      </div>
    </>
  );
};

export default Home;
