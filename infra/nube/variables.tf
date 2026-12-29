variable "suscripcion" {
  type        = string
  description = "ID de tu suscripción. Sin valor por defecto para no crear nada en la de otra persona."
}
variable "region" {
  type    = string
  default = "centralus"
}
variable "tamano" {
  type        = string
  default     = "Standard_D4ps_v5"
  description = "4 núcleos ARM completos y 16 GB."
}
variable "llave_publica" {
  type    = string
  default = "~/.ssh/hermes_nube.pub"
}
