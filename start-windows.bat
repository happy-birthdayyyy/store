@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js from https://nodejs.org first & pause & exit /b)
start "" http://localhost:3000
start "" http://localhost:4000
node server.js
pause
