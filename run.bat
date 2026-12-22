@echo off
setlocal EnableExtensions
cd /d "%~dp0"

title Age Estimation Project - Local AI Setup

echo ============================================================
echo          AGE ESTIMATION PROJECT - LOCAL AI SETUP
echo ============================================================
echo.

rem Reuse the existing virtual environment when it uses Python 3.11-3.14.
if exist ".venv\Scripts\python.exe" (
    ".venv\Scripts\python.exe" -c "import sys; raise SystemExit(0 if (3, 11) <= sys.version_info[:2] < (3, 15) else 1)"
    if errorlevel 1 (
        echo The existing virtual environment is outside the supported range.
        echo Recreating the virtual environment...
        rmdir /s /q ".venv"
    )
)

rem Prefer the newest compatible interpreter installed on this computer.
if not exist ".venv\Scripts\python.exe" (
    echo Looking for Python 3.14, 3.13, 3.12, or 3.11...

    py -3.14 -m venv .venv >nul 2>&1
    if errorlevel 1 (
        if exist ".venv" rmdir /s /q ".venv"
        py -3.13 -m venv .venv >nul 2>&1
    )

    if errorlevel 1 (
        if exist ".venv" rmdir /s /q ".venv"
        py -3.12 -m venv .venv >nul 2>&1
    )

    if errorlevel 1 (
        if exist ".venv" rmdir /s /q ".venv"
        py -3.11 -m venv .venv >nul 2>&1
    )

    if errorlevel 1 (
        if exist ".venv" rmdir /s /q ".venv"
        python -c "import sys; raise SystemExit(0 if (3, 11) <= sys.version_info[:2] < (3, 15) else 1)" >nul 2>&1
        if not errorlevel 1 python -m venv .venv
    )

    if errorlevel 1 goto setup_error
    if not exist ".venv\Scripts\python.exe" goto setup_error
)

call ".venv\Scripts\activate.bat"
if errorlevel 1 goto setup_error

echo.
echo [1/5] Checking the active Python version...
python --version
python -c "import sys; raise SystemExit(0 if (3, 11) <= sys.version_info[:2] < (3, 15) else 1)"
if errorlevel 1 goto setup_error

echo.
echo [2/5] Updating pip...
python -m pip install --upgrade pip
if errorlevel 1 goto setup_error

echo.
echo [3/5] Installing project dependencies...
python -m pip install --upgrade -r requirements.txt
if errorlevel 1 goto setup_error

echo.
echo [4/5] Installing CPU-only PyTorch for the emotion model...
python -m pip install --upgrade torch --index-url https://download.pytorch.org/whl/cpu
if errorlevel 1 goto setup_error

echo.
echo [5/5] Verifying packages and preparing the eye-analysis model...
python -c "import fastapi, cv2, onnxruntime, torch, uniface, google.genai, dotenv, mediapipe; print('FastAPI:', fastapi.__version__); print('OpenCV:', cv2.__version__); print('ONNX Runtime:', onnxruntime.__version__); print('PyTorch:', torch.__version__); print('UniFace:', getattr(uniface, '__version__', 'installed')); print('MediaPipe:', getattr(mediapipe, '__version__', 'installed')); print('Gemini SDK: installed')"
if errorlevel 1 goto setup_error

python -c "from eye_color import ensure_face_landmarker_model; print('Face Landmarker model:', ensure_face_landmarker_model())"
if errorlevel 1 (
    echo.
    echo The Face Landmarker model could not be downloaded.
    echo Check your internet connection and run this file again.
    goto setup_error
)

echo.
echo ============================================================
echo Setup completed successfully.
echo Website: http://127.0.0.1:8000
echo API docs: http://127.0.0.1:8000/docs
echo Keep this window open while using the website.
echo ============================================================
echo.

python -m uvicorn backend_style:app --host 127.0.0.1 --port 8000
goto end

:setup_error
echo.
echo SETUP OR STARTUP FAILED.
echo Review the error messages above.
echo Confirm that Python 3.11, 3.12, 3.13, or 3.14 is installed and internet access is available.
echo.
pause
exit /b 1

:end
pause
