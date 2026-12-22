(() => {
  "use strict";
  /* Sample photos: one click loads a photo into the existing upload flow by setting the same <input type="file">
     and firing its change event, so validation, preview and analysis behave exactly like a normal upload.
     app.js and style.js are not touched. The photos and captions come from /static/samples/samples.json. */
  const $ = (id) => document.getElementById(id);
  const panes = {
    age: { input: "fileInput", zone: "uploadZone", title: "Try a sample photo", hint: "Click one to load it, then press Analyze" },
    style: { input: "styleFileInput", zone: "styleUploadZone", title: "Try a sample outfit", hint: "Click one to load it, then press Analyze" }
  };

  fetch("/static/samples/samples.json")
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error("no samples"))))
    .then((data) => Object.keys(panes).forEach((key) => build(key, data[key] || [])))
    .catch(() => {}); // samples are optional: without the manifest the page simply has no sample strip

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };

  function build(key, items) {
    const cfg = panes[key], input = $(cfg.input), zone = $(cfg.zone);
    if (!input || !zone || !items.length) return;
    const box = el("section", "sp"), head = el("div", "sp-head"), list = el("div", "sp-list");
    box.setAttribute("aria-label", cfg.title);
    head.append(el("h4", "", cfg.title), el("span", "", cfg.hint));
    items.forEach((item) => {
      const button = el("button", "sp-item"), cap = el("span", "sp-cap");
      button.type = "button";
      button.setAttribute("aria-pressed", "false");
      button.title = item.age ? `${item.name}, age ${item.age}` : item.name;
      const img = Object.assign(new Image(), { src: item.thumb, alt: "", width: 96, height: 96, loading: "lazy" });
      cap.append(el("strong", "", item.name));
      if (item.age) cap.append(el("small", "", `Age ${item.age}`));
      button.append(img, cap);
      button.addEventListener("click", () => pick(key, input, item, button, list));
      list.append(button);
    });
    box.append(head, list);
    zone.insertAdjacentElement("afterend", box);
  }

  async function pick(key, input, item, button, list) {
    list.classList.add("is-loading");
    try {
      const blob = await (await fetch(item.file)).blob();
      const file = new File([blob], `${item.id}.jpg`, { type: "image/jpeg" });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      list.querySelectorAll(".sp-item").forEach((node) => node.setAttribute("aria-pressed", String(node === button)));
    } catch (err) { /* the normal upload path stays available */ } finally { list.classList.remove("is-loading"); }
  }
})();
