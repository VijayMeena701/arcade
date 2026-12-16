import React from 'react';
import Head from 'next/head';
import { GetStaticProps, GetStaticPaths } from 'next';
import { GAMES, getGame, type GameDef } from '@/data/games';
import GameShell from '@/components/arcade/GameShell';

interface PlayPageProps {
  gameId: string;
}

const PlayGame = ({ gameId }: PlayPageProps) => {
  const game: GameDef | undefined = getGame(gameId);
  if (!game) return null;

  return (
    <>
      <Head>
        <title>{`${game.title} | Arcade`}</title>
        <meta name="description" content={game.description} />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#0a1420" />
      </Head>
      <GameShell game={game} />
    </>
  );
};

export const getStaticPaths: GetStaticPaths = () => ({
  paths: GAMES.map((g) => ({ params: { game: g.id } })),
  fallback: false,
});

export const getStaticProps: GetStaticProps<PlayPageProps> = ({ params }) => ({
  props: { gameId: params?.game as string },
});

export default PlayGame;
