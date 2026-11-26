import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function walk(source, destination, visit) {
  for (const entry of fs.readdirSync(source, {recursive: true, withFileTypes: true})) {
    if (!entry.isFile()) continue;
    const from = path.join(entry.parentPath, entry.name);
    visit(from, path.join(destination, path.relative(source, from)));
  }
}

// The staged assets are read-only inputs to Astro.
export function stageStatic(source, destination) {
  walk(source, destination, (from, to) => {
    fs.mkdirSync(path.dirname(to), {recursive: true});
    try {
      fs.linkSync(from, to);
    } catch (error) {
      if (error.code !== 'EXDEV') throw error;
      fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
    }
  });
}

// Release space for EdgeOne's packaging pass. Only deduplicate identical
// binary assets. The HTML postprocessor can still rewrite its own copies.
function deduplicateOutput(source, destination) {
  walk(source, destination, (from, to) => {
    if (!/\.(?:avif|gif|jpe?g|mp4|png|webm|webp|woff2|zip)$/i.test(from)) return;
    const original = fs.statSync(from);
    const output = fs.statSync(to, {throwIfNoEntry: false});
    if (!output || original.dev !== output.dev || original.ino === output.ino || original.size !== output.size) return;
    if (!fs.readFileSync(from).equals(fs.readFileSync(to))) return;
    const temporary = to + '.relink';
    fs.linkSync(from, temporary);
    try {
      fs.renameSync(temporary, to);
    } finally {
      fs.rmSync(temporary, {force: true});
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  deduplicateOutput('site/public', process.env.GALLERY_OUTDIR || 'dist');
}
