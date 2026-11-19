@echo off
chcp 65001 >nul
setlocal
rem runee app starter for phones on the same wifi (no firewall changes are made by this file)
set PORT=8780
cd /d "%~dp0.."
where python >nul 2>nul
if errorlevel 1 (set PY=py) else (set PY=python)
echo.
echo  runee 앱을 시작합니다 (같은 와이파이의 폰에서도 열 수 있는 방식)
echo  이 PC에서: http://localhost:%PORT%/app/
echo  폰에서: 아래 IPv4 주소 줄의 숫자 + :%PORT%/app/  (예: http://192.168.0.12:%PORT%/app/)
echo  Windows가 네트워크 허용을 물으면 "개인 네트워크"만 허용하세요.
echo.
ipconfig | findstr /i "IPv4"
echo.
start "" "http://localhost:%PORT%/app/"
%PY% app\core\serve.py %PORT% lan
pause
