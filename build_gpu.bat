@echo off
REM Builds native\gpu_hash.exe (needs CUDA Toolkit and Visual Studio C++)
setlocal
set "PATH=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer;%PATH%"
for /f "usebackq delims=" %%i in (`vswhere.exe -latest -property installationPath`) do set "VSDIR=%%i"
if not defined VSDIR (echo Visual Studio with C++ not found & exit /b 1)
call "%VSDIR%\VC\Auxiliary\Build\vcvars64.bat" >nul
cd /d "%~dp0native"
REM Native code per GPU generation (GTX 16xx to RTX 40xx), so older drivers need no JIT
nvcc -O3 -gencode arch=compute_75,code=sm_75 -gencode arch=compute_86,code=sm_86 -gencode arch=compute_89,code=sm_89 gpu_hash.cu -o gpu_hash.exe -Xcompiler "/EHsc"
