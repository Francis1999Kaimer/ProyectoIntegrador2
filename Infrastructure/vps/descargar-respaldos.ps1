<#
Copia a esta PC los respaldos de AI Studio que están en el VPS y que todavía no tenga, y
comprueba cada copia con su huella SHA-256. Así existe una copia fuera del servidor: si se
pierde el VPS, se puede levantar el sistema en otro con el último respaldo.

Uso (desde la carpeta del repositorio):
  powershell -ExecutionPolicy Bypass -File Infrastructure\vps\descargar-respaldos.ps1

Los respaldos tienen datos personales (fotos y voces de alumnos): se guardan fuera del
repositorio y de carpetas sincronizadas, en %USERPROFILE%\AIStudio-respaldos.
Se conservan los 30 más recientes.
#>
param(
  [string]$Destino = (Join-Path $env:USERPROFILE 'AIStudio-respaldos'),
  [string]$Servidor = 'aistudio@149.34.50.240',
  [string]$Llave = (Join-Path $env:USERPROFILE '.ssh\aistudio_vps'),
  [int]$Conservar = 30
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $Destino | Out-Null

# Nombre y huella SHA-256 de cada respaldo del VPS.
$lineas = ssh -o BatchMode=yes -i $Llave $Servidor 'cd /var/backups/aistudio && sha256sum aistudio-*.sql.gz'
if ($LASTEXITCODE -ne 0) { throw 'No se pudo leer la lista de respaldos del VPS.' }

$nuevos = 0
foreach ($linea in $lineas) {
  $huella, $nombre = $linea -split '\s+', 2
  $local = Join-Path $Destino $nombre
  if (Test-Path $local) { continue }
  scp -q -o BatchMode=yes -i $Llave "${Servidor}:/var/backups/aistudio/$nombre" "$local.tmp"
  if ($LASTEXITCODE -ne 0) { Remove-Item "$local.tmp" -ErrorAction SilentlyContinue; throw "Falló la descarga de $nombre." }
  if ((Get-FileHash "$local.tmp" -Algorithm SHA256).Hash -ne $huella.ToUpper()) {
    Remove-Item "$local.tmp"
    throw "La copia de $nombre no coincide con el original del VPS."
  }
  Move-Item "$local.tmp" $local
  $nuevos++
  Write-Output "Descargado y verificado: $nombre"
}

# Los nombres llevan fecha y hora, así que ordenarlos por nombre es ordenarlos por antigüedad.
Get-ChildItem $Destino -Filter 'aistudio-*.sql.gz' | Sort-Object Name -Descending |
  Select-Object -Skip $Conservar | Remove-Item
$total = (Get-ChildItem $Destino -Filter 'aistudio-*.sql.gz').Count
Write-Output "Listo: $nuevos respaldos nuevos. En $Destino hay $total."
