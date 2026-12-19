Age Estimation and Facial Attribute Analysis Project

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