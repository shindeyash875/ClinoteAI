@echo off
cd /d "%~dp0"
echo Starting ClinoteAI at http://localhost:8085/
echo Keep this window open while using ClinoteAI.
python -c "import requests" >nul 2>&1
if errorlevel 1 (
  echo Installing the required Python dependency...
  python -m pip install -r requirements.txt
  if errorlevel 1 (
    echo Dependency installation failed. Please check Python and internet access.
    pause
    exit /b 1
  )
)
python server.py
echo.
echo The server stopped. See the error above.
pause
