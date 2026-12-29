output "ip" { value = azurerm_public_ip.salida.ip_address }
output "boveda" { value = azurerm_key_vault.secretos.name }
output "buzon" { value = azurerm_storage_account.buzon.name }
