@echo off
title GPU Hasher ULTRA - Universal Build
cls
color 0A

echo ========================================
echo   GPU HASHER ULTRA v2.0
echo   Universal Build System
echo ========================================
echo.

REM Detect GPU
echo [Detection] Checking for NVIDIA GPU...
nvidia-smi >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo [+] NVIDIA GPU detected!
    nvidia-smi --query-gpu=name --format=csv,noheader 2>nul
    set HAS_GPU=1
) else (
    echo [-] No NVIDIA GPU found
    set HAS_GPU=0
)
echo.

REM Method 1: Try CUDA (if GPU exists)
if %HAS_GPU%==1 (
    echo [Method 1/2] Checking CUDA Toolkit...
    where nvcc >nul 2>&1
    if %ERRORLEVEL% EQU 0 (
        echo [+] CUDA Compiler found! Building GPU version...
        nvcc -O3 -arch=sm_75 main.cu -o GpuHasher.exe -Xcompiler "/EHsc /W0" -Xlinker /SUBSYSTEM:WINDOWS 2>build.log
        if %ERRORLEVEL% EQU 0 (
            del build.log 2>nul
            goto :success_gpu
        )
        echo [-] CUDA build failed, trying CPU version...
    ) else (
        echo [-] CUDA Compiler not found in PATH
    )
    echo.
)

REM Method 2: Try Visual Studio (Most Compatible)
echo [Method 2/2] Checking Visual Studio...
for %%V in (
    "C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvarsall.bat"
    "C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Auxiliary\Build\vcvarsall.bat"
    "C:\Program Files (x86)\Microsoft Visual Studio\2019\Community\VC\Auxiliary\Build\vcvarsall.bat"
) do (
    if exist %%V (
        echo [+] Visual Studio found! Building CPU version...
        call %%V x64 >nul 2>&1
        
        REM Rename .cu to .cpp for MSVC
        copy /Y main.cu main.cpp >nul 2>&1
        
        cl.exe /O2 /EHsc /W0 /D "CPU_ONLY" main.cpp /Fe:GpuHasher.exe /link user32.lib gdi32.lib shell32.lib comdlg32.lib comctl32.lib ole32.lib windowscodecs.lib mfplat.lib mfreadwrite.lib mfuuid.lib /SUBSYSTEM:WINDOWS >build.log 2>&1
        
        if %ERRORLEVEL% EQU 0 (
            del build.log 2>nul
            del main.cpp 2>nul
            del main.obj 2>nul
            goto :success_vs
        )
        
        echo [-] Visual Studio build failed
        type build.log | findstr /C:"error" | findstr /N "^" | findstr /B "1:" 2>nul
        del main.cpp 2>nul
        goto :failed
    )
)
echo [-] Visual Studio not found
echo.
goto :failed

:success_gpu
echo.
echo ========================================
echo   BUILD SUCCESS - GPU ACCELERATED
echo ========================================
echo.
echo Compiler: NVIDIA CUDA
echo Mode: GPU Accelerated (60-150x faster)
echo Executable: GpuHasher.exe
goto :done

:success_vs
echo.
echo ========================================
echo   BUILD SUCCESS - CPU OPTIMIZED
echo ========================================
echo.
echo Compiler: Microsoft Visual Studio
echo Mode: CPU Optimized
echo Executable: GpuHasher.exe
goto :done

:failed
echo.
echo ========================================
echo   BUILD FAILED
echo ========================================
echo.
echo The code requires CUDA GPU kernels that cannot be
echo compiled in CPU-only mode with current compilers.
echo.
echo Please install ONE of:
echo.
echo 1. CUDA Toolkit ^(for GPU build^)
echo    - Download: https://developer.nvidia.com/cuda-downloads
echo    - Add nvcc to PATH
echo    - Run BUILD.bat again
echo.
echo 2. Keep using existing HashCraft features
echo    - The web version in backup folders still works
echo.
if exist build.log (
    echo.
    echo First error from build log:
    type build.log | findstr /C:"error" | findstr /N "^" | findstr /B "1:2:3:" 2>nul
    del build.log 2>nul
)
pause
exit /b 1

:done
echo.
dir GpuHasher.exe 2>nul | find "GpuHasher"
echo.
echo Features: 25+ ^(Crypto + Image + Video^)
echo - MD5, SHA-1, SHA-256, SHA3-256, HMAC
echo - Pixel Hash ^(Images^)
echo - Frame Hash ^(Videos^)
echo - Duplicate Finder
echo - Benchmarks, CSV Reports
echo.
echo.
echo Press any key to launch GpuHasher.exe...
pause >nul

start GpuHasher.exe
exit /b 0
