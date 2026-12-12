-- Historial de estados del pedido y código de seguimiento del despacho (EFT).
-- Se puede correr más de una vez. Ejecutar después de pagos.sql.
CREATE TABLE IF NOT EXISTS pedido_estados (
  id          SERIAL PRIMARY KEY,
  pedido_id   INTEGER     NOT NULL REFERENCES pedidos(id),
  estado      VARCHAR(20) NOT NULL CHECK (estado IN ('EN_PREPARACION', 'DESPACHADO', 'ENTREGADO', 'ANULADO')),
  usuario_id  INTEGER     REFERENCES usuarios(id),   -- quién hizo el cambio (NULL = el sistema)
  detalle     VARCHAR(120),
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS pedido_estados_pedido_idx ON pedido_estados (pedido_id);

ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS codigo_seguimiento VARCHAR(30);

-- Pedidos que ya existían: se registra su creación y, si ya avanzaron, su estado actual
INSERT INTO pedido_estados (pedido_id, estado, detalle, creado_en)
SELECT p.id, 'EN_PREPARACION', 'Pedido creado', p.creado_en
FROM pedidos p
WHERE NOT EXISTS (SELECT 1 FROM pedido_estados h WHERE h.pedido_id = p.id);

INSERT INTO pedido_estados (pedido_id, estado, detalle)
SELECT p.id, p.estado, 'Registrado antes del historial'
FROM pedidos p
WHERE p.estado <> 'EN_PREPARACION'
  AND NOT EXISTS (SELECT 1 FROM pedido_estados h WHERE h.pedido_id = p.id AND h.estado = p.estado);