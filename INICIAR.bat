@echo off
title Forja3D
cd /d "%~dp0"
where node >nul 2>nul || (echo Instale o Node.js em https://nodejs.org e rode de novo. & pause & exit /b 1)
if not exist node_modules (echo Instalando dependencias, so na primeira vez... & call npm install || (pause & exit /b 1))
set FORJA_ABRIR=1
node server.mjs
pause
