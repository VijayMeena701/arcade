import React from 'react';
import Head from 'next/head';
import styles from '../styles/SnakeGame.module.css';
import SnakeGame from '../components/SnakeGame';

const Home = () => {
  return (
    <>
      <Head>
        <title>Snake Game | Govardhan Portfolio</title>
        <meta name="description" content="A modern, responsive Snake game built with Next.js and React by Vijay G Meena." />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div className={styles.container}>
        <div className={styles.header}>
          <h1>Snake Game</h1>
          <p className={styles.subtitle}>A modern, responsive Snake game built with Next.js and React.<br/>By Vijay G Meena</p>
        </div>
        <SnakeGame />
        <footer className={styles.footer}>
          <span>© {new Date().getFullYear()} Vijay G Meena - <a href="https://github.com/VijayMeena701" target="_blank" rel="noopener noreferrer">GitHub</a></span>
        </footer>
      </div>
    </>
  );
};

export default Home;