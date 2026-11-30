import { readFileSync, writeFileSync } from 'node:fs';

const { blocks, connections } = JSON.parse(
  readFileSync(new URL('./_creative-power-graph.json', import.meta.url), 'utf8'),
);

const byId = new Map(blocks.map((b) => [String(b.id), b]));
const outs = new Map();
for (const c of connections) {
  const from = String(c.from);
  if (!outs.has(from)) outs.set(from, []);
  outs.get(from).push(String(c.to));
}

function walk(id, seen = new Set(), path = []) {
  if (seen.has(id)) return path;
  seen.add(id);
  const b = byId.get(id);
  if (b) path.push(b);
  for (const next of outs.get(id) || []) walk(next, seen, path);
  return path;
}

const SKIP_IN_OUTPUT = new Set([
  '1482236',
  '1482348',
  '1482291',
  '1482292',
  '1482293',
  '1507439',
  '1863088',
]);

const path = walk('1482236');
const learn = path.filter(
  (b) =>
    !SKIP_IN_OUTPUT.has(String(b.id)) &&
    (b.cls === 'delayed-flowchart-block' ||
      (b.cls === 'operation-flowchart-block' &&
        /Открыт|Письмо|Эпилог|Бонус|комплекс/i.test(b.name))),
);

writeFileSync(
  new URL('./_creative-power-path.json', import.meta.url),
  JSON.stringify({ path: learn, fullCount: path.length }, null, 2),
);
console.log('path blocks', learn.length);
console.log(learn.map((b) => `${b.id}\t${b.name}`).join('\n'));