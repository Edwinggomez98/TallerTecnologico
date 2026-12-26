@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
title Taller Tecnologico - Iniciador

rem ================================================================
rem  Taller Tecnologico - Back + Front (NestJS + Angular)
rem  Ejecutable desde CUALQUIER ubicacion: busca automaticamente
rem  la carpeta del proyecto que contiene backend\ y frontend\.
rem ================================================================

rem --- 1. Buscar la carpeta raiz del proyecto ---------------------
rem     Partimos de la carpeta donde esta este .bat y subimos
rem     niveles hasta encontrar una carpeta con backend\ y frontend\.
set "CANDIDATA=%~dp0"
set /a niveles=0

:buscar_raiz
set /a niveles+=1
if %niveles% gtr 10 (
    echo [ERROR] No se encontro la estructura del proyecto.
    echo         Debe existir una carpeta con backend\ y frontend\
    echo         dentro de: %~dp0
    pause
    exit /b 1
)

if exist "%CANDIDATA%backend\package.json" if exist "%CANDIDATA%frontend\package.json" (
    goto raiz_encontrada
)

rem --- Subir un nivel ---
for %%D in ("%CANDIDATA%.") do set "PADRE=%%~dpD"
if "%PADRE%" == "%CANDIDATA%" (
    echo [ERROR] No se encontro la estructura del proyecto. Debe existir
    echo         una carpeta con backend\ y frontend\.
    pause
    exit /b 1
)
set "CANDIDATA=%PADRE%"
goto buscar_raiz

:raiz_encontrada
set "ROOT=%CANDIDATA%"
echo   Carpeta del proyecto encontrada: %ROOT%
echo.

rem --- 2. Comprobar que Node.js este instalado --------------------
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js no esta instalado o no esta en el PATH.
    echo         Descargalo en https://nodejs.org e instala la version LTS.
    pause
    exit /b 1
)

echo ============================================================
echo   Taller Tecnologico - Iniciando backend y frontend
echo ============================================================
echo.

rem --- 3. Instalar dependencias si faltan (sincrono, en esta ventana) ---
if not exist "%ROOT%backend\node_modules" (
    echo   Instalando dependencias del backend...
    pushd "%ROOT%backend"
    call npm install
    popd
)
if not exist "%ROOT%frontend\node_modules" (
    echo   Instalando dependencias del frontend...
    pushd "%ROOT%frontend"
    call npm install
    popd
)

rem --- 4. Backend (NestJS) en la ventana "Taller Tecnologico - Backend" ---
start "Taller Tecnologico - Backend" cmd /k "title Taller Tecnologico - Backend && cd /d "%ROOT%backend" && npm run start:dev"

rem --- 5. Frontend (Angular) en la ventana "Taller Tecnologico - Frontend" ---
start "Taller Tecnologico - Frontend" cmd /k "title Taller Tecnologico - Frontend && cd /d "%ROOT%frontend" && npm start"

echo.
echo   Esperando a que el frontend arranque en http://localhost:4200 ...
echo   (El navegador se abrira automaticamente cuando este listo)
echo.

rem --- 6. Esperar activamente a que el frontend responda ----------
set /a intentos=0
:esperar_front
set /a intentos+=1
if %intentos% gtr 150 (
    echo.
    echo   [AVISO] El frontend no respondio en 2,5 minutos.
    echo   Revisa la ventana "Taller Tecnologico - Frontend" por si hubo un error.
    echo   (Se intentara abrir el navegador igualmente)
    goto abrir_navegador
)

rem --- Comprobar si el puerto 4200 ya esta escuchando ---
netstat -an | findstr /r /c:":4200 .*LISTENING" >nul 2>nul
if not errorlevel 1 (
    goto abrir_navegador
)

rem --- Esperar 1 segundo antes de volver a comprobar ---
timeout /t 1 /nobreak >nul
goto esperar_front

:abrir_navegador
start "" http://localhost:4200

echo.
echo   Se abrio el navegador con la aplicacion.
echo   - Backend :  http://localhost:3000
echo   - Frontend:  http://localhost:4200
echo.
echo   Cierra las ventanas de Backend/Frontend para detener los servidores.
echo.
pause
endlocal
