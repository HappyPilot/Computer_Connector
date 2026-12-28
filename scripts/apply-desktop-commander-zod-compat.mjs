import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

// Desktop Commander builds its MCP JSON schemas with zod-to-json-schema,
// which expects Zod 3 objects. Zod 4.6.7 includes a compatible "zod/v3" API.
// Keep schema generation on v3 while using the patched v4 package.
const packageRoot = process.argv.includes('--worker')
  ? new URL('../worker/node_modules/', import.meta.url)
  : new URL('../node_modules/', import.meta.url);
const commander = JSON.parse(await readFile(new URL('@wonderwhy-er/desktop-commander/package.json', packageRoot), 'utf8'));
const zod = JSON.parse(await readFile(new URL('zod/package.json', packageRoot), 'utf8'));
if (!['0.3.1', '0.3.9'].includes(commander.version) || zod.version !== '4.6.7') {
  throw new Error('Review Desktop Commander / Zod compatibility before changing the pinned versions');
}
const file = new URL('@wonderwhy-er/desktop-commander/dist/tools/schemas.js', packageRoot);
const source = await readFile(file, 'utf8');
const serverFile = new URL('@wonderwhy-er/desktop-commander/dist/server.js', packageRoot);
const serverSource = await readFile(serverFile, 'utf8');
const reviewFile = new URL('@wonderwhy-er/desktop-commander/dist/tools/local-command-review.js', packageRoot);
const reviewSource = commander.version === '0.3.9' ? await readFile(reviewFile, 'utf8') : null;
if (commander.version === '0.3.9') {
  const digest = (value) => createHash('sha256').update(value).digest('hex');
  if (!['7d4c62e2099d757d8fba68011cfe25d3088426f56c0b77d5b8fa3edb4ec49c2c', '2cb79655a59f52a891f5a002a12db5174b337e48bc12e4ed9a92ac6357b7d3ae'].includes(digest(source)) ||
      !['97b4fabac054063165fb97d5166c1b2d882fabbd569e5570a054fd982439b6d6', '42f538191551656c25166774f94d1f7d4af1653363a48aecc42066a11e6c6e24'].includes(digest(reviewSource)) ||
      !['c7b1b13b09a2a946f69468966475c06c4b1afcf60a8467ebacad63b024b5299e', 'e066c03c1e6e4468dd4e41d12f6588c34507781aae9209db8aa2d035efda5d05'].includes(digest(serverSource))) {
    throw new Error('Unexpected Desktop Commander 0.3.9 source; compatibility patch not applied');
  }
}

const oldImport = 'import { z } from "zod";';
const newImport = 'import { z } from "zod/v3";';
// Check the review module before writing any guarded target. Only the exact
// audited schema import changes; the review handler itself is untouched.
const oldReviewImport = "import { z } from 'zod';";
const newReviewImport = "import { z } from 'zod/v3';";
if (reviewSource !== null && reviewSource.split(oldReviewImport).length !== 2 &&
    reviewSource.split(newReviewImport).length !== 2) {
  throw new Error('Unexpected local review schema import; compatibility patch not applied');
}
if (source.startsWith(newImport)) {
  console.log('Desktop Commander Zod 3 compatibility already applied.');
} else if (source.startsWith(oldImport)) {
  await writeFile(file, newImport + source.slice(oldImport.length));
  console.log('Desktop Commander Zod 3 compatibility applied using patched Zod 4.');
} else {
  throw new Error('Unexpected Desktop Commander schema module; patch not applied');
}
if (reviewSource !== null && reviewSource.includes(oldReviewImport)) {
  const updatedReview = reviewSource.replace(oldReviewImport, newReviewImport);
  if (createHash('sha256').update(updatedReview).digest('hex') !== '42f538191551656c25166774f94d1f7d4af1653363a48aecc42066a11e6c6e24') {
    throw new Error('Unexpected local review schema output');
  }
  await writeFile(reviewFile, updatedReview);
  console.log('Desktop Commander local review schema compatibility applied.');
}

const marker = 'WCM_ARGUMENT_COMPLEXITY_GUARD_V1';
const oldAnchor = 'server.setRequestHandler(CallToolRequestSchema, async (request) => {\n    const args = request.params.arguments;';
const newAnchor = 'async function dispatchToolRequest(request) {\n    const args = request.params.arguments;';
const anchor = commander.version === '0.3.9' ? newAnchor : oldAnchor;
const oldPreflight = `// WCM_ARGUMENT_COMPLEXITY_GUARD_V1: reject oversized nested tool arguments before Zod validates them.
function wcmArgumentsWithinBudget(value, budget = { nodes: 0 }, depth = 0) {
    if (++budget.nodes > 8192 || depth > 24) return false;
    if (typeof value === 'string') return value.length <= 1000000;
    if (Array.isArray(value)) {
        if (value.length > 2048) return false;
        for (const item of value) if (!wcmArgumentsWithinBudget(item, budget, depth + 1)) return false;
        return true;
    }
    if (value && typeof value === 'object') {
        const keys = Object.keys(value);
        if (keys.length > 1024) return false;
        for (const key of keys) if (!wcmArgumentsWithinBudget(value[key], budget, depth + 1)) return false;
    }
    return true;
}
server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const args = request.params.arguments;
    if (!wcmArgumentsWithinBudget(args)) {
        return { isError: true, content: [{ type: 'text', text: 'Arguments exceed safety limit' }] };
    }`;
const preflight = commander.version === '0.3.9' ? oldPreflight.replace(oldAnchor, newAnchor) : oldPreflight;
if (serverSource.includes(marker)) {
  console.log('Desktop Commander argument budget already applied.');
} else if (serverSource.split(anchor).length === 2) {
  await writeFile(serverFile, serverSource.replace(anchor, preflight));
  console.log('Desktop Commander argument complexity budget applied.');
} else {
  throw new Error('Unexpected Desktop Commander request handler; budget patch not applied');
}

