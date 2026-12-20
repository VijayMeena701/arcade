import React, { useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { COMING_SOON, GAME_GENRES, GAMES, type GameGenre } from '@/data/games';
import { UPCOMING, UPCOMING_COUNT } from '@/data/upcoming';
import BestScore from '@/components/arcade/BestScore';
import styles from '../components/arcade/Arcade.module.css';

type FilterGenre = 'ALL' | GameGenre;
type ViewMode = 'list' | 'grid';

const CornerMark = ({ corner }: { corner: string }) => (
  <span className={styles.cornerMark} data-corner={corner} />
);

const Home = () => {
  const [activeGenre, setActiveGenre] = useState<FilterGenre>('ALL');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('list');

  const genreCounts = useMemo(() => {
    const counts: Record<GameGenre, number> = {
      Arcade: 0,
      Shooter: 0,
      Puzzle: 0,
      'Cards & Board': 0,
      Strategy: 0,
    };
    for (const g of GAMES) counts[g.genre] += 1;
    return counts;
  }, []);

  const filteredGames = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAMES.filter((game) => {
      if (activeGenre !== 'ALL' && game.genre !== activeGenre) return false;
      if (!q) return true;
      return (
        game.title.toLowerCase().includes(q)
        || game.tagline.toLowerCase().includes(q)
        || game.genre.toLowerCase().includes(q)
      );
    });
  }, [activeGenre, query]);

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
          <div className={styles.topBarTag}>
            LOBBY — {filteredGames.length}/{GAMES.length + COMING_SOON.length} SLOTS
          </div>
        </header>

        <div className={styles.header}>
          <div className={styles.overline}>arcade.sys — lobby</div>
          <h1 className={styles.title}>ARCADE<span className={styles.cursor}>_</span></h1>
          <p className={styles.subtitle}>Insert coin · select cartridge</p>
        </div>

        <section className={styles.filterToolbar} aria-label="Filter games by genre">
          <div className={styles.genreBar} role="tablist" aria-label="Game genres">
            <button
              aria-selected={activeGenre === 'ALL'}
              className={`${styles.genreBtn} ${activeGenre === 'ALL' ? styles.genreActive : ''}`}
              onClick={() => setActiveGenre('ALL')}
              role="tab"
              type="button"
            >
              ALL <span>{GAMES.length}</span>
            </button>
            {GAME_GENRES.map((genre) => (
              <button
                aria-selected={activeGenre === genre}
                className={`${styles.genreBtn} ${activeGenre === genre ? styles.genreActive : ''}`}
                key={genre}
                onClick={() => setActiveGenre(genre)}
                role="tab"
                type="button"
              >
                {genre.toUpperCase()} <span>{genreCounts[genre]}</span>
              </button>
            ))}
          </div>

          <div className={styles.filterControls}>
            <div className={styles.searchWrap}>
              <input
                aria-label="Filter games by name"
                className={styles.searchInput}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="FILTER CARTRIDGES…"
                type="search"
                value={query}
              />
              {query && (
                <button
                  aria-label="Clear search"
                  className={styles.clearSearchBtn}
                  onClick={() => setQuery('')}
                  type="button"
                >
                  ×
                </button>
              )}
            </div>

            <div className={styles.viewToggle} role="group" aria-label="Layout view">
              <button
                className={viewMode === 'list' ? styles.viewActive : ''}
                onClick={() => setViewMode('list')}
                type="button"
              >
                LIST
              </button>
              <button
                className={viewMode === 'grid' ? styles.viewActive : ''}
                onClick={() => setViewMode('grid')}
                type="button"
              >
                GRID
              </button>
            </div>
          </div>
        </section>

        <main className={viewMode === 'grid' ? styles.gridList : styles.list}>
          {filteredGames.length === 0 ? (
            <div className={styles.emptyFilter}>
              <p>No cartridges matching your current filter.</p>
              <button
                onClick={() => { setActiveGenre('ALL'); setQuery(''); }}
                type="button"
              >
                RESET FILTERS
              </button>
            </div>
          ) : viewMode === 'list' ? (
            <>
              {filteredGames.map((game) => (
                <Link
                  key={game.id}
                  href={`/play/${game.id}`}
                  className={styles.row}
                  style={{ '--row-accent': game.accent } as React.CSSProperties}
                >
                  <span className={styles.rowIdx}>{game.index}</span>
                  <span>
                    <span className={styles.rowTitleWrap}>
                      <span className={styles.rowTitle}>{game.title}</span>
                      <span className={styles.genreBadge}>{game.genre}</span>
                    </span>
                    <span className={styles.rowTagline}>{game.tagline}</span>
                  </span>
                  <span className={styles.rowMeta}>{game.controls}</span>
                  <span className={styles.rowBest}><BestScore gameId={game.id} /></span>
                  <span className={styles.rowPlay}>PLAY &rarr;</span>
                </Link>
              ))}
              {activeGenre === 'ALL' && !query && COMING_SOON.map((game) => (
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
            </>
          ) : (
            filteredGames.map((game) => (
              <Link
                key={game.id}
                href={`/play/${game.id}`}
                className={styles.card}
                style={{ '--row-accent': game.accent } as React.CSSProperties}
              >
                <div className={styles.cardTop}>
                  <span className={styles.rowIdx}>{game.index}</span>
                  <span className={styles.genreBadge}>{game.genre}</span>
                </div>
                <div className={styles.cardBody}>
                  <span className={styles.rowTitle}>{game.title}</span>
                  <span className={styles.rowTagline}>{game.tagline}</span>
                </div>
                <div className={styles.cardFoot}>
                  <span className={styles.rowBest}><BestScore gameId={game.id} /></span>
                  <span className={styles.rowPlay}>PLAY &rarr;</span>
                </div>
              </Link>
            ))
          )}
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
