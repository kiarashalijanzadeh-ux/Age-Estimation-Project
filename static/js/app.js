(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const elements = {
    workspace: $("workspace"),
    resultStage: $("resultStage"),
    resultPhotoFrame: $("resultPhotoFrame"),
    resultPhoto: $("resultPhoto"),
    fileInput: $("fileInput"),
    browseButton: $("browseButton"),
    uploadZone: $("uploadZone"),
    previewCard: $("previewCard"),
    previewImage: $("previewImage"),
    previewName: $("previewName"),
    actionRow: $("actionRow"),
    analyzeButton: $("analyzeButton"),
    resetButton: $("resetButton"),
    removeImageButton: $("removeImageButton"),
    notice: $("notice"),
    cameraModal: $("cameraModal"),
    cameraVideo: $("cameraVideo"),
    openCameraButton: $("openCameraButton"),
    closeCameraButton: $("closeCameraButton"),
    cancelCameraButton: $("cancelCameraButton"),
    captureButton: $("captureButton"),
    ageValue: $("ageValue"),
    sexValue: $("sexValue"),
    emotionValue: $("emotionValue"),
    confidence: $("confidence"),
    eyeColorValue: $("eyeColorValue"),
    resultHeadline: $("resultHeadline"),
    resultDescription: $("resultDescription"),
    resultsDisclaimer: $("resultsDisclaimer")
  };

  const required = ["workspace", "resultStage", "resultPhotoFrame", "resultPhoto", "fileInput", "browseButton", "uploadZone", "previewCard", "previewImage",
    "previewName", "actionRow", "analyzeButton", "resetButton", "removeImageButton",
    "notice", "cameraModal", "cameraVideo", "openCameraButton", "closeCameraButton",
    "cancelCameraButton", "captureButton", "ageValue", "sexValue", "emotionValue",
    "confidence", "eyeColorValue", "resultHeadline", "resultDescription"];

  const missing = required.filter((key) => !elements[key]);
  if (missing.length) {
    console.error("AUREL AGE: Required template elements are missing:", missing);
    return;
  }

  const MAX_FILE_SIZE = 8 * 1024 * 1024;
  let selectedImage = null;
  let cameraStream = null;
  let requestSequence = 0;

  function showNotice(message, type = "warning") {
    elements.notice.replaceChildren();
    if (type === "success") {
      const icon = document.createElement("span");
      icon.className = "notice-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.2 4.2L19 7"/></svg>';
      elements.notice.appendChild(icon);
    }
    const copy = document.createElement("span");
    copy.textContent = message;
    elements.notice.appendChild(copy);
    elements.notice.className = `notice visible${type === "error" ? " error" : ""}${type === "success" ? " success" : ""}`;
  }

  function hideNotice() {
    elements.notice.replaceChildren();
    elements.notice.className = "notice";
  }

  function resetResults() {
    elements.ageValue.textContent = "—";
    elements.sexValue.textContent = "—";
    elements.emotionValue.textContent = "—";
    elements.confidence.textContent = "—";
    elements.eyeColorValue.textContent = "—";
    elements.resultHeadline.textContent = "Your result starts here";
    elements.resultDescription.textContent = "Add a portrait to prepare your analysis. Your local AI results will appear here.";
    if (elements.resultsDisclaimer) {
      elements.resultsDisclaimer.textContent = "Estimates are automated and may be inaccurate. Facial-expression labels do not establish a person's actual emotional state.";
    }
  }

  function setImage(dataUrl, fileName) {
    selectedImage = dataUrl;
    requestSequence += 1;
    elements.analyzeButton.disabled = false;
    elements.analyzeButton.textContent = "ANALYZE IMAGE";
    elements.previewImage.src = dataUrl;
    elements.resultPhoto.src = dataUrl;
    elements.resultPhotoFrame.hidden = false;
    elements.resultStage.classList.add("has-photo");
    elements.previewName.textContent = fileName || "Camera capture";
    elements.previewCard.classList.add("visible");
    elements.workspace.classList.add("has-image");
    elements.actionRow.classList.add("visible");
    elements.actionRow.setAttribute("aria-hidden", "false");
    resetResults();
    hideNotice();
  }

  function loadImage(file) {
    if (!file) return;
    hideNotice();
    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      showNotice("Please select a JPG, PNG, or WEBP image.", "error");
      elements.fileInput.value = "";
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      showNotice("Image size must be 8 MB or less.", "error");
      elements.fileInput.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      if (typeof event.target.result === "string") {
        setImage(event.target.result, file.name);
      } else {
        showNotice("The image could not be read. Please try another file.", "error");
      }
    };
    reader.onerror = () => showNotice("The image could not be loaded. Please try again.", "error");
    reader.readAsDataURL(file);
  }

  function removeImage() {
    selectedImage = null;
    requestSequence += 1;
    elements.fileInput.value = "";
    elements.previewImage.removeAttribute("src");
    elements.resultPhoto.removeAttribute("src");
    elements.resultPhotoFrame.hidden = true;
    elements.resultStage.classList.remove("has-photo");
    elements.previewName.textContent = "";
    elements.previewCard.classList.remove("visible");
    elements.workspace.classList.remove("has-image");
    elements.actionRow.classList.remove("visible");
    elements.actionRow.setAttribute("aria-hidden", "true");
    elements.analyzeButton.disabled = false;
    elements.analyzeButton.textContent = "ANALYZE IMAGE";
    resetResults();
    hideNotice();
  }

  function ageGroupFor(age) {
    if (age < 13) return "Child";
    if (age < 18) return "Teenager";
    if (age < 30) return "Young adult";
    if (age < 60) return "Adult";
    return "Older adult";
  }

  function displayResults(data) {
    elements.ageValue.textContent = `${data.age} years`;
    elements.sexValue.textContent = data.apparent_sex;
    elements.emotionValue.textContent = data.emotion;
    elements.confidence.textContent = `${Math.round(Number(data.emotion_confidence) * 100)}%`;
    elements.eyeColorValue.textContent = data.eye_color || "Unavailable";
    elements.resultHeadline.textContent = "Analysis completed";
    elements.resultDescription.textContent = `The model estimates an age of ${data.age} and identifies the visible facial expression as ${data.emotion.toLowerCase()} and estimates eye color as ${String(data.eye_color || "unavailable").toLowerCase()}.`;
    if (elements.resultsDisclaimer) {
      elements.resultsDisclaimer.textContent = "Age and eye color are estimates, not verified facts. Apparent sex is a binary model classification, and facial expression does not reveal a person's inner emotional state. Eye-color indicators are heuristic, not calibrated confidence.";
    }
  }

  async function analyzeImage() {
    if (!selectedImage) {
      showNotice("Please upload or capture a portrait before starting.", "error");
      return;
    }

    const requestId = ++requestSequence;
    elements.analyzeButton.disabled = true;
    elements.analyzeButton.textContent = "ANALYZING...";
    hideNotice();

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: selectedImage })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail || "The analysis could not be completed.");
      if (requestId !== requestSequence) return;
      displayResults(payload);
      showNotice("Analysis completed successfully.", "success");
    } catch (error) {
      if (requestId !== requestSequence) return;
      console.error("AUREL AGE analysis error:", error);
      showNotice(error.message || "Could not connect to the local analysis server.", "error");
    } finally {
      if (requestId === requestSequence) {
        elements.analyzeButton.disabled = false;
        elements.analyzeButton.textContent = "ANALYZE IMAGE";
      }
    }
  }

  async function openCamera() {
    hideNotice();
    if (!navigator.mediaDevices?.getUserMedia) {
      showNotice("Camera access is unavailable. Use HTTPS or localhost, or upload an image instead.", "error");
      return;
    }
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false
      });
      elements.cameraVideo.srcObject = cameraStream;
      elements.cameraModal.classList.add("active");
      elements.cameraModal.setAttribute("aria-hidden", "false");
      await elements.cameraVideo.play();
    } catch (error) {
      console.error("AUREL AGE camera error:", error);
      closeCamera();
      showNotice("Unable to access the camera. Check browser permissions or upload an image instead.", "error");
    }
  }

  function closeCamera() {
    if (cameraStream) {
      cameraStream.getTracks().forEach((track) => track.stop());
      cameraStream = null;
    }
    elements.cameraVideo.srcObject = null;
    elements.cameraModal.classList.remove("active");
    elements.cameraModal.setAttribute("aria-hidden", "true");
  }

  function capturePhoto() {
    const video = elements.cameraVideo;
    if (!video.videoWidth || !video.videoHeight) {
      showNotice("The camera is still loading. Please try again.", "error");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    context.save();
    context.translate(canvas.width, 0);
    context.scale(-1, 1);
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    context.restore();
    const imageData = canvas.toDataURL("image/jpeg", 0.92);
    closeCamera();
    setImage(imageData, "Camera capture.jpg");
  }

  elements.browseButton.addEventListener("click", () => elements.fileInput.click());
  elements.fileInput.addEventListener("change", (event) => loadImage(event.target.files[0]));
  elements.uploadZone.addEventListener("dragover", (event) => {
    event.preventDefault();
    elements.uploadZone.classList.add("drag-over");
  });
  elements.uploadZone.addEventListener("dragleave", (event) => {
    event.preventDefault();
    elements.uploadZone.classList.remove("drag-over");
  });
  elements.uploadZone.addEventListener("drop", (event) => {
    event.preventDefault();
    elements.uploadZone.classList.remove("drag-over");
    loadImage(event.dataTransfer?.files?.[0]);
  });

  elements.analyzeButton.addEventListener("click", analyzeImage);
  elements.resetButton.addEventListener("click", removeImage);
  elements.removeImageButton.addEventListener("click", removeImage);
  elements.openCameraButton.addEventListener("click", openCamera);
  elements.closeCameraButton.addEventListener("click", closeCamera);
  elements.cancelCameraButton.addEventListener("click", closeCamera);
  elements.captureButton.addEventListener("click", capturePhoto);
  elements.cameraModal.addEventListener("click", (event) => {
    if (event.target === elements.cameraModal) closeCamera();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && elements.cameraModal.classList.contains("active")) closeCamera();
  });

  resetResults();
  removeImage();
})();
