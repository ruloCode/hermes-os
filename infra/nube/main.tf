# Servidor de prueba: una máquina sin ninguna entrada desde internet. Se administra con
# `az vm run-command` (en.sh), que pasa por los permisos de Azure y queda en su registro.
terraform {
  required_version = ">= 1.9"
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "~> 5.0" }
    random  = { source = "hashicorp/random", version = "~> 3.6" }
  }
}

provider "azurerm" {
  features {}
  subscription_id                 = var.suscripcion
  resource_provider_registrations = "none"
  storage_use_azuread             = true
}

data "azurerm_client_config" "yo" {}

resource "random_string" "sufijo" {
  length  = 6
  special = false
  upper   = false
}

locals {
  etiquetas = { proyecto = "hermes", entorno = "prueba", gestion = "terraform" }
}

resource "azurerm_resource_group" "nube" {
  name     = "rg-hermes-prueba"
  location = var.region
  tags     = local.etiquetas
}

# --- Red -------------------------------------------------------------------
resource "azurerm_virtual_network" "red" {
  name                = "vnet-hermes"
  location            = azurerm_resource_group.nube.location
  resource_group_name = azurerm_resource_group.nube.name
  address_space       = ["10.20.0.0/16"]
  tags                = local.etiquetas
}

resource "azurerm_subnet" "agentes" {
  name                 = "snet-agentes"
  resource_group_name  = azurerm_resource_group.nube.name
  virtual_network_name = azurerm_virtual_network.red.name
  address_prefixes     = ["10.20.1.0/24"]
}

resource "azurerm_network_security_group" "agentes" {
  name                = "nsg-agentes"
  location            = azurerm_resource_group.nube.location
  resource_group_name = azurerm_resource_group.nube.name
  tags                = local.etiquetas
}

resource "azurerm_subnet_network_security_group_association" "agentes" {
  subnet_id                 = azurerm_subnet.agentes.id
  network_security_group_id = azurerm_network_security_group.agentes.id
}

resource "azurerm_public_ip" "salida" {
  name                = "pip-hermes"
  location            = azurerm_resource_group.nube.location
  resource_group_name = azurerm_resource_group.nube.name
  allocation_method   = "Static"
  sku                 = "Standard"
  tags                = local.etiquetas
}

resource "azurerm_network_interface" "agentes" {
  name                = "nic-hermes"
  location            = azurerm_resource_group.nube.location
  resource_group_name = azurerm_resource_group.nube.name
  tags                = local.etiquetas

  ip_configuration {
    name                          = "principal"
    subnet_id                     = azurerm_subnet.agentes.id
    private_ip_address_allocation = "Dynamic"
    public_ip_address_id          = azurerm_public_ip.salida.id
  }
}

# --- Máquina ---------------------------------------------------------------
resource "azurerm_linux_virtual_machine" "agentes" {
  name                            = "vm-hermes"
  location                        = azurerm_resource_group.nube.location
  resource_group_name             = azurerm_resource_group.nube.name
  size                            = var.tamano
  admin_username                  = "hermes"
  disable_password_authentication = true
  network_interface_ids           = [azurerm_network_interface.agentes.id]
  custom_data                     = filebase64("${path.module}/arranque.yaml")
  tags                            = local.etiquetas

  admin_ssh_key {
    username   = "hermes"
    public_key = file(pathexpand(var.llave_publica))
  }

  # Cambiar el arranque no debe recrear la máquina: se aplica a mano o en la próxima.
  lifecycle { ignore_changes = [custom_data] }

  # La máquina se identifica sola ante Azure: no guarda contraseñas de Azure.
  identity { type = "SystemAssigned" }

  os_disk {
    caching              = "ReadWrite"
    storage_account_type = "StandardSSD_LRS"
    disk_size_gb         = 64
  }

  source_image_reference {
    publisher = "Canonical"
    offer     = "ubuntu-24_04-lts"
    sku       = "server-arm64"
    version   = "latest"
  }
}

# --- Secretos --------------------------------------------------------------
resource "azurerm_key_vault" "secretos" {
  name                       = "kv-hermes-${random_string.sufijo.result}"
  location                   = azurerm_resource_group.nube.location
  resource_group_name        = azurerm_resource_group.nube.name
  tenant_id                  = data.azurerm_client_config.yo.tenant_id
  sku_name                   = "standard"
  rbac_authorization_enabled = true
  soft_delete_retention_days = 7
  tags                       = local.etiquetas
}

# El dueño escribe secretos; la máquina solo los lee.
resource "azurerm_role_assignment" "dueno" {
  scope                = azurerm_key_vault.secretos.id
  role_definition_name = "Key Vault Secrets Officer"
  principal_id         = data.azurerm_client_config.yo.object_id
}

resource "azurerm_role_assignment" "maquina" {
  scope                = azurerm_key_vault.secretos.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_linux_virtual_machine.agentes.identity[0].principal_id
}

# --- Buzón -----------------------------------------------------------------
# Hermes deja pedidos y el servidor publica avances. Los dos salen; nadie entra.
resource "azurerm_storage_account" "buzon" {
  name                            = "sthermes${random_string.sufijo.result}"
  location                        = azurerm_resource_group.nube.location
  resource_group_name             = azurerm_resource_group.nube.name
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  min_tls_version                 = "TLS1_2"
  shared_access_key_enabled       = false
  allow_nested_items_to_be_public = false
  tags                            = local.etiquetas

  # Un borrado, sea error o ataque, se puede deshacer durante 14 días.
  blob_properties {
    delete_retention_policy {
      days = 14
    }
    container_delete_retention_policy {
      days = 14
    }
  }
}

resource "azurerm_storage_container" "buzon" {
  name               = "buzon"
  storage_account_id = azurerm_storage_account.buzon.id
}

resource "azurerm_role_assignment" "buzon_dueno" {
  scope                = azurerm_storage_container.buzon.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = data.azurerm_client_config.yo.object_id
}

resource "azurerm_role_assignment" "buzon_maquina" {
  scope                = azurerm_storage_container.buzon.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_linux_virtual_machine.agentes.identity[0].principal_id
}
