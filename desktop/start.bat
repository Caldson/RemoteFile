@echo off
setlocal

cd /d "%~dp0"

set PORT=7080
set PAGE=index.html

echo ==========================================
echo   RemoteFile Desktop Agent
echo   Port: %PORT%
echo ==========================================
echo.

if not exist "%PAGE%" (
    echo [ERROR] %PAGE% not found. Keep it in the same folder as this script.
    pause
    exit /b 1
)

netstat -ano | findstr ":%PORT% " >nul
if not errorlevel 1 (
    echo [ERROR] Port %PORT% is already in use. Free it or change the port.
    pause
    exit /b 1
)

set RUNNER=

where python >nul 2>nul
if not errorlevel 1 (
    set RUNNER=python
    goto :launch
)

where py >nul 2>nul
if not errorlevel 1 (
    set RUNNER=py
    goto :launch
)

where node >nul 2>nul
if not errorlevel 1 (
    set RUNNER=node
    goto :launch
)

echo [ERROR] Neither python, py nor node was found in PATH.
echo Install at least one of them and try again.
pause
exit /b 1

:launch
echo Starting local server (%RUNNER%)...
echo Browser will open: http://127.0.0.1:%PORT%/%PAGE%
echo Close this window to stop the server.
echo.

start "" "http://127.0.0.1:%PORT%/%PAGE%"

if /i "%RUNNER%"=="node" goto :run_node

if /i "%RUNNER%"=="py" (
    py -m http.server %PORT% --bind 127.0.0.1
) else (
    python -m http.server %PORT% --bind 127.0.0.1
)
goto :done

:run_node
node -e "const http=require('http'),fs=require('fs'),path=require('path');const port=%PORT%,root=process.cwd();const mime={'.html':'text/html; charset=utf-8','.htm':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.ico':'image/x-icon','.txt':'text/plain; charset=utf-8'};http.createServer((req,res)=>{let u=decodeURIComponent(req.url.split('?')[0]);if(u==='/')u='/index.html';const fp=path.join(root,u);if(!fp.startsWith(root)){res.writeHead(403);return res.end('forbidden');}fs.readFile(fp,(e,d)=>{if(e){res.writeHead(404);return res.end('not found');}res.writeHead(200,{'content-type':mime[path.extname(fp).toLowerCase()]||'application/octet-stream'});res.end(d);});}).listen(port,'127.0.0.1',()=>console.log('listening on http://127.0.0.1:'+port));"

:done
echo.
echo Server stopped.
pause