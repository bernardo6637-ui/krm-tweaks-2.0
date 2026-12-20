# KRM TWEAKS - amostragem contínua (somente leitura): uso da GPU e frequência real da CPU
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$max = (Get-CimInstance Win32_Processor | Select-Object -First 1).MaxClockSpeed
while ($true) {
  $gpu = $null; $mhz = $null
  try {
    $s = (Get-Counter '\GPU Engine(*engtype_3D)\Utilization Percentage' -ErrorAction Stop).CounterSamples | Measure-Object CookedValue -Sum
    $gpu = [math]::Min(100, [math]::Round($s.Sum, 1))
  } catch {}
  try {
    $p = (Get-Counter '\Processor Information(_Total)\% Processor Performance' -ErrorAction Stop).CounterSamples[0].CookedValue
    if ($max) { $mhz = [math]::Round($max * $p / 100) }
  } catch {}
  Write-Output ((@{ gpu = $gpu; cpuMhz = $mhz } | ConvertTo-Json -Compress))
  Start-Sleep -Milliseconds 800
}
