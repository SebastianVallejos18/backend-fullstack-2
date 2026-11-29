-- Ubicaciones del mapa: la tienda física y los puntos de retiro (ejecutar una vez)
CREATE TABLE IF NOT EXISTS ubicaciones (
  id         SERIAL PRIMARY KEY,
  nombre     VARCHAR(100) NOT NULL UNIQUE,
  tipo       VARCHAR(10)  NOT NULL CHECK (tipo IN ('TIENDA', 'RETIRO')),
  direccion  VARCHAR(200) NOT NULL,
  horario    VARCHAR(100),
  latitud    NUMERIC(9, 6) NOT NULL CHECK (latitud BETWEEN -90 AND 90),
  longitud   NUMERIC(9, 6) NOT NULL CHECK (longitud BETWEEN -180 AND 180),
  activo     BOOLEAN NOT NULL DEFAULT TRUE
);

-- Regla: solo puede existir UNA tienda física
CREATE UNIQUE INDEX IF NOT EXISTS una_sola_tienda ON ubicaciones (tipo) WHERE tipo = 'TIENDA';

-- Datos iniciales (el administrador puede corregirlos desde la aplicación)
INSERT INTO ubicaciones (nombre, tipo, direccion, horario, latitud, longitud) VALUES
  ('Sonido Vivo - Tienda', 'TIENDA', 'Av. Valparaíso 650, Viña del Mar', 'Lun a Sáb 10:00 - 19:00', -33.024500, -71.555000),
  ('Punto de retiro Reñaca', 'RETIRO', 'Av. Borgoño 14800, Reñaca', 'Lun a Vie 11:00 - 18:00', -32.975000, -71.540000),
  ('Punto de retiro Valparaíso', 'RETIRO', 'Av. Pedro Montt 2000, Valparaíso', 'Lun a Vie 10:00 - 18:00', -33.047500, -71.612700)
ON CONFLICT (nombre) DO NOTHING;