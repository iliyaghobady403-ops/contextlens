// Fast, dependency-free token estimator. Real BPE tokenizers average ~4 chars/token
// for English & code; non-Latin scripts tokenize much denser. Each model family gets a
// calibration factor. Numbers are estimates (typically within ±10% of real tokenizers).
export function estimateTokens(text, factor = 1) {
  if (!text) return 0;
  let ascii = 0, other = 0, ws = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 32 || c === 9) ws++;
    else if (c < 128) ascii++;
    else if (c >= 0xd800 && c <= 0xdbff) { other++; i++; }
    else other++;
  }
  const t = (ascii + ws * 0.35) / 3.6 + other / 1.4;
  return Math.max(1, Math.round(t * factor));
}

export function formatTokens(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M";
  if (n >= 1e4) return Math.round(n / 1e3) + "k";
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

export function formatUSD(x) {
  if (x === 0) return "$0";
  if (x < 0.01) return "$" + x.toFixed(4);
  if (x < 1) return "$" + x.toFixed(3);
  return "$" + x.toFixed(2);
}
