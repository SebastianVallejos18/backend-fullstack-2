# Sonido Vivo – Backend (Evaluación Parcial 3)

API REST de la tienda **Sonido Vivo** en **Node.js + Express**, con base de datos **PostgreSQL en Amazon RDS** y autenticación con **JWT**.

- **Frontend:** [Sonido-vivo-Fullstack-2-React](https://github.com/SebastianVallejos18/Sonido-vivo-Fullstack-2-React)
- **Aplicación desplegada:** http://34.237.71.249:5173
- **Documentación Swagger:** http://34.237.71.249:5173/api-docs

Desarrollo Full Stack II (DSY1104) · Grupo 6

## Integrantes
- Sebastian Vallejos (seb.vallejos@duocuc.cl)
- Enzo Arriati (en.arriati@duocuc.cl)

## Qué resuelve

| Módulo | Qué hace |
|---|---|
| Autenticación | Registro (siempre como CLIENTE) e inicio de sesión con JWT (vigencia de 2 h). Contraseñas con hash bcrypt. |
| Usuarios | CRUD solo para ADMIN: crear, editar, asignar rol, desactivar y reactivar. No permite dejar el sistema sin administradores. |
| Catálogo | Productos con categoría, precio, stock, imagen y descuento. ADMIN y VENDEDOR crean y editan; solo ADMIN desactiva. |
| Pedidos (flujo principal) | El cliente compra con despacho o con retiro en un punto elegido. El stock se descuenta en una transacción y el estado solo avanza: En preparación → Despachado → Entregado. |
| Ubicaciones (mapa) | Tienda física y puntos de retiro con coordenadas. Solo ADMIN los administra. |
| Resumen de ventas | Totales, ventas por día o por mes y productos más vendidos de un período. Solo ADMIN. |

**Regla de seguridad del caso:** todos los endpoints exigen sesión, excepto `POST /auth/registro`, `POST /auth/login` y `GET /health`.

## Cómo está organizado
```
server.js                  arranca el servidor (puerto 8080)
src/app.js                 configura Express, CORS, Swagger y conecta las rutas
src/config/db.js           conexión a PostgreSQL (Pool, con SSL para RDS)
src/routes/                URLs de cada recurso y qué rol puede usarlas
src/middlewares/           verifica el JWT (401) y el rol (403)
src/controllers/           valida los datos y arma la respuesta HTTP
src/repositories/          consultas SQL parametrizadas (las únicas que tocan la base)
sql/                       scripts para crear las tablas y los datos iniciales
scripts/crear-admin.js     crea o resetea un administrador
tests/                     pruebas de integración (node:test + supertest)
docs/openapi.yaml          documentación OpenAPI 3 (Swagger)
certs/global-bundle.pem    certificado de AWS para conectarse a RDS por SSL
```
Una petición recorre: **ruta → middleware (token y rol) → controlador → repositorio → base de datos**.

## Base de datos
Está en PostgreSQL y el modelo está normalizado en 3FN. Tiene 6 tablas: `usuarios`, `categorias`, `productos`, `pedidos`, `detalle_pedido` y `ubicaciones` (ver el diagrama entidad-relación más abajo).

En producción usa **Amazon RDS** con estas protecciones:
- Sin acceso público (*Public access: No*).
- Su grupo de seguridad acepta el puerto 5432 solo desde el grupo de seguridad de la EC2.
- Conexión cifrada con SSL.
- La aplicación se conecta con el usuario `app_sonidovivo`, que tiene permisos mínimos y no puede borrar filas (ver `sql/permisos_rds.sql`).

## Decisiones técnicas
| Decisión | Por qué |
|---|---|
| **Node.js + Express** en vez de Spring Boot | Es el stack que se trabajó en el curso. Cada pieza tiene su equivalente: rutas ≈ `@RestController`, middlewares ≈ filtros de Spring Security, repositorios ≈ `Repository`, `openapi.yaml` ≈ springdoc/Swagger. |
| **Capas** ruta → middleware → controlador → repositorio | Cada archivo tiene una sola responsabilidad. Solo los repositorios tienen SQL, y los controladores no saben de SQL. |
| **PostgreSQL con `pg` y SQL escrito a mano** (sin ORM) | Las consultas se ven y se explican, y todas usan parámetros (`$1, $2…`) contra la inyección SQL. |
| **JWT** (HS256, 2 h) con `id` y `rol` | La API no guarda sesiones: cada petición trae su token, y el rol se revisa en el servidor con `exigirRol`. |
| **bcrypt** para las contraseñas | Nunca se guarda la clave, solo su hash. El login responde con un error genérico para no revelar qué correos existen. |
| **Borrado lógico** (`activo = false`) | Desactivar no borra el historial: los pedidos antiguos siguen apuntando a sus productos y clientes. |
| **Transacción + `UPDATE ... WHERE stock >= cantidad`** | Dos ventas simultáneas no pueden dejar el stock negativo, y si un producto falla no se guarda nada del pedido. |
| **El total lo calcula el servidor** | El cliente solo envía productos y cantidades: no puede manipular el precio. `precio_unitario` guarda lo que se pagó. |
| **Amazon RDS privado** + usuario con permisos mínimos | La base no es accesible desde Internet, y la aplicación no puede borrar filas ni cambiar tablas. |
| **Pruebas de integración** con `node:test` + `supertest` | Se prueba la API real contra una base PostgreSQL real, aparte (`_test`), incluidos los casos de error. |

## Diagrama entidad-relación
```mermaid
erDiagram
    USUARIOS ||--o{ PEDIDOS : "realiza"
    PEDIDOS ||--|{ DETALLE_PEDIDO : "contiene"
    PRODUCTOS ||--o{ DETALLE_PEDIDO : "aparece en"
    CATEGORIAS |o--o{ PRODUCTOS : "agrupa"
    UBICACIONES |o--o{ PEDIDOS : "punto de retiro de"

    USUARIOS {
        int id PK
        varchar nombre
        varchar email UK
        varchar password_hash
        varchar rol "ADMIN, VENDEDOR o CLIENTE"
        boolean activo
        timestamp creado_en
    }
    CATEGORIAS {
        int id PK
        varchar slug UK
        varchar titulo
    }
    PRODUCTOS {
        int id PK
        varchar nombre UK
        text descripcion
        int precio
        int stock "nunca negativo"
        varchar imagen
        int descuento "0 a 90"
        int categoria_id FK
        boolean activo
        timestamptz creado_en
    }
    PEDIDOS {
        int id PK
        int usuario_id FK
        varchar metodo "DESPACHO o RETIRO"
        varchar direccion "solo despacho"
        varchar telefono
        varchar estado "EN_PREPARACION, DESPACHADO, ENTREGADO"
        int total
        timestamptz creado_en
        int ubicacion_retiro_id FK "solo retiro"
    }
    DETALLE_PEDIDO {
        int pedido_id PK, FK
        int producto_id PK, FK
        int cantidad
        int precio_unitario "precio pagado"
    }
    UBICACIONES {
        int id PK
        varchar nombre UK
        varchar tipo "TIENDA o RETIRO"
        varchar direccion
        varchar horario
        numeric latitud
        numeric longitud
        boolean activo
    }
```
Versión en draw.io: [Modelo entidad-relación](https://drive.google.com/file/d/1Lnw8oP4hJVbaYTTGW4ebBOm_TVaV_OYN/view?usp=drive_link)

El modelo está en 3FN: la categoría, los datos del cliente y la dirección del punto de retiro viven en su propia tabla y se referencian por id.

## Diagramas de secuencia

### Inicio de sesión
```mermaid
sequenceDiagram
    actor U as Usuario
    participant F as Frontend (React)
    participant A as API (Express)
    participant DB as PostgreSQL (RDS)

    U->>F: correo y contraseña
    F->>A: POST /api/v1/auth/login
    A->>DB: SELECT usuario por email (activo)
    DB-->>A: usuario con password_hash
    A->>A: bcrypt.compare y firma del JWT (id, rol, 2 h)
    A-->>F: 200 { token, usuario }
    F->>F: guarda la sesión en localStorage
    F-->>U: entra a la página que había pedido
```

### Crear un pedido (flujo principal y regla de stock)
```mermaid
sequenceDiagram
    actor C as Cliente
    participant F as Frontend (React)
    participant A as API (Express)
    participant DB as PostgreSQL (RDS)

    C->>F: Confirmar pedido
    F->>A: POST /api/v1/pedidos (Authorization: Bearer token)
    A->>A: verificarToken y exigirRol(CLIENTE), si no 401 o 403
    A->>A: validar método, teléfono, dirección o punto de retiro, si no 400
    A->>DB: BEGIN
    loop por cada producto
        A->>DB: UPDATE productos SET stock = stock - n WHERE stock >= n
        alt no alcanza el stock
            A->>DB: ROLLBACK
            A-->>F: 409 Stock insuficiente
        end
    end
    A->>DB: INSERT pedidos y detalle_pedido (precio calculado por el servidor)
    A->>DB: COMMIT
    A-->>F: 201 pedido creado (EN_PREPARACION)
    F-->>C: pedido confirmado y carrito vacío
```

## Estado del trabajo (cierre, 29 de noviembre)
| Funcionalidad | Diseñado | Implementado | Probado |
|---|---|---|---|
| Registro e inicio de sesión con JWT y roles | Sí | Sí | Sí |
| CRUD de usuarios (solo ADMIN), sin dejar el sistema sin administrador | Sí | Sí | Sí |
| Catálogo con categorías, stock y descuentos (CRUD por rol) | Sí | Sí | Sí |
| Pedidos: crear, listar, ver detalle y cambiar estado | Sí | Sí | Sí |
| Regla de stock con transacción (409) y compras simultáneas | Sí | Sí | Sí |
| Cada cliente ve solo sus pedidos (403) | Sí | Sí | Sí |
| Ubicaciones del mapa: tienda y puntos de retiro | Sí | Sí | Sí |
| Retiro en el punto elegido | Sí | Sí | Sí |
| Resumen de ventas por período (ADMIN) | Sí | Sí | Sí |
| Todo exige sesión excepto login y registro | Sí | Sí | Sí |
| Swagger con las 24 operaciones | Sí | Sí | Sí |
| Base en Amazon RDS privada con permisos mínimos | Sí | Sí | Sí |
| Pago en línea | No | No | No (fuera de alcance) |
| Contenedores Docker | No | No | No (trabajo futuro) |

## Ejecutar en local
Requisitos: Node 22 y PostgreSQL.

```bash
npm install
cp .env.example .env        # completar DB_PASSWORD y JWT_SECRET (el .env no se sube a GitHub)

# crear las tablas y los datos iniciales, en este orden
for f in usuarios productos categorias_y_catalogo catalogo_inicial pedidos ubicaciones pedidos_retiro; do
  psql -h localhost -U postgres -d sonidovivo -f sql/$f.sql
done

node scripts/crear-admin.js "Nombre" correo@dominio.cl 'Clave1234'
npm run dev
```
Comprobar: `GET http://localhost:8080/api/v1/health` debe responder `{"estado":"ok"}`.

### Variables de entorno (`.env`)
| Variable | Ejemplo | Para qué sirve |
|---|---|---|
| `PORT` | `8080` | Puerto de la API |
| `DB_HOST` | `localhost` o el endpoint de RDS | Servidor de PostgreSQL |
| `DB_PORT` | `5432` | Puerto de PostgreSQL |
| `DB_USER` / `DB_PASSWORD` | `app_sonidovivo` / *(secreta)* | Usuario de la base de datos |
| `DB_NAME` | `sonidovivo` | Nombre de la base |
| `DB_SSL` | `true` en RDS, `false` en local | Conexión cifrada con el certificado de `certs/` |
| `JWT_SECRET` | *(texto aleatorio largo)* | Firma de los tokens |
| `JWT_EXPIRES_IN` | `2h` | Vigencia del token |
| `CORS_ORIGINS` | `http://localhost:5173` | Orígenes permitidos si el front llama directo a la API |

Ningún secreto se sube al repositorio, se escribe en la documentación ni aparece en capturas.

## Documentación Swagger
- En el despliegue: http://34.237.71.249:5173/api-docs (el front reenvía `/api` y `/api-docs` a la API).
- En local: http://localhost:8080/api-docs

Para probar las rutas protegidas:
1. Ejecuta `POST /auth/login`.
2. Copia el `token` de la respuesta.
3. Presiona **Authorize** y pega solo el token, sin la palabra "Bearer".

## Endpoints (24 operaciones, base `/api/v1`)
| Método | Ruta | Acceso | Respuestas |
|---|---|---|---|
| GET | `/health` | Público | 200 |
| POST | `/auth/registro` | Público (rol CLIENTE) | 201, 400, 409 |
| POST | `/auth/login` | Público | 200, 400, 401 |
| GET | `/usuarios` | ADMIN | 200, 401, 403 |
| POST | `/usuarios` | ADMIN | 201, 400, 401, 403, 409 |
| GET | `/usuarios/{id}` | ADMIN o el mismo usuario | 200, 400, 401, 403, 404 |
| PUT | `/usuarios/{id}` | ADMIN | 200, 400, 401, 403, 404, 409 |
| DELETE | `/usuarios/{id}` | ADMIN (desactiva) | 200, 400, 401, 403, 404, 409 |
| PATCH | `/usuarios/{id}/activar` | ADMIN | 200, 400, 401, 403, 404 |
| GET | `/productos/categorias` | Con sesión | 200, 401 |
| GET | `/productos` | Con sesión | 200, 401 |
| POST | `/productos` | ADMIN, VENDEDOR | 201, 400, 401, 403, 409 |
| GET | `/productos/{id}` | Con sesión | 200, 400, 401, 404 |
| PUT | `/productos/{id}` | ADMIN, VENDEDOR | 200, 400, 401, 403, 404, 409 |
| DELETE | `/productos/{id}` | ADMIN (desactiva) | 200, 400, 401, 403, 404 |
| POST | `/pedidos` | CLIENTE | 201, 400, 401, 403, 409 |
| GET | `/pedidos` | CLIENTE ve los suyos; ADMIN y VENDEDOR, todos | 200, 401 |
| GET | `/pedidos/resumen` | ADMIN | 200, 400, 401, 403 |
| GET | `/pedidos/{id}` | Dueño del pedido, ADMIN o VENDEDOR | 200, 400, 401, 403, 404 |
| PATCH | `/pedidos/{id}/estado` | ADMIN, VENDEDOR | 200, 400, 401, 403, 404, 409 |
| GET | `/ubicaciones` | Con sesión | 200, 401 |
| POST | `/ubicaciones` | ADMIN | 201, 400, 401, 403, 409 |
| PUT | `/ubicaciones/{id}` | ADMIN | 200, 400, 401, 403, 404, 409 |
| DELETE | `/ubicaciones/{id}` | ADMIN (la tienda física no se puede desactivar) | 200, 400, 401, 403, 404, 409 |

Todas las respuestas son JSON, y los errores tienen la forma `{"error": "mensaje"}`.

## Reglas de negocio destacadas
- **Stock:** el pedido descuenta el stock dentro de una transacción, con `UPDATE ... WHERE stock >= cantidad`. Si un producto no alcanza, responde 409 y no se guarda nada. Dos compras simultáneas no pueden vender la misma unidad.
- **Precio:** el total lo calcula el servidor con el precio y el descuento vigentes. `detalle_pedido.precio_unitario` guarda lo que se pagó.
- **Estado:** solo avanza. Intentar retroceder responde 409.
- **Privacidad:** un cliente solo ve sus propios pedidos; el de otro cliente responde 403.
- **Administradores:** no se puede desactivar ni quitarle el rol al último ADMIN (409).
- **Tienda física:** debe existir una sola y no se puede desactivar (409).

## Pruebas de integración
Corren contra una base aparte (`sonidovivo_test`), que se borra y se recrea en cada archivo. Si el nombre de la base no termina en `_test`, se niegan a correr.

```bash
createdb -h DB_HOST -U postgres sonidovivo_test
DB_USER=postgres DB_PASSWORD='...' npm test
```
Resultado: **44 pruebas, 44 aprobadas**, ejecutadas sobre Amazon RDS. La evidencia está en `docs/evidencia-pruebas-integracion.txt`.

| Archivo | Qué prueba |
|---|---|
| `auth.test.js` | Registro, login, hash de la contraseña, token inválido o alterado |
| `usuarios.test.js` | CRUD de usuarios, roles, último administrador |
| `productos.test.js` | Catálogo con sesión, CRUD por rol, nombre duplicado |
| `pedidos.test.js` | Flujo de compra, regla de stock, compras simultáneas, estados, privacidad, retiro |
| `ubicaciones.test.js` | Tienda y puntos de retiro, permisos, una sola tienda |
| `resumen.test.js` | Resumen de ventas por día y por mes, hora de Chile, permisos |

## Despliegue en AWS
| Componente | Servicio |
|---|---|
| API (Express) y front (Vite) | EC2 con **Elastic IP** (la dirección no cambia al reiniciar el laboratorio) |
| Base de datos | **Amazon RDS** PostgreSQL 18, en la misma VPC, privada |
| Acceso a la base | Grupo de seguridad de RDS: TCP 5432 solo desde el grupo de seguridad de la EC2 |