# Type-checks the shell for macOS from Windows (no Mac, no Apple SDK: nothing is linked). It proves the Mac code fits
# together, not that it works.   powershell -File tools/check-mac.ps1 [aarch64-apple-darwin|x86_64-apple-darwin]
param([string]$Target = 'aarch64-apple-darwin')
. "$PSScriptRoot/tauri-env.ps1"
rustup target add $Target --toolchain stable-x86_64-pc-windows-gnu 2>$null
# one crate compiles a few lines of Objective-C; clang can do that for a Mac without Apple's headers
$t = $Target -replace '-', '_'
Set-Item "env:CC_$t" (Join-Path $bin 'clang.exe')
Set-Item "env:AR_$t" (Join-Path $bin 'llvm-ar.exe')
$env:SDKROOT = '/'
$env:CARGO_TARGET_DIR = Join-Path $PSScriptRoot '../src-tauri/target/mac'
Push-Location (Join-Path $PSScriptRoot '../src-tauri')
cargo check --target $Target --message-format short
$code = $LASTEXITCODE
Pop-Location
exit $code
