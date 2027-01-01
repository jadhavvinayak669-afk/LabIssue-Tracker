$ErrorActionPreference = 'Stop'
$env:ADMIN_NAME = Read-Host 'Full name'
$env:ADMIN_EMAIL = Read-Host 'Administrator email'
$env:ADMIN_ID = Read-Host 'Employee ID'
$secret = Read-Host 'New password (12 or more characters, maximum 72 bytes)' -AsSecureString
try {
 $env:ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
 node scripts/admin.js
} finally {
 Remove-Item Env:ADMIN_NAME,Env:ADMIN_EMAIL,Env:ADMIN_ID,Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
 $secret.Dispose()
}
