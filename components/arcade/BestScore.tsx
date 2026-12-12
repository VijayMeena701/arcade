import React, { useEffect, useState } from 'react';

const scoreKey = (gameId: string) => `arcade-best-${gameId}`;

export const readBest = (gameId: string): number => {
  try {
    return Number(localStorage.getItem(scoreKey(gameId))) || 0;
  } catch {
    return 0;
  }
};

const BestScore = ({ gameId }: { gameId: string }) => {
  const [best, setBest] = useState<number | null>(null);

  useEffect(() => {
    setBest(readBest(gameId));
  }, [gameId]);

  if (best === null) return <span>····</span>;
  return <span>{best > 0 ? String(best).padStart(4, '0') : '----'}</span>;
};

export default BestScore;
