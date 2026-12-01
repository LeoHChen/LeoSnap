// Finds a quiet place to end a page inside a band of RGBA pixel rows.
// Returns the number of leading rows to keep on the current page, or -1 when
// every row is busy (for example inside a photograph).
export function findBreakRow(data, width, rows, minRun = Math.max(2, Math.round(width / 480))) {
  if (!(width > 1 && rows > 0) || data.length < width * rows * 4) return -1;
  const edges = new Uint32Array(rows);
  let least = Infinity;
  for (let y = 0; y < rows; y++) {
    let count = 0;
    let i = y * width * 4;
    for (let x = 1; x < width; x++, i += 4) {
      if (Math.abs(data[i] - data[i + 4]) + Math.abs(data[i + 1] - data[i + 5]) + Math.abs(data[i + 2] - data[i + 6]) > 24) count++;
    }
    edges[y] = count;
    if (count < least) least = count;
  }
  // Rows between lines of text share the lowest count of colour changes: zero on
  // a plain background, or a small constant where borders and columns cross.
  if (least > width * 0.05) return -1;
  for (const needed of [minRun, 1]) {
    for (let end = rows; end > 0;) {
      if (edges[end - 1] > least) { end--; continue; }
      let start = end - 1;
      while (start > 0 && edges[start - 1] <= least) start--;
      if (end - start >= needed) return end === rows ? rows : Math.ceil((start + end) / 2);
      end = start;
    }
  }
  return -1;
}
