// Trims Chromium parts HibiQ never uses from the packaged app (see docs/perf.md, "App size").
// dxcompiler.dll is the DirectX shader compiler for WebGPU on D3D12; HibiQ renders with WebGL (ANGLE on
// D3D11, which uses d3dcompiler_47.dll, kept). The SwiftShader software fallback is kept on purpose.
const { rmSync, existsSync } = require('node:fs')
const { join } = require('node:path')
const DROP = ['dxcompiler.dll', 'dxil.dll']
exports.default = async function afterPack(ctx) {
  if (ctx.electronPlatformName !== 'win32') return
  for (const f of DROP) {
    const p = join(ctx.appOutDir, f)
    if (existsSync(p)) { rmSync(p); console.log(`  • after-pack: removed ${f}`) }
  }
}
