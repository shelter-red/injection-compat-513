// Shared by the offline SVG packer and the Worker. Coordinates are in the
// printed matrix's SVG viewBox. A round zero-length subpath is a filled dot.
export function matrixCenter(row, column) {
  return { x: (10 + (column - 0.5) * 6.14).toFixed(2), y: ((row - 0.5) * 7.16).toFixed(2) };
}
export const bandOf = row => Math.floor((row - 1) / 16);
export const dotCommand = (x, y) => `M${x} ${y}h0`;
export const gridSvg = /<svg\b[^>]*\bclass="matrix"[^>]*>[\s\S]*?<\/svg>/;

// Unchanged bands are passed through without visiting their individual cells.
export function removePackedDots(svg, revisions) {
  const cut = new Map();
  for (const rev of revisions) {
    const row = Math.max(rev.a, rev.b), column = Math.min(rev.a, rev.b);
    const band = bandOf(row), {x, y} = matrixCenter(row, column);
    if (!cut.has(band)) cut.set(band, new Set());
    cut.get(band).add(dotCommand(x, y));
  }
  // Changed bands fall back to their amended vector paths at all zoom levels.
  svg = svg.replace(/<image data-static-band="(\d+)"[^>]*\/>/g, (image, band) => cut.has(Number(band)) ? '' : image);
  return svg.replace(/<path data-dot-band="(\d+)"[^>]* d="([^"]*)"\/>/g, (tag, band, commands) => {
    const positions = cut.get(Number(band));
    if (!positions) return tag;
    const d = commands.replace(/M[\d.]+ [\d.]+h0/g, cmd => positions.has(cmd) ? '' : cmd);
    return d ? tag.replace(' data-blit="1"', '').replace(` d="${commands}"`, ` d="${d}"`) : '';
  });
}
