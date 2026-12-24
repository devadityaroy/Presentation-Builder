@echo off
setlocal
cd /d "%~dp0"
if exist "%ProgramFiles%\LibreOffice\program\soffice.exe" set "PATH=%ProgramFiles%\LibreOffice\program;%PATH%"
py -3.12 start.py
if errorlevel 1 (
  echo Check the error above and the setup guide in README.md.
  pause
)
