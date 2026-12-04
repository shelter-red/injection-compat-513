import {readFile, writeFile, rename} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {bandOf, dotCommand, gridSvg, matrixCenter} from '../src/matrix-svg.js';

// Restrict packing to plain, noninteractive circles made by our generator.
// Each complete evidence anchor is consumed as one token and copied verbatim.
const elements = /<a\b[^>]*>[\s\S]*?<\/a>|<circle\b[^>]*\/>/g;
const plain = /^<circle data-r="(\d+)" data-c="(\d+)" data-color="([a-z_]+)" data-legend="[0-8]?" cx="([\d.]+)" cy="([\d.]+)" r="2\.14" fill="(#[\da-fA-F]{6}|url\(#dark-stripe\))"\/>$/;

export function compactMatrix(html) {
  const matrix = html.match(gridSvg);
  if (!matrix) throw new Error('Matrix SVG not found');
  if (matrix[0].includes('data-dot-band=')) return html;
  const bands = new Map();
  const marker = '<!--packed-dots-->';
  let first = true;
  const svg = matrix[0].replace(elements, tag => {
    const found = tag.match(plain);
    if (!found) return tag;
    const [,r,c,color,x,y,fill] = found;
    const center = matrixCenter(+r,+c);
    if (Number(x)!==Number(center.x) || Number(y)!==Number(center.y)) {
      throw new Error(`Unexpected glyph coordinates at row ${r}, column ${c}`);
    }
    const band = bandOf(+r), key = `${band}/${color}/${fill}`;
    if (!bands.has(key)) bands.set(key,{band,color,fill,points:[]});
    bands.get(key).points.push(dotCommand(center.x,center.y));
    if (!first) return '';
    first = false;
    return marker;
  });
  const paths = Array.from(bands.values(), ({band,color,fill,points}) =>
    `<path data-dot-band="${band}" data-ink="${color}" fill="none" stroke="${fill}" stroke-width="4.28" stroke-linecap="round" d="${points.join('')}"/>`
  ).join('');
  return html.slice(0,matrix.index) + svg.replace(marker,()=>paths) + html.slice(matrix.index+matrix[0].length);
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const [input,output]=process.argv.slice(2);
  if (!input || !output) throw new Error('Usage: node scripts/compact-matrix.mjs INPUT.html OUTPUT.html');
  const original=await readFile(input,'utf8');
  const packed=compactMatrix(original);
  const temporary=`${output}.tmp-${process.pid}`;
  await writeFile(temporary,packed,{flag:'wx'});
  await rename(temporary,output);
  console.log(`Matrix paths: ${(packed.match(/<path data-dot-band=/g)??[]).length}. HTML bytes: ${Buffer.byteLength(original)} → ${Buffer.byteLength(packed)}.`);
}
