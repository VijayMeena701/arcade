import dynamic from 'next/dynamic';

const Flappy = dynamic(() => import('./Flappy'), { ssr: false });

export default Flappy;
