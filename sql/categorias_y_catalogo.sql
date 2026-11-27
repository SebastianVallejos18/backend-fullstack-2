-- Migración del catálogo (ejecutar una vez, después de productos.sql)
-- 3FN: la categoría se guarda una sola vez en su propia tabla
CREATE TABLE IF NOT EXISTS categorias (
  id     SERIAL PRIMARY KEY,
  slug   VARCHAR(60)  NOT NULL UNIQUE,
  titulo VARCHAR(100) NOT NULL
);

ALTER TABLE productos ADD COLUMN IF NOT EXISTS categoria_id INTEGER REFERENCES categorias(id);
ALTER TABLE productos ADD COLUMN IF NOT EXISTS imagen VARCHAR(200);
ALTER TABLE productos ADD COLUMN IF NOT EXISTS descuento INTEGER NOT NULL DEFAULT 0
  CHECK (descuento BETWEEN 0 AND 90);

-- Evita productos duplicados al volver a correr la carga inicial
CREATE UNIQUE INDEX IF NOT EXISTS productos_nombre_unico ON productos (nombre);