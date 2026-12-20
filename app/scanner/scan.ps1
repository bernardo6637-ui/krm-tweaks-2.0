# KRM TWEAKS - leitura de hardware (SOMENTE LEITURA, não altera nada no sistema)
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Safe([scriptblock]$b) { try { & $b } catch { $null } }

$cpu = Safe { Get-CimInstance Win32_Processor | Select-Object -First 1 | ForEach-Object {
  [pscustomobject]@{ name=[string]$_.Name; manufacturer=[string]$_.Manufacturer; cores=[int]$_.NumberOfCores; threads=[int]$_.NumberOfLogicalProcessors
    maxMhz=[int]$_.MaxClockSpeed; socket=[string]$_.SocketDesignation; l3Kb=[int]$_.L3CacheSize } } }

# VRAM real (Win32_VideoController.AdapterRAM trava em 4 GB): lê do registro do driver de vídeo
$vram = @{}
Safe {
  $cls = 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}'
  Get-ChildItem $cls | ForEach-Object {
    $p = Get-ItemProperty $_.PSPath
    $q = $p.'HardwareInformation.qwMemorySize'
    if ($p.DriverDesc -and $q) { try { $vram[[string]$p.DriverDesc] = [int64]$q } catch {} }
  }
} | Out-Null

$gpus = Safe { @(Get-CimInstance Win32_VideoController | ForEach-Object {
  $n = [string]$_.Name
  [pscustomobject]@{ name=$n; vendor=[string]$_.AdapterCompatibility; vramBytes=$(if ($vram.ContainsKey($n)) { $vram[$n] } else { $null })
    adapterRam=[int64]$_.AdapterRAM; driver=[string]$_.DriverVersion
    driverDate=$(if ($_.DriverDate) { ([datetime]$_.DriverDate).ToString('yyyy-MM-dd') } else { $null }) } }) }

$ram = Safe { @(Get-CimInstance Win32_PhysicalMemory | ForEach-Object {
  [pscustomobject]@{ capacity=[int64]$_.Capacity; speed=[int]$_.Speed; configured=[int]$_.ConfiguredClockSpeed
    smbiosType=[int]$_.SMBIOSMemoryType; maker=[string]$_.Manufacturer; part=([string]$_.PartNumber).Trim(); slot=[string]$_.DeviceLocator } }) }

$os = Safe { Get-CimInstance Win32_OperatingSystem | ForEach-Object {
  [pscustomobject]@{ caption=[string]$_.Caption; version=[string]$_.Version; build=[string]$_.BuildNumber; arch=[string]$_.OSArchitecture
    bootEpoch=[int64]((Get-Date $_.LastBootUpTime).ToUniversalTime() - [datetime]'1970-01-01').TotalSeconds
    totalKb=[int64]$_.TotalVisibleMemorySize; freeKb=[int64]$_.FreePhysicalMemory } } }

$cs = Safe { Get-CimInstance Win32_ComputerSystem | ForEach-Object {
  [pscustomobject]@{ name=[string]$_.Name; maker=[string]$_.Manufacturer; model=[string]$_.Model; pcType=[int]$_.PCSystemType } } }

$bb = Safe { Get-CimInstance Win32_BaseBoard | Select-Object -First 1 | ForEach-Object {
  [pscustomobject]@{ maker=[string]$_.Manufacturer; product=[string]$_.Product } } }

$bios = Safe { Get-CimInstance Win32_BIOS | Select-Object -First 1 | ForEach-Object {
  [pscustomobject]@{ maker=[string]$_.Manufacturer; version=[string]$_.SMBIOSBIOSVersion
    date=$(if ($_.ReleaseDate) { ([datetime]$_.ReleaseDate).ToString('yyyy-MM-dd') } else { $null }) } } }

$disks = Safe { @(Get-PhysicalDisk | ForEach-Object {
  [pscustomobject]@{ name=[string]$_.FriendlyName; media=[string]$_.MediaType; bus=[string]$_.BusType; size=[int64]$_.Size
    health=[string]$_.HealthStatus; status=[string]$_.OperationalStatus } }) }

$vols = Safe { @(Get-Volume | Where-Object { $_.DriveLetter -and $_.DriveType -eq 'Fixed' } | ForEach-Object {
  [pscustomobject]@{ letter=[string]$_.DriveLetter; label=[string]$_.FileSystemLabel; size=[int64]$_.Size; free=[int64]$_.SizeRemaining } }) }

[pscustomobject]@{ cpu=$cpu; gpus=$gpus; ram=$ram; os=$os; cs=$cs; board=$bb; bios=$bios; disks=$disks; volumes=$vols } |
  ConvertTo-Json -Depth 6 -Compress
