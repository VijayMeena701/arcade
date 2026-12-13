import React from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { GAMES, COMING_SOON } from '@/data/games';
import { UPCOMING, UPCOMING_COUNT } from '@/data/upcoming';
import BestScore from '@/components/arcade/BestScore';
import styles from '../components/arcade/Arcade.module.css';

const CornerMark = ({ corner }: { corner: string }) => (
  <span className={styles.cornerMark} data-corner={corner} />
);

const Home = () => {
  return (
    <>
      <Head>
        <title>Arcade | Vijay G Meena</title>
        <meta name="description" content="A collection of classic arcade games rebuilt for the web. Play Snake and more." />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#0a1420" />
      </Head>
      <div className={styles.page}>
        <CornerMark corner="tl" />
        <CornerMark corner="tr" />
        <CornerMark corner="bl" />
        <CornerMark corner="br" />
        <div className={styles.bgGrid} />

        <header className={styles.topBar}>
          <span className={styles.logo}>ARCADE.SYS</span>
          <div className={styles.topBarTag}>LOBBY — {GAMES.length + COMING_SOON.length} SLOTS</div>
        </header>

        <div className={styles.header}>
          <div className={styles.overline}>arcade.sys — lobby</div>
          <h1 className={styles.title}>ARCADE<span className={styles.cursor}>_</span></h1>
          <p className={styles.subtitle}>Insert coin · select cartridge</p>
        </div>

        <main className={styles.list}>
          {GAMES.map((game) => (
            <Link
              key={game.id}
              href={`/play/${game.id}`}
              className={styles.row}
              style={{ '--row-accent': game.accent } as React.CSSProperties}
            >
              <span className={styles.rowIdx}>{game.index}</span>
              <span>
                <span className={styles.rowTitle}>{game.title}</span>
                <span className={styles.rowTagline}>{game.tagline}</span>
              </span>
              <span className={styles.rowMeta}>{game.controls}</span>
              <span className={styles.rowBest}><BestScore gameId={game.id} /></span>
              <span className={styles.rowPlay}>PLAY &rarr;</span>
            </Link>
          ))}
          {COMING_SOON.map((game) => (
            <div key={game.index} className={`${styles.row} ${styles.rowSoon}`}>
              <span className={styles.rowIdx}>{game.index}</span>
              <span>
                <span className={styles.rowTitle}>{game.title}</span>
                <span className={styles.rowTagline}>In development</span>
              </span>
              <span className={styles.rowMeta}>—</span>
              <span className={styles.rowBest}>----</span>
              <span className={styles.rowPlay}>SOON</span>
            </div>
          ))}
        </main>

        <section className={styles.roadmap}>
          <div className={styles.roadmapHeader}>
            {'///'} ROADMAP — {UPCOMING_COUNT} GAMES IN DEVELOPMENT
          </div>
          {UPCOMING.map((cat) => (
            <div key={cat.category} className={styles.roadmapCat}>
              <div className={styles.roadmapCatTitle}>{cat.category}</div>
              <div className={styles.roadmapGames}>
                {cat.games.map((name) => (
                  <span key={name} className={styles.chip}>{name}</span>
                ))}
              </div>
            </div>
          ))}
        </section>

        <footer className={styles.footer}>
          <span suppressHydrationWarning>&copy; {new Date().getFullYear()} Vijay G Meena</span>
          <a href="https://github.com/VijayMeena701" target="_blank" rel="noopener noreferrer">github</a>
        </footer>
      </div>
    </>
  );
};

export default Home;
