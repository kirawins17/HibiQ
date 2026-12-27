// Forwarders that let the bare GNU Rust toolchain use a portable llvm-mingw (set LLVM_MINGW):
//   as.exe      - GNU dlltool runs `as` from its own folder; assemble with clang instead
//   windres.exe - embed-resource runs `windres` from PATH; use llvm-windres
// Build once with cargo and copy the exe under both names into tools/gnu-shim (see tauri-env.ps1).
use std::process::{exit, Command};
fn main() {
    let dir = std::env::var("LLVM_MINGW").expect("set LLVM_MINGW");
    let me = std::env::current_exe().ok().and_then(|p| p.file_stem().map(|s| s.to_string_lossy().to_lowercase())).unwrap_or_default();
    let args = std::env::args_os().skip(1);
    let st = if me == "windres" {
        Command::new(format!("{dir}\\bin\\x86_64-w64-mingw32-windres.exe")).args(args).status()
    } else {
        Command::new(format!("{dir}\\bin\\x86_64-w64-mingw32-clang.exe")).args(["-c", "-x", "assembler"]).args(args.filter(|a| a != "--64")).status()
    };
    exit(st.expect("llvm-mingw tool").code().unwrap_or(1));
}
