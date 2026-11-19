@echo off
chcp 65001 >nul
setlocal
rem runee app starter: python small server on localhost, then opens the browser
set PORT=8780
cd /d "%~dp0.."
where python >nul 2>nul
if errorlevel 1 (
  where py >nul 2>nul
  if errorlevel 1 (
    echo.
    echo  파이썬을 찾지 못했어요. 파이썬(python.org)이 설치돼 있어야 해요.
    echo.
    pause
    exit /b 1
  )
  set PY=py
) else (
  set PY=python
)
echo.
echo  runee 앱을 시작합니다...
echo  주소: http://localhost:%PORT%/app/
echo  이 까만 창을 닫으면 앱도 꺼집니다. (그만하려면 창을 닫거나 Ctrl+C)
echo.
start "" "http://localhost:%PORT%/app/"
%PY% app\core\serve.py %PORT%
pause
