# --- Respaldo --------------------------------------------------------------
# Una copia diaria de lo que Hermes sabe en la nube (conversaciones y notas), en un
# contenedor privado aparte del buzón. Se guarda 30 días; lo borrado se recupera 14.
resource "azurerm_storage_container" "respaldos" {
  name               = "respaldos"
  storage_account_id = azurerm_storage_account.buzon.id
}

resource "azurerm_role_assignment" "respaldos_maquina" {
  scope                = azurerm_storage_container.respaldos.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_linux_virtual_machine.agentes.identity[0].principal_id
}

resource "azurerm_role_assignment" "respaldos_dueno" {
  scope                = azurerm_storage_container.respaldos.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = data.azurerm_client_config.yo.object_id
}

resource "azurerm_storage_management_policy" "respaldos" {
  storage_account_id = azurerm_storage_account.buzon.id
  rule {
    name    = "respaldos-30-dias"
    enabled = true
    filters {
      prefix_match = ["respaldos/"]
      blob_types   = ["blockBlob"]
    }
    actions {
      base_blob {
        delete_after_days_since_modification_greater_than = 30
      }
    }
  }
}
