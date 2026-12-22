Age Estimation and Facial Attribute Analysis Project
<<<<<<< HEAD
======================================================

Overview
--------
This project is a local web application for image-based facial analysis and
visual estimation. The frontend is built with HTML, CSS, and JavaScript, while
the backend API runs on Python and FastAPI.

Features
--------
1. Facial age estimation.
2. Apparent-sex estimation based on the model output.
3. Analysis of visible facial expression. This does not identify a person's
   actual internal emotional state or mental health.
4. Eye-color estimation using MediaPipe Face Landmarker and pixel-color
   analysis in the iris region.
5. Celebrity look-alike matching against a local reference-image collection
   using UniFace and ArcFace embeddings.
6. Outfit and style analysis through the Gemini API, returning scores and
   textual feedback.

Architecture and Technologies
-----------------------------
- Frontend: HTML, CSS, JavaScript
- Backend/API: Python and FastAPI
- Face detection and facial attributes: UniFace
- Face similarity: UniFace ArcFace and embedding comparison
- Eye-color estimation: OpenCV and MediaPipe Tasks Face Landmarker
- Style analysis: Google Gemini API through the google-genai package
- Development server: Uvicorn

Processing and Privacy
----------------------
Facial analysis, age estimation, visible-expression analysis, eye-color
estimation, and celebrity matching run locally on the computer hosting the
server. For outfit/style analysis, the image is sent to the Gemini service;
this feature therefore requires internet access and an API key. Avoid
submitting sensitive images or images of people without appropriate consent.

Requirements
------------
- Windows
- Python 3.11, 3.12, 3.13, or 3.14
- Internet access during first-time setup to install dependencies and download
  required model assets
- A Gemini API key to use the style-analysis feature

Installation and Running on Windows
-----------------------------------
1. Extract the ZIP archive.
2. Open the AUREL_AGE_UniFace_New_Template folder.
3. Copy .env.example to a new file named .env.
4. Add your own API key only to the local .env file:

   GEMINI_API_KEY=your_personal_api_key
   GEMINI_STYLE_MODEL=gemini-3.5-flash-lite

5. Run run.bat.
6. When setup completes, open:

   http://127.0.0.1:8000

API documentation:
http://127.0.0.1:8000/docs

Setup Notes
-----------
- run.bat creates or reuses a virtual environment in .venv and installs the
  project dependencies.
- The script selects an available compatible Python interpreter from versions
  3.11 through 3.14.
- The MediaPipe Face Landmarker model is downloaded into the models folder
  during the first setup.
- Some libraries may download their own model weights on first use.
- To stop the server, close the terminal window or press Ctrl+C.
- Never commit your real .env file to a public Git repository. It is listed
  in .gitignore.

Important Project Files
-----------------------
- index.html: Main web page and interface
- static/: CSS, JavaScript, sample images, and celebrity reference images
- backend.py: Facial-analysis and style-analysis API
- backend_style.py: API launcher with celebrity-matching routes
- celebrity_index.py: Celebrity embedding index and similarity search
- eye_color.py: Eye-color estimation
- data/celebrity_names.json: Maps reference-image filenames to display names
- requirements.txt: Python dependencies
- run.bat: Local setup and launch script for Windows
- .env.example: Template for environment variables
- models/README.txt: Information about the Face Landmarker model download

Limitations
-----------
- Age and eye-color outputs are estimates, not definitive measurements.
- Facial-expression analysis is based only on visible image cues and cannot
  determine a person's actual internal emotions.
- Celebrity matching reports algorithmic similarity to reference images; it
  does not verify a person's identity.
- Lighting, camera angle, image quality, and face size can affect results.
- Style analysis depends on Gemini availability, API-key validity, quota, and
  the selected model.

API Key Security
----------------
The real .env file is not included in this archive. To use Gemini, create a
local .env file and add your key there. Do not place API keys in frontend code,
images, README files, or Git commits. If a key has already been exposed
publicly, revoke it with the provider and create a replacement.

Licensing and Asset Rights
--------------------------
This package does not specify a license for the project code or image assets.
Before making the repository public, verify that you have permission to
redistribute the sample images, celebrity reference images, and third-party
dependencies. The presence of images in the project does not by itself grant
redistribution rights.
=======

A local web application for image-based facial analysis and visual estimation.

Features:
- Facial age estimation
- Apparent-sex estimation
- Visible facial-expression analysis (not a measure of internal emotional state)
- Eye-color estimation with MediaPipe Face Landmarker
- Celebrity look-alike matching against local reference images using UniFace and ArcFace
- Outfit and style analysis using the Gemini API

Technology stack: Python, FastAPI, HTML, CSS, JavaScript, UniFace, OpenCV, MediaPipe, and Google Gemini.

Requirements: Python 3.11–3.14. On Windows, run run.bat. To enable style analysis, create a local .env file based on .env.example and set GEMINI_API_KEY. Never commit your real API key to GitHub.

Limitations: Results are estimates. Celebrity matching does not verify identity, and visible-expression analysis cannot determine a person's actual internal emotions.
>>>>>>> b494ebfe0dc3023f290c9bfe6905254afa146594
