-- Pago con Mercado Pago (ejecutar una vez, después de pedidos.sql)
-- El estado del PAGO va separado del estado LOGÍSTICO del pedido (preparación, despacho, entrega)

-- 1) Estado del pago. Los pedidos que ya existían quedan APROBADO (son anteriores al pago en línea);
--    desde ahora, todo pedido nuevo nace PENDIENTE hasta que Mercado Pago confirme el pago.
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS estado_pago VARCHAR(10) NOT NULL DEFAULT 'APROBADO';
ALTER TABLE pedidos ALTER COLUMN estado_pago SET DEFAULT 'PENDIENTE';
ALTER TABLE pedidos DROP CONSTRAINT IF EXISTS pedidos_estado_pago_check;
ALTER TABLE pedidos ADD CONSTRAINT pedidos_estado_pago_check
  CHECK (estado_pago IN ('PENDIENTE', 'APROBADO', 'RECHAZADO'));

-- 2) Identificadores de Mercado Pago, para poder consultar el cobro y el pago después
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS mp_preferencia_id VARCHAR(100);
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS mp_pago_id VARCHAR(50);

-- 3) Nuevo estado ANULADO: si el pago se rechaza, el pedido se anula y el stock vuelve
ALTER TABLE pedidos DROP CONSTRAINT IF EXISTS pedidos_estado_check;
ALTER TABLE pedidos ADD CONSTRAINT pedidos_estado_check
  CHECK (estado IN ('EN_PREPARACION', 'DESPACHADO', 'ENTREGADO', 'ANULADO'));