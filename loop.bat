@echo off
title J.A.R.V.I.S Bot Engine
:loop
node --expose-gc --max-old-space-size=256 index.js
timeout /t 3 /nobreak >nul
goto loop