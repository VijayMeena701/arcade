/**
 * Pure Wordle mechanics: the shared word bank, guess evaluation,
 * and the hint engine — a feedback-consistent candidate filter with a
 * positional-frequency guess ranker. The suggester never sees the answer;
 * it only consumes the same public feedback the player can see.
 */

export type TileMark = 'correct' | 'present' | 'absent';

export const WORD_BANK = `
about above abuse actor acute adapt adept admit adopt adult after again agent agree ahead
alarm album alert alley allow alone along alter amend among angel anger angle angry ankle
apart apple apply arena argue arise armor aroma array aside asset audio audit avoid awake
award aware awful bacon badge badly baker basic basis beach began begin being below bench
berry birth black blame blank blind block blood bloom board boast bonus booth bound brain
brand brave bread break breed brick bride brief bring broad broke brown brush build built
bunch buyer cable candy carry catch cause chain chair charm chart chase cheap check cheer
chess chest chief child chill choir civil claim class clean clear clerk click cliff climb
clock close cloud coach coast coral count court cover craft crash cream crime crisp cross
crowd crown crude cruel curve cycle daily dance dated dealt death debut delay depth devil
diary dirty doubt dozen draft drama drawn dream dress drill drink drive eager early earth
eight elite empty enemy enjoy enter entry equal error essay event every exact exist extra
faith false fancy fault favor feast fence fever fiber field fifth fifty fight final first
flame flash fleet floor focus force forge forth found frame fresh front fruit funny giant
given glass globe glory going grace grade grain grand grant grape grass great green greet
grief grind gross group grown guard guess guest guide habit happy harsh heart heavy hence
hobby honey honor horse hotel house human humor ideal image imply index inner input issue
ivory jolly joint judge juice known label labor large laser later laugh layer learn lease
least leave legal lemon level light limit local logic loose lucky lunch magic major maker
march match maybe mayor media metal might minor model money month moral motor mount mouse
mouth movie music naive nerve never night noble noise north noted novel nurse occur ocean
offer often order other ought outer owner paint panel panic paper party peace phase phone
photo piano piece pilot pitch place plain plane plant plate point pound power press price
pride prime print prior prize proof proud prove queen quick quiet quite radio raise range
rapid ratio reach ready refer relax reply right rival river rocky rough round route royal
ruler rural scale scene scope score sense serve seven shade shake shape share sharp sheep
sheet shelf shell shift shine shirt shock shoot shore short shown sight since skill sleep
slice slide small smart smile smoke solid solve sorry sound south space speak speed spend
spent split sport stage stain stand start state steam steel stick still stock stone store
story strip study stuff style sugar suite super sweet table taken taste teach teeth thank
theme there these thick thing think third those three throw tight tired title today topic
total touch tough tower track trade trail train treat trend trial trust truth twice under
union unity until upper upset urban usage usual valid value video visit vital voice waste
watch water wheel whale wheat where which while white whole whose woman women world worry
worse worst worth would write wrong wrote young youth adieu arose crane crate irate
slate stare trace tears soare cigar rebut sissy eerie erase roars
`;

export const WORDS = WORD_BANK.trim().split(/\s+/);
export const WORD_SET = new Set(WORDS);

export const evaluateGuess = (answer: string, guess: string): TileMark[] => {
  const marks: TileMark[] = Array(5).fill('absent');
  const remaining = new Map<string, number>();

  for (let index = 0; index < 5; index++) {
    if (guess[index] === answer[index]) {
      marks[index] = 'correct';
    } else {
      remaining.set(answer[index], (remaining.get(answer[index]) ?? 0) + 1);
    }
  }

  for (let index = 0; index < 5; index++) {
    if (marks[index] === 'correct') continue;
    const available = remaining.get(guess[index]) ?? 0;
    if (available > 0) {
      marks[index] = 'present';
      remaining.set(guess[index], available - 1);
    }
  }
  return marks;
};

export interface GuessFeedback {
  guess: string;
  marks: TileMark[];
}

const marksEqual = (a: TileMark[], b: TileMark[]): boolean =>
  a.length === b.length && a.every((mark, i) => mark === b[i]);

/**
 * All words consistent with every feedback row so far — the information
 * a perfect player could derive purely from the board.
 */
export const filterCandidates = (
  words: string[],
  history: GuessFeedback[],
): string[] =>
  words.filter((word) =>
    history.every(({ guess, marks }) => marksEqual(evaluateGuess(word, guess), marks)),
  );

export interface WordleHint {
  word: string;
  /** Candidates consistent with all feedback so far (before this guess). */
  remaining: number;
  /** True when the suggestion is itself a possible answer. */
  isCandidate: boolean;
}

/**
 * Suggest the strongest next guess given the public feedback history.
 * Ranks every bank word by positional letter frequency across the remaining
 * candidates plus a coverage bonus for distinct letters, preferring actual
 * candidates on ties. Never inspects the hidden answer.
 */
export const suggestWordleGuess = (
  words: string[],
  history: GuessFeedback[],
): WordleHint | null => {
  const candidates = filterCandidates(words, history);
  if (candidates.length === 0) return null;

  const unguessed = candidates.filter(
    (word) => !history.some(({ guess }) => guess === word),
  );
  if (candidates.length <= 3) {
    const pick = unguessed[0] ?? candidates[0];
    return { word: pick, remaining: candidates.length, isCandidate: true };
  }

  // Positional letter frequencies across candidates
  const posFreq: Map<string, number>[] = Array.from({ length: 5 }, () => new Map());
  const globalFreq = new Map<string, number>();
  for (const word of candidates) {
    const seen = new Set<string>();
    for (let i = 0; i < 5; i++) {
      const ch = word[i];
      posFreq[i].set(ch, (posFreq[i].get(ch) ?? 0) + 1);
      if (!seen.has(ch)) {
        globalFreq.set(ch, (globalFreq.get(ch) ?? 0) + 1);
        seen.add(ch);
      }
    }
  }

  const candidateSet = new Set(candidates);
  const alreadyGuessed = new Set(history.map(({ guess }) => guess));
  let bestWord: string | null = null;
  let bestScore = -Infinity;

  for (const word of words) {
    if (alreadyGuessed.has(word)) continue;
    let score = 0;
    const distinct = new Set(word);
    for (let i = 0; i < 5; i++) {
      score += posFreq[i].get(word[i]) ?? 0;
    }
    for (const ch of distinct) {
      score += 0.25 * (globalFreq.get(ch) ?? 0);
    }
    // Repeated letters carry less information
    score -= (5 - distinct.size) * 3;
    if (candidateSet.has(word)) score += 1;

    if (score > bestScore) {
      bestScore = score;
      bestWord = word;
    }
  }

  if (!bestWord) return null;
  return {
    word: bestWord,
    remaining: candidates.length,
    isCandidate: candidateSet.has(bestWord),
  };
};
