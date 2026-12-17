@echo off
setlocal
set "PYTHON=C:\Users\carra\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"

if "%~1"=="" (
  echo Arrastra Rendimiento_AUTO_Alianza_Lima_2026_con_Jugadores.xlsx sobre este archivo.
  echo Tambien puedes escribir su ruta completa aqui:
  set /p "EXCEL=Ruta del Excel: "
) else (
  set "EXCEL=%~1"
)

"%PYTHON%" scripts\sync-excel-stats.py "%EXCEL%"
pause
