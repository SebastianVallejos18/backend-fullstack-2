-- Pedidos (ejecutar una vez, después de usuarios.sql y categorias_y_catalogo.sql)
-- 3FN: los datos del cliente viven en usuarios; aquí solo se guarda su id
CREATE TABLE IF NOT EXISTS pedidos (
  id          SERIAL PRIMARY KEY,
  usuario_id  INTEGER     NOT NULL REFERENCES usuarios(id),
  metodo      VARCHAR(10) NOT NULL CHECK (metodo IN ('DESPACHO', 'RETIRO')),
  direccion   VARCHAR(200),
  telefono    VARCHAR(20) NOT NULL,
  estado      VARCHAR(20) NOT NULL DEFAULT 'EN_PREPARACION'
              CHECK (estado IN ('EN_PREPARACION', 'DESPACHADO', 'ENTREGADO')),
  total       INTEGER     NOT NULL CHECK (total >= 0),
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- precio_unitario guarda el precio al momento de la compra:
-- si después cambia el precio del producto, el pedido antiguo no se altera
CREATE TABLE IF NOT EXISTS detalle_pedido (
  pedido_id       INTEGER NOT NULL REFERENCES pedidos(id),
  producto_id     INTEGER NOT NULL REFERENCES productos(id),
  cantidad        INTEGER NOT NULL CHECK (cantidad > 0),
  precio_unitario INTEGER NOT NULL CHECK (precio_unitario >= 0),
  PRIMARY KEY (pedido_id, producto_id)
);