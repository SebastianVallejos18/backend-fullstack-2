-- Retiro con punto elegido (ejecutar una vez, después de pedidos.sql y ubicaciones.sql)
-- Si el pedido es RETIRO, guarda en qué ubicación lo retira el cliente (tienda o punto de retiro)
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS ubicacion_retiro_id INTEGER REFERENCES ubicaciones(id);