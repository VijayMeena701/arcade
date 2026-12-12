import React, { useSyncExternalStore } from 'react';

const scoreKey = (gameId: string) => `arcade-best-${gameId}`;

export const readBest = (gameId: string): number => {
  try {
    return Number(localStorage.getItem(scoreKey(gameId))) || 0;
  } catch {
    return 0;
  }
};

// No live updates needed — scores only change on the game pages
const subscribe = () => () => {};
const getServerSnapshot = () => 0;

const BestScore = ({ gameId }: { gameId: string }) => {
  const best = useSyncExternalStore(
    subscribe,
    () => readBest(gameId),
    getServerSnapshot
  );

  return <span>{best > 0 ? String(best).padStart(4, '0') : '----'}</span>;
};

export default BestScore;
