// Driver for the diff-speed entry: reads every case from /input/cases.json (a JSON array of
// {id, input}), answers each one alone with run() from solve.js, and writes /output/answers.json:
// a JSON array of the answers, one per case and in the cases' order. Runs on Node 22, standard
// library only, no dependencies. Outside a container MAKEFUN_INPUT_DIR and MAKEFUN_OUTPUT_DIR
// stand in for /input and /output.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';

// V8's incremental marking off, set before solve.js is imported so all of its work runs under it
// (the house baseline runs with --no-incremental-marking, and an entry may tune V8's flags too).
setFlagsFromString('--no-incremental-marking');

const { run } = (await import(new URL('./solve.js', import.meta.url).href)) as { run: (input: unknown) => unknown };

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The cases, parsed from the buffer directly (no intermediate string of the whole file).
const cases = JSON.parse(readFileSync(join(INPUT_DIR, 'cases.json')) as unknown as string) as { id: string; input: unknown }[];

// One JSON string per answer. An answer needs escaping only when it holds a control character, a
// double quote or a backslash; then the plain JSON.stringify of that one answer stands in.
function quote(s: string): string {
  let dirty = false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x20 || c === 0x22 || c === 0x5c) { dirty = true; break; }
  }
  return dirty ? JSON.stringify(s) : `\"${s}\"`;
}

const answers = new Array<string>(cases.length * 2 + 1);
answers[0] = '[';
for (let i = 0; i < cases.length; i++) {
  answers[i * 2 + 1] = quote(String(run(cases[i].input)));
  answers[i * 2 + 2] = i + 1 < cases.length ? ',' : '';
}
answers[cases.length * 2] = ']';
writeFileSync(join(OUTPUT_DIR, 'answers.json'), answers.join(''));
