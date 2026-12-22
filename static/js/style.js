(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const ageTab = $("ageModeTab");
  const styleTab = $("styleModeTab");
  const agePane = $("ageModePane");
  const stylePane = $("styleModePane");
  if (!ageTab || !styleTab || !agePane || !stylePane) return;

  function switchMode(mode) {
    const isStyle = mode === "style";
    agePane.hidden = isStyle;
    stylePane.hidden = !isStyle;
    ageTab.classList.toggle("active", !isStyle);
    styleTab.classList.toggle("active", isStyle);
    ageTab.setAttribute("aria-selected", String(!isStyle));
    styleTab.setAttribute("aria-selected", String(isStyle));
  }
  ageTab.addEventListener("click", () => switchMode("age"));
  styleTab.addEventListener("click", () => switchMode("style"));

  const el = {
    workspace: $("styleWorkspace"), file: $("styleFileInput"), browse: $("styleBrowseButton"),
    upload: $("styleUploadZone"), previewCard: $("stylePreviewCard"), preview: $("stylePreviewImage"),
    name: $("stylePreviewName"), action: $("styleActionRow"), analyze: $("styleAnalyzeButton"),
    reset: $("styleResetButton"), remove: $("styleRemoveImageButton"), notice: $("styleNotice"),
    photoFrame: $("styleResultPhotoFrame"), photo: $("styleResultPhoto"), stage: $("styleResultStage"),
    headline: $("styleResultHeadline"), description: $("styleResultDescription"),
    overview: $("styleScoreOverview"), overall: $("styleOverallScore"), type: $("styleTypeValue"),
    grid: $("styleResultGrid"), insights: $("styleInsights"), strengths: $("styleStrengths"),
    improvements: $("styleImprovements"), detail: $("styleDescription")
  };
  const required = Object.entries(el).filter(([key, value]) => !value && !["reset"].includes(key)).map(([key]) => key);
  if (required.length) { console.error("AUREL AGE style UI is missing elements:", required); return; }

  const MAX_BYTES = 8 * 1024 * 1024;
  let selectedImage = null;
  let sequence = 0;

  function notice(message, error = false, success = false) {
    el.notice.replaceChildren();
    if (success) {
      const icon = document.createElement("span");
      icon.className = "notice-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.2 4.2L19 7"/></svg>';
      el.notice.appendChild(icon);
    }
    const copy = document.createElement("span");
    copy.textContent = message;
    el.notice.appendChild(copy);
    el.notice.className = `notice visible${error ? " error" : ""}${success ? " success" : ""}`;
  }
  function clearNotice() { el.notice.replaceChildren(); el.notice.className = "notice"; }
  function resetResults() {
    el.photo.removeAttribute("src");
    el.photoFrame.hidden = true;
    el.stage.classList.remove("has-photo");
    el.headline.textContent = "Your style result starts here";
    el.description.textContent = "Upload an outfit photo to receive a structured style assessment.";
    el.overview.hidden = true;
    el.grid.replaceChildren();
    el.insights.hidden = true;
    el.strengths.replaceChildren();
    el.improvements.replaceChildren();
    el.detail.textContent = "";
  }
  function setImage(data, filename) {
    selectedImage = data;
    sequence += 1;
    el.preview.src = data;
    el.photo.src = data;
    el.photoFrame.hidden = false;
    el.stage.classList.add("has-photo");
    el.name.textContent = filename || "Selected outfit";
    el.previewCard.classList.add("visible");
    el.workspace.classList.add("has-image");
    el.action.classList.add("visible");
    el.action.setAttribute("aria-hidden", "false");
    el.analyze.disabled = false;
    el.analyze.textContent = "ANALYZE STYLE";
    resetResults();
    el.photo.src = data;
    el.photoFrame.hidden = false;
    el.stage.classList.add("has-photo");
    clearNotice();
  }
  function loadFile(file) {
    if (!file) return;
    clearNotice();
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      notice("Please select a JPG, PNG, or WEBP image.", true); el.file.value = ""; return;
    }
    if (file.size > MAX_BYTES) {
      notice("Image size must be 8 MB or less.", true); el.file.value = ""; return;
    }
    const reader = new FileReader();
    reader.onload = (event) => typeof event.target.result === "string"
      ? setImage(event.target.result, file.name)
      : notice("The image could not be read. Please try another file.", true);
    reader.onerror = () => notice("The image could not be loaded. Please try again.", true);
    reader.readAsDataURL(file);
  }
  function removeImage() {
    selectedImage = null; sequence += 1; el.file.value = "";
    el.preview.removeAttribute("src"); el.name.textContent = "";
    el.previewCard.classList.remove("visible"); el.workspace.classList.remove("has-image");
    el.action.classList.remove("visible"); el.action.setAttribute("aria-hidden", "true");
    el.analyze.disabled = false; el.analyze.textContent = "ANALYZE STYLE";
    resetResults(); clearNotice();
  }
  function addListItems(target, items) {
    target.replaceChildren();
    (Array.isArray(items) ? items : []).forEach((item) => {
      const li = document.createElement("li"); li.textContent = String(item); target.appendChild(li);
    });
    if (!target.children.length) {
      const li = document.createElement("li"); li.textContent = "No additional notes provided."; target.appendChild(li);
    }
  }
  function renderResults(data) {
    const labels = {
      color_coordination: "Color coordination",
      outfit_combination: "Outfit combination",
      style_consistency: "Style consistency",
      accessories: "Accessories",
      outfit_presentation: "Outfit presentation"
    };
    el.headline.textContent = "Style analysis completed";
    el.description.textContent = "Your outfit has been reviewed using the visible details in the uploaded image.";
    el.overall.textContent = `${data.overall_score} / 100`;
    el.type.textContent = `Style type · ${data.style_type}`;
    el.overview.hidden = false;
    el.grid.replaceChildren();
    Object.entries(labels).forEach(([key, label]) => {
      const value = data.scores?.[key];
      const card = document.createElement("div");
      const isApplicable = value !== null && value !== undefined && Number.isFinite(Number(value));
      const numericScore = isApplicable ? Math.max(0, Math.min(100, Number(value))) : null;
      card.className = `style-score-cell${isApplicable ? "" : " is-na"}`;
      const title = document.createElement("span"); title.textContent = label;
      const score = document.createElement("strong");
      score.textContent = isApplicable ? `${numericScore}/100` : "Not applicable";
      card.append(title, score);
      if (isApplicable) {
        const track = document.createElement("span"); track.className = "score-track";
        track.setAttribute("role", "meter"); track.setAttribute("aria-label", `${label} score`);
        track.setAttribute("aria-valuemin", "0"); track.setAttribute("aria-valuemax", "100");
        track.setAttribute("aria-valuenow", String(numericScore));
        const fill = document.createElement("i"); fill.style.setProperty("--score-width", `${numericScore}%`);
        track.appendChild(fill); card.appendChild(track);
      }
      el.grid.appendChild(card);
    });
    addListItems(el.strengths, data.strengths);
    addListItems(el.improvements, data.improvements);
    el.detail.textContent = data.description || "";
    el.insights.hidden = false;
  }
  async function analyze() {
    if (!selectedImage) { notice("Please upload an outfit image before starting.", true); return; }
    const current = ++sequence;
    el.analyze.disabled = true; el.analyze.textContent = "ANALYZING STYLE..."; clearNotice();
    try {
      const response = await fetch("/api/style-analyze", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: selectedImage })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail || "Style analysis could not be completed.");
      if (current !== sequence) return;
      renderResults(payload);
      notice("Style analysis completed successfully.", false, true);
    } catch (error) {
      if (current !== sequence) return;
      console.error("AUREL AGE style analysis error:", error);
      notice(error.message || "Could not connect to the style-analysis service.", true);
    } finally {
      if (current === sequence) { el.analyze.disabled = false; el.analyze.textContent = "ANALYZE STYLE"; }
    }
  }

  el.browse.addEventListener("click", () => el.file.click());
  el.file.addEventListener("change", (event) => loadFile(event.target.files?.[0]));
  el.upload.addEventListener("dragover", (event) => { event.preventDefault(); el.upload.classList.add("drag-over"); });
  el.upload.addEventListener("dragleave", (event) => { event.preventDefault(); el.upload.classList.remove("drag-over"); });
  el.upload.addEventListener("drop", (event) => { event.preventDefault(); el.upload.classList.remove("drag-over"); loadFile(event.dataTransfer?.files?.[0]); });
  el.analyze.addEventListener("click", analyze);
  el.remove.addEventListener("click", removeImage);
  if (el.reset) el.reset.addEventListener("click", removeImage);
  removeImage();
})();
