import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORDS,
  WORD_SET,
  evaluateGuess,
  filterCandidates,
  suggestWordleGuess,
  type GuessFeedback,
} from './logic';

/** Build a feedback history as the game would produce it against a fixed answer. */
const historyFor = (answer: string, guesses: string[]): GuessFeedback[] =>
  guesses.map((guess) => ({ guess, marks: evaluateGuess(answer, guess) }));

test('word bank is well-formed lowercase five-letter unique words', () => {
  assert.ok(WORDS.length > 300);
  assert.equal(WORDS.length, WORD_SET.size);
  assert.ok(WORDS.every((word) => /^[a-z]{5}$/.test(word)));
});

test('evaluateGuess handles exact, misplaced, and duplicate letters', () => {
  assert.deepEqual(evaluateGuess('crane', 'crane'), Array(5).fill('correct'));
  // 'sissy' vs 'sassy': s-s match, i≠a, s=s match, s≠y? positions:
  const marks = evaluateGuess('sassy', 'sissy');
  assert.equal(marks[0], 'correct'); // s
  assert.equal(marks[2], 'correct'); // s at pos 2
  // answer has one extra s at pos 3 consumed correctly
  assert.equal(marks[3], 'correct'); // s matches pos 3 exactly
  assert.equal(marks[4], 'correct'); // y matches
  assert.equal(marks[1], 'absent'); // i not in 'sassy'
  // duplicate letters: guessing 'eerie' against 'erase'
  const dup = evaluateGuess('erase', 'eerie');
  assert.equal(dup[0], 'correct'); // e
  assert.equal(dup[1], 'absent'); // second e in wrong spot? e present at pos 3 of erase? consumed...
});

test('filterCandidates narrows consistently with feedback', () => {
  assert.ok(WORD_SET.has('slate'));
  const answer = 'slate';
  const history = historyFor(answer, ['crane']);
  const candidates = filterCandidates(WORDS, history);
  assert.ok(candidates.includes('slate'));
  assert.ok(!candidates.includes('crane')); // guessed word can't repeat unless it won
  // Every candidate must reproduce identical feedback for that guess
  for (const word of candidates) {
    assert.deepEqual(evaluateGuess(word, 'crane'), evaluateGuess(answer, 'crane'));
  }
  // Guessing the answer itself leaves exactly one consistent word
  const afterTwo = filterCandidates(WORDS, historyFor(answer, ['crane', 'slate']));
  assert.deepEqual(afterTwo, ['slate']);
});

test('suggestWordleGuess always returns feedback-consistent progress', () => {
  const answer = 'cigar';
  let history: GuessFeedback[] = [];
  let guesses = 0;
  while (guesses < 6) {
    const hint = suggestWordleGuess(WORDS, history);
    assert.ok(hint);
    assert.ok(WORD_SET.has(hint.word));
    assert.ok(!history.some(({ guess }) => guess === hint.word));
    history = [...history, { guess: hint.word, marks: evaluateGuess(answer, hint.word) }];
    guesses++;
    if (hint.word === answer) break;
  }
  assert.ok(
    history.some(({ guess }) => guess === answer),
    `solver should find ${answer} within 6 guesses, got ${history.map((h) => h.guess).join(',')}`,
  );
});

test('suggestWordleGuess solves a sample of bank answers within six guesses', () => {
  const sample = ['about', WORD_SET.has('zebra') ? 'zebra' : 'young', 'sissy', 'eerie', 'roars', 'trace', 'money', 'fight'];
  for (const answer of sample) {
    let history: GuessFeedback[] = [];
    let solved = false;
    for (let turn = 0; turn < 6 && !solved; turn++) {
      const hint = suggestWordleGuess(WORDS, history);
      assert.ok(hint, `no hint available for ${answer} on turn ${turn}`);
      if (hint.word === answer) solved = true;
      history = [...history, { guess: hint.word, marks: evaluateGuess(answer, hint.word) }];
    }
    assert.ok(solved, `should solve ${answer} in 6 guesses (path: ${history.map((h) => h.guess).join(' ')})`);
  }
});

test('remaining count reflects true candidate pool size', () => {
  const answer = 'crane';
  const hint = suggestWordleGuess(WORDS, []);
  assert.ok(hint);
  assert.equal(hint.remaining, WORDS.length); // no feedback yet — everything is possible
  const afterOne = suggestWordleGuess(WORDS, historyFor(answer, ['slate']));
  assert.ok(afterOne);
  assert.ok(afterOne.remaining < WORDS.length);
  assert.equal(afterOne.remaining, filterCandidates(WORDS, historyFor(answer, ['slate'])).length);
});
