/* Access gate: type the code with LEGO bricks (or the keyboard). The server checks it; nothing of the app loads before. */
(function () {
  const el = document.getElementById("gate"), slots = document.getElementById("gate-slots"), bricks = document.getElementById("gate-bricks");
  const enter = document.getElementById("gate-enter"), del = document.getElementById("gate-del"), msg = document.getElementById("gate-msg");
  const COLORS = ["#d01012", "#0055bf", "#f2cd37", "#237841", "#fe8a18", "#3b2f8f", "#00a3da", "#e4adc8"];
  const ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"], MAX = 24;
  const colOf = (c) => COLORS[(c.charCodeAt(0) * 7) % COLORS.length];
  const light = (c) => ["#f2cd37", "#e4adc8"].includes(c);
  const cube = (ch) => {
    const c = colOf(ch), dx = 14, dy = -10, X = 3, Y = 22, W = 46, H = 38;
    const stud = (u, v) => { const cx = X + 11 + u * 24 + v * dx * 0.5, cy = Y - 1 + v * dy * 0.5 - 0.5;
      return `<g><path d="M${cx - 7} ${cy} v-5 a7 3.2 0 0 0 14 0 v5 a7 3.2 0 0 1 -14 0z" fill="${c}"/><path d="M${cx - 7} ${cy} v-5 a7 3.2 0 0 0 14 0 v5 a7 3.2 0 0 1 -14 0z" fill="url(#bs)"/>`
        + `<ellipse cx="${cx}" cy="${cy - 5}" rx="7" ry="3.2" fill="${c}"/><ellipse cx="${cx}" cy="${cy - 5}" rx="7" ry="3.2" fill="#fff" opacity=".25"/>`
        + `<ellipse cx="${cx}" cy="${cy - 5}" rx="3.6" ry="1.6" fill="#000" opacity=".35"/><ellipse cx="${cx - 3.2}" cy="${cy - 6}" rx="1.6" ry=".6" fill="#fff" opacity=".75"/></g>`; };
    const hole = (hx) => `<g><circle cx="${hx}" cy="${Y + 13}" r="5.2" fill="#000" opacity=".22"/><circle cx="${hx}" cy="${Y + 13}" r="4.2" fill="${c}"/><circle cx="${hx}" cy="${Y + 13}" r="4.2" fill="#000" opacity=".18"/>`
      + `<circle cx="${hx}" cy="${Y + 13}" r="2.6" fill="#000" opacity=".55"/></g>`;
    return `<svg class="gbk${light(c) ? " lt" : ""}" viewBox="2 8 64 56" aria-hidden="true">
      <defs><linearGradient id="bs" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".25"/><stop offset=".35" stop-color="#fff" stop-opacity=".18"/><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>
      <linearGradient id="bf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".25" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".16"/></linearGradient></defs>
      <polygon points="${X + W},${Y} ${X + W + dx},${Y + dy} ${X + W + dx},${Y + H + dy} ${X + W},${Y + H}" fill="${c}"/><polygon points="${X + W},${Y} ${X + W + dx},${Y + dy} ${X + W + dx},${Y + H + dy} ${X + W},${Y + H}" fill="#000" opacity=".32"/>
      <polygon points="${X},${Y} ${X + W},${Y} ${X + W + dx},${Y + dy} ${X + dx},${Y + dy}" fill="${c}"/><polygon points="${X},${Y} ${X + W},${Y} ${X + W + dx},${Y + dy} ${X + dx},${Y + dy}" fill="#fff" opacity=".22"/>
      ${stud(0, 1)}${stud(1, 1)}${stud(0, 0)}${stud(1, 0)}
      <rect x="${X}" y="${Y}" width="${W}" height="${H}" rx="1.5" fill="${c}"/><rect x="${X}" y="${Y}" width="${W}" height="${H}" rx="1.5" fill="url(#bf)"/>
      ${hole(X + 9)}${hole(X + W - 9)}
      <rect x="${X}" y="${Y + H - 3}" width="${W}" height="3" fill="#000" opacity=".2"/>
      <text x="${X + W / 2}" y="${Y + 19}" text-anchor="middle" class="gbk-l">${ch}</text>
    </svg>`; };

  bricks.innerHTML = ROWS.map((r) => `<div class="gate-row">${[...r].map((ch) => `<button type="button" class="gbrick" data-c="${ch}" aria-label="${ch}">${cube(ch)}</button>`).join("")}</div>`).join("");
  let code = "", busy = false;
  const render = () => {
    slots.innerHTML = [...code].map((ch) => `<span class="slot on">${cube(ch)}</span>`).join("");
    el.classList.toggle("ready", code.length > 0);
  };
  const say = (t, err) => { msg.textContent = t; msg.classList.toggle("err", !!err); };
  const add = (ch) => { if (busy || code.length >= MAX) return; code += ch; say(""); render(); };
  const back = () => { if (busy) return; code = code.slice(0, -1); render(); };
  async function submit() {
    if (busy || !code) return; busy = true; say("Checking…");
    try {
      const r = await fetch("/api/gate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pw: code }), credentials: "same-origin" });
      if (r.ok) { say(""); el.classList.add("solved"); setTimeout(() => location.reload(), 500); return; }
      const j = await r.json().catch(() => ({}));
      say(r.status === 429 ? `Too many tries. Try again in ${j.retryIn || 15} min.` : "Wrong code.", true);
    } catch { say("Network error. Try again.", true); }
    slots.classList.add("shake"); setTimeout(() => { slots.classList.remove("shake"); code = ""; render(); busy = false; }, 450);
  }
  bricks.addEventListener("click", (e) => { const b = e.target.closest(".gbrick"); if (b) { add(b.dataset.c); b.classList.add("tap"); setTimeout(() => b.classList.remove("tap"), 120); } });
  slots.addEventListener("click", back);
  del.addEventListener("click", back);
  enter.addEventListener("click", submit);
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Backspace") { e.preventDefault(); back(); return; }
    if (e.key === "Enter") { submit(); return; }
    const k = e.key.toUpperCase(); if (/^[A-Z]$/.test(k)) add(k);
  });
  render();
})();
