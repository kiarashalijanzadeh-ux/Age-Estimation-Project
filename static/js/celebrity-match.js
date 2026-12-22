(() => {
  "use strict";
  /* Celebrity look-alike: starts when the age analysis completes, reads the photo already shown in the result
     (#resultPhoto) and asks the local backend. app.js is not touched; this watches #resultHeadline instead. */
  const $ = (id) => document.getElementById(id);
  const box = $("celebMatch"), statusEl = $("celebStatus"), grid = $("celebGrid"), note = $("celebNote");
  const headline = $("resultHeadline"), photo = $("resultPhoto");
  if (!box || !statusEl || !grid || !headline || !photo) return;

  const api = (url, options) => fetch(url, options).catch(() => { throw new Error("Cannot reach the local server. Keep run.bat open, then analyze again."); });
  let token = 0, timer = 0;
  const say = (text) => { statusEl.textContent = text; statusEl.hidden = !text; };
  const wait = (ms) => new Promise((resolve) => { timer = setTimeout(resolve, ms); });

  function reset() {
    token++; clearTimeout(timer);
    box.hidden = true; grid.replaceChildren(); note.hidden = true; say("");
  }

  async function waitForIndex(my) {
    for (;;) {
      const res = await api("/api/celebrity-match/status");
      if (res.status === 404) throw new Error("Look-alike needs the updated launcher: start the site with run.bat (backend_style).");
      const state = await res.json();
      if (my !== token) return false;
      if (state.ready) return true;
      if (state.error) throw new Error(state.error);
      say(state.total ? `Preparing the celebrity index (first run only)… ${state.done} / ${state.total}` + (state.eta ? ` · about ${state.eta < 90 ? state.eta + " s" : Math.round(state.eta / 60) + " min"} left` : "") : "Preparing the celebrity index (first run only)…");
      await wait(1500);
      if (my !== token) return false;
    }
  }

  function render(matches) {
    grid.replaceChildren();
    matches.forEach((m, i) => {
      const card = document.createElement("figure");
      card.className = "cm-card" + (i === 0 ? " is-top" : "");
      card.style.animationDelay = `${i * 90}ms`;
      const img = Object.assign(document.createElement("img"), { src: m.photo, alt: "", width: 256, height: 256, loading: "lazy" });
      const cap = document.createElement("figcaption");
      const label = document.createElement("small"), name = document.createElement("strong");
      label.textContent = i === 0 ? "Closest match" : "Also close";
      name.textContent = m.name;
      cap.append(label, name); card.append(img, cap); grid.append(card);
    });
    note.hidden = !matches.length;
    say(matches.length ? "" : "No look-alike could be computed for this photo.");
  }

  async function run() {
    const my = ++token;
    box.hidden = false; grid.replaceChildren(); note.hidden = true;
    const image = photo.currentSrc || photo.src;
    if (!/^data:image\//.test(image)) { say("The photo is not available for the look-alike step."); return; }
    say("Finding your closest celebrity matches…");
    try {
      if (!(await waitForIndex(my))) return;
      say("Finding your closest celebrity matches…");
      const res = await api("/api/celebrity-match", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image }) });
      const data = await res.json().catch(() => ({}));
      if (my !== token) return;
      if (!res.ok) { say(typeof data.detail === "string" ? data.detail : "The look-alike match is unavailable right now."); return; }
      render(data.matches || []);
    } catch (err) {
      if (my === token) say(err && err.message ? err.message : "The look-alike match is unavailable right now.");
    }
  }

  let last = "";
  new MutationObserver(() => {
    const text = headline.textContent.trim();
    if (text === last) return;
    last = text;
    if (text === "Analysis completed") run(); else reset();
  }).observe(headline, { childList: true, characterData: true, subtree: true });
})();
