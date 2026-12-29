#!/bin/sh
# Azure CLI con una sesión aparte. AZURE_CONFIG_DIR apunta a la sesión de la suscripción de prueba.
AZURE_CONFIG_DIR="${HERMES_AZURE_SESION:-$HOME/dev/side/folio/.azure-folio}" exec az "$@"
