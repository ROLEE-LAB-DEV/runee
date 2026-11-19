@echo off
chcp 65001 >nul
setlocal
rem runee app starter for phones on the same wifi (no firewall changes are made by this file)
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
echo  runee 앱을 시작합니다. 같은 와이파이의 폰에서도 열 수 있는 방식이에요.
echo  이 PC에서: 아래 "주소" 줄. 포트가 겹치면 8781처럼 다음 번호로 바뀌어요.
echo  폰에서: 아래 IPv4 주소의 숫자 + 주�