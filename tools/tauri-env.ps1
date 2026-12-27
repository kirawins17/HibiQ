# Build environment for the Tauri shell on the GNU toolchain (no MSVC Build Tools needed).
# Dot-source it:  . tools/tauri-env.ps1 ; npx tauri build
# A portable llvm-mingw (https://github.com/mstorsjo/llvm-mingw, msvcrt x86_64 build) supplies the C
# compiler some crates need and windres for the exe's icon and manifest. Point LLVM_MINGW at it.
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + [Environment]::GetEnvironmentVariable('Path', 'Machine')
if (-not $env:LLVM_MINGW) {
  $env:LLVM_MINGW = Get-ChildItem "$env:USERPROFILE\tools" -Directory -Filter 'llvm-mingw-*-msvcrt-x86_64' -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1 -ExpandProperty FullName
}
if (-not $env:LLVM_MINGW) { throw 'llvm-mingw not found: set LLVM_MINGW to its folder' }
$bin = Join-Path $env:LLVM_MINGW 'bin'

# not on PATH: rustc would pick its gcc wrapper as the linker
$env:CC_x86_64_pc_windows_gnu = Join-Path $bin 'x86_64-w64-mingw32-clang.exe'
$env:AR_x86_64_pc_windows_gnu = Join-Path $bin 'llvm-ar.exe'
$env:WINDRES = Join-Path $bin 'x86_64-w64-mingw32-windres.exe'
$env:RC_x86_64_pc_windows_gnu = $env:WINDRES
$env:CARGO_BUILD_TARGET = $null
# windows-link raw-dylib imports need dlltool, and GNU dlltool runs `as` from its own folder, which the
# bare toolchain lacks. tools/gnu-shim holds a copy of the toolchain's dlltool.exe (+ libwinpthread-1.dll)
# next to as.exe, a forwarder to llvm-mingw's assembler built from tools/gnu-as-shim.rs.
$env:Path = "$env:USERPROFILE\tools\gnu-shim;$env:Path"
# keep the build machine's user folder out of panic locations baked into the exe
$env:RUSTFLAGS = "--remap-path-prefix=$env:USERPROFILE=~"
