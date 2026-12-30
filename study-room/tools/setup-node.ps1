# Downloads the official Node.js into the "runtime" folder (no admin rights, nothing installed on Windows).
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$version = 'v22.24.0'
$sha256 = 'f691be7921d1e32d13307f3ed4ef16958d2ea36b69586c5a51043cbd220ca825'
$runtime = Join-Path (Split-Path -Parent $PSScriptRoot) 'runtime'
New-Item -ItemType Directory -Force -Path $runtime | Out-Null
$tmp = Join-Path $runtime 'node.download'
$exe = Join-Path $runtime 'node.exe'
try {
  Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/$version/win-x64/node.exe" -OutFile $tmp
  if ((Get-FileHash $tmp -Algorithm SHA256).Hash -ne $sha256) { throw 'hash mismatch' }
  Move-Item -Force $tmp $exe
  exit 0
} catch {
  Remove-Item -Force -ErrorAction SilentlyContinue $tmp
  exit 1
}
