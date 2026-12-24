import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import ts from 'typescript';

const outDir = mkdtempSync(join(tmpdir(), 'arcade-tests-'));

try {
  const root = process.cwd();
  const entries = [
    resolve(root, 'games/freecell/logic.ts'),
    resolve(root, 'games/freecell/logic.test.ts'),
    resolve(root, 'games/blackjack/logic.ts'),
    resolve(root, 'games/blackjack/logic.test.ts'),
    resolve(root, 'games/chess/logic.ts'),
    resolve(root, 'games/chess/ai.ts'),
    resolve(root, 'games/chess/logic.test.ts'),
    resolve(root, 'games/2048/logic.ts'),
    resolve(root, 'games/2048/logic.test.ts'),
    resolve(root, 'games/pinball/physics.ts'),
    resolve(root, 'games/pinball/logic.test.ts'),
    resolve(root, 'games/rushhour/logic.ts'),
    resolve(root, 'games/rushhour/levels.ts'),
    resolve(root, 'games/rushhour/logic.test.ts'),
    resolve(root, 'games/pipemania/logic.ts'),
    resolve(root, 'games/pipemania/logic.test.ts'),
    resolve(root, 'games/tetris/logic.ts'),
    resolve(root, 'games/tetris/logic.test.ts'),
    resolve(root, 'games/drmario/logic.ts'),
    resolve(root, 'games/drmario/logic.test.ts'),
    resolve(root, 'games/wordle/logic.ts'),
    resolve(root, 'games/wordle/logic.test.ts'),
  ];
  const program = ts.createProgram(entries, {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    moduleResolution: ts.ModuleResolutionKind.Node10,
    outDir,
    strict: true,
    esModuleInterop: true,
    skipLibCheck: true,
    types: ['node'],
    noEmitOnError: true,
  });

  const emitResult = program.emit();
  const diagnostics = [...ts.getPreEmitDiagnostics(program), ...emitResult.diagnostics];
  if (diagnostics.length > 0) {
    const host = {
      getCanonicalFileName: (fileName) => fileName,
      getCurrentDirectory: () => root,
      getNewLine: () => '\n',
    };
    console.error(ts.formatDiagnosticsWithColorAndContext(diagnostics, host));
  }

  if (emitResult.emitSkipped || diagnostics.some((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)) {
    process.exitCode = 1;
  } else {
    const testFiles = [
      join(outDir, 'freecell/logic.test.js'),
      join(outDir, 'blackjack/logic.test.js'),
      join(outDir, 'chess/logic.test.js'),
      join(outDir, '2048/logic.test.js'),
      join(outDir, 'pinball/logic.test.js'),
      join(outDir, 'rushhour/logic.test.js'),
      join(outDir, 'pipemania/logic.test.js'),
      join(outDir, 'tetris/logic.test.js'),
      join(outDir, 'drmario/logic.test.js'),
      join(outDir, 'wordle/logic.test.js'),
      join(outDir, 'games/freecell/logic.test.js'),
      join(outDir, 'games/blackjack/logic.test.js'),
      join(outDir, 'games/chess/logic.test.js'),
      join(outDir, 'games/2048/logic.test.js'),
      join(outDir, 'games/pinball/logic.test.js'),
      join(outDir, 'games/rushhour/logic.test.js'),
      join(outDir, 'games/pipemania/logic.test.js'),
      join(outDir, 'games/tetris/logic.test.js'),
      join(outDir, 'games/drmario/logic.test.js'),
      join(outDir, 'games/wordle/logic.test.js'),
    ].filter((candidate) => existsSync(candidate));

    if (testFiles.length !== 10) {
      console.error('Could not find all compiled test outputs:', testFiles);
      process.exitCode = 1;
    } else {
      const result = spawnSync(process.execPath, ['--test', ...testFiles], { stdio: 'inherit' });
      process.exitCode = result.status ?? 1;
    }
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
