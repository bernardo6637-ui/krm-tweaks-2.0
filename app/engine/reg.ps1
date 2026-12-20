# KRM TWEAKS - acesso ao Registro (HKCU/HKLM) com suporte a nomes Unicode. Recebe um comando JSON em Base64.
param([string]$B64)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Out-Json($o) { Write-Output ($o | ConvertTo-Json -Compress -Depth 5) }

function Get-Root([string]$path) {
  $m = [regex]::Match($path, '^(HKCU|HKLM)\\(.+)$')
  if (-not $m.Success) { throw "Caminho de registro não permitido: $path" }
  $root = if ($m.Groups[1].Value -eq 'HKCU') { [Microsoft.Win32.Registry]::CurrentUser } else { [Microsoft.Win32.Registry]::LocalMachine }
  return @{ Root = $root; Sub = $m.Groups[2].Value }
}

function Convert-Value($k, [string]$n) {
  $kind = $k.GetValueKind($n)
  $v = $k.GetValue($n, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
  switch ($kind.ToString()) {
    'DWord'        { $u = [BitConverter]::ToUInt32([BitConverter]::GetBytes([int32]$v), 0); return @{ name = $n; type = 'REG_DWORD'; data = [int64]$u } }
    'String'       { return @{ name = $n; type = 'REG_SZ'; data = [string]$v } }
    'ExpandString' { return @{ name = $n; type = 'REG_EXPAND_SZ'; data = [string]$v } }
    'Binary'       { $hex = -join ($v | ForEach-Object { $_.ToString('x2') }); return @{ name = $n; type = 'REG_BINARY'; data = $hex } }
    default        { return @{ name = $n; type = 'REG_OTHER'; data = $null } }
  }
}

try {
  $cmd = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($B64)) | ConvertFrom-Json
  $r = Get-Root $cmd.path
  switch ($cmd.op) {
    'get' {
      $k = $r.Root.OpenSubKey($r.Sub)
      if ($null -eq $k -or ($k.GetValueNames() -notcontains $cmd.name)) { if ($k) { $k.Close() }; Out-Json @{ ok = $true; exists = $false }; break }
      $item = Convert-Value $k $cmd.name; $k.Close()
      Out-Json @{ ok = $true; exists = $true; type = $item.type; data = $item.data }
    }
    'list' {
      $k = $r.Root.OpenSubKey($r.Sub)
      if ($null -eq $k) { Out-Json @{ ok = $true; items = @() }; break }
      $items = @(); foreach ($n in $k.GetValueNames()) { if ($n) { $items += , (Convert-Value $k $n) } }
      $k.Close(); Out-Json @{ ok = $true; items = $items }
    }
    'set' {
      $k = $r.Root.CreateSubKey($r.Sub)
      switch ($cmd.type) {
        'REG_DWORD' { $i = [BitConverter]::ToInt32([BitConverter]::GetBytes([uint32][int64]$cmd.value), 0); $k.SetValue($cmd.name, $i, [Microsoft.Win32.RegistryValueKind]::DWord) }
        'REG_SZ' { $k.SetValue($cmd.name, [string]$cmd.value, [Microsoft.Win32.RegistryValueKind]::String) }
        'REG_EXPAND_SZ' { $k.SetValue($cmd.name, [string]$cmd.value, [Microsoft.Win32.RegistryValueKind]::ExpandString) }
        'REG_BINARY' {
          $hex = [string]$cmd.value; $bytes = New-Object byte[] ($hex.Length / 2)
          for ($j = 0; $j -lt $bytes.Length; $j++) { $bytes[$j] = [Convert]::ToByte($hex.Substring($j * 2, 2), 16) }
          $k.SetValue($cmd.name, $bytes, [Microsoft.Win32.RegistryValueKind]::Binary)
        }
        default { throw "Tipo não suportado: $($cmd.type)" }
      }
      $k.Close(); Out-Json @{ ok = $true }
    }
    'del' {
      $k = $r.Root.OpenSubKey($r.Sub, $true)
      if ($null -ne $k) { if ($k.GetValueNames() -contains $cmd.name) { $k.DeleteValue($cmd.name) }; $k.Close() }
      Out-Json @{ ok = $true }
    }
    default { throw "Operação desconhecida: $($cmd.op)" }
  }
} catch {
  Out-Json @{ ok = $false; error = $_.Exception.Message }
}
