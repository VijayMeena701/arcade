import dynamic from 'next/dynamic';

const Breakout = dynamic(() => import('./Breakout'), { ssr: false });

export default Breakout;
