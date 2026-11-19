@echo off
chcp 65001 >nul
setlocal
rem runee app starter: python small server on localhost, then opens the browser
rem (keep CRLF line endings, and no parentheses inside if-blocks)
cd /d "%~dp0.."
set PY=python
where python >nul 2>nul
if not errorlevel 1 goto run
set PY=py
where py >nul 2>nul
if not errorlevel 1 goto run
echo.
echo  파이썬을 찾지 못했어요. python.org 에서 파이썬을 설치해 주세요.
echo.
pause
exit /b 1

:run
echo.
echo  runee 앱을 시작합니다...
echo  브라우저가 저절로 열려요. 안 열리면 아래 주소를 브라우저에 붙여 넣으세요.
echo  이 까만 창을 닫으면 앱도 꺼집니다. 그만하려면 창을 닫거나 Ctrl+C
echo.
%PY% app\core\serve.py 8780 open
echo.
echo  서버가 멈췄어요. 위의 메시지를 확인해 주세요.
pause
