-- Perfil del usuario (EFT): teléfono y dirección de despacho opcionales,
-- que el propio usuario edita y que se usan para rellenar la compra.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS telefono VARCHAR(15);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS direccion VARCHAR(200);