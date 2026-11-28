// Renders text as letters built from little studded bricks (5x7 pixel font -> inline SVG).
const F = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10011", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["111", "010", "010", "010", "010", "010", "111"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  " ": ["00", "00", "00", "00", "00", "00", "00"],
};

const PALETTE = ["#d01012", "#0055bf", "#f2cd37", "#237841", "#fe8a18", "#a0a5a9", "#3b2f8f"];
let uid = 0;

/** Letters built from realistic little bricks. Each brick is a <g class="b"> so CSS can animate it in. */
export function brickText(text, px = 3, seed = 1, variety = false) {
  const glyphs = [...text.toUpperCase()].map((c) => F[c] || F[" "]);
  const STUD = Math.max(1, px * 0.42), H = 7 * px + STUD;
  const id = `bt${++uid}`;
  let x = 0, out = "", n = 0;
  const rnd = (k) => { const v = Math.sin((k + seed * 97) * 12.9898) * 43758.5453; return v - Math.floor(v); };
  for (const g of glyphs) {
    const w = g[0].length;
    for (let r = 0; r < 7; r++) for (let c = 0; c < w; c++) {
      if (g[r][c] !== "1") continue;
      const X = x + c * px, Y = STUD + r * px, s = px - 0.35, k = n++;
      const col = PALETTE[Math.floor(rnd(k) * PALETTE.length)];
      const dx = ((rnd(k + 0.3) - 0.5) * 40).toFixed(1), dy = (-12 - rnd(k + 0.6) * 26).toFixed(1), rot = ((rnd(k + 0.9) - 0.5) * 140).toFixed(0);
      const top = r === 0 || g[r - 1][c] !== "1";
      out += `<g class="b" style="--c:${col};--dx:${dx}px;--dy:${dy}px;--r:${rot}deg;--d:${Math.round(rnd(k + 1.2) * 260)}ms">`
        + (top ? `<rect class="s" x="${X + s * 0.2}" y="${Y - STUD}" width="${s * 0.6}" height="${STUD + 0.5}" rx="${STUD * 0.35}"/><rect class="sh" x="${X + s * 0.27}" y="${Y - STUD + 0.25}" width="${s * 0.18}" height="${STUD * 0.7}" rx="${STUD * 0.2}"/>` : "")
        + (variety && rnd(k + 2.1) > 0.62
            ? (rnd(k + 3.3) > 0.5
                ? `<circle class="f" cx="${X + s / 2}" cy="${Y + s / 2}" r="${s / 2}"/>`
                : `<path class="f" d="M${X} ${Y + s}V${Y + s * 0.45}Q${X} ${Y} ${X + s * 0.55} ${Y}H${X + s}V${Y + s}Z"/>`)
            : `<rect class="f" x="${X}" y="${Y}" width="${s}" height="${s}" rx="${px * 0.12}"/>`)
        + `<rect class="g" x="${X}" y="${Y}" width="${s}" height="${s}" rx="${px * 0.12}" fill="url(#${id})"/>`
        + `<rect class="e" x="${X}" y="${Y + s * 0.74}" width="${s}" height="${s * 0.26}" rx="${px * 0.08}"/></g>`;
    }
    x += (w + 1) * px;
  }
  const W = x - px;
  const defs = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient></defs>`;
  return `<svg class="bt" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${defs}${out}</svg>`;
}

export function brickify(selector, px) {
  document.querySelectorAll(selector).forEach((el, i) => {
    const label = el.textContent.trim();
    el.setAttribute("aria-label", label);
    // smooth label at rest; on hover bricks fly in, then dissolve back into the smooth label
    el.innerHTML = `<span class="t">${label}</span>${brickText(label, px, i + 1)}`;
    el.addEventListener("mouseenter", () => { el.classList.remove("build"); void el.offsetWidth; el.classList.add("build"); });
    el.addEventListener("animationend", (e) => { if (e.target.classList?.contains("t")) el.classList.remove("build"); });
  });
}
