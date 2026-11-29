-- Solo para Amazon RDS: usuario de la aplicación con permisos mínimos (mínimo privilegio).
-- Ejecutar con el usuario maestro (postgres) DESPUÉS de crear las tablas.
-- Antes, crear el usuario a mano en psql (la clave NO se guarda en el repositorio):
--   CREATE USER app_sonidovivo WITH PASSWORD 'una-clave-segura';
GRANT CONNECT ON DATABASE sonidovivo TO app_sonidovivo;
GRANT USAGE ON SCHEMA public TO app_sonidovivo;

-- "Eliminar" es borrado lógico (UPDATE activo = false): no se concede DELETE en ninguna tabla
GRANT SELECT, INSERT, UPDATE ON usuarios, productos, pedidos, ubicaciones TO app_sonidovivo;
GRANT SELECT, INSERT ON detalle_pedido TO app_sonidovivo;
GRANT SELECT ON categorias TO app_sonidovivo;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_sonidovivo;