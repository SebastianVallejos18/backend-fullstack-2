-- CRUD de categorías (EFT): borrado lógico y títulos sin repetir.
-- Se puede correr más de una vez. Ejecutar después de categorias_y_catalogo.sql.
ALTER TABLE categorias ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT TRUE;
-- Sin importar mayúsculas: "Baterías" y "baterías" son la misma categoría
CREATE UNIQUE INDEX IF NOT EXISTS categorias_titulo_unico ON categorias (LOWER(titulo));