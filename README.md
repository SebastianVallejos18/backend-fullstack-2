# Sonido Vivo – Backend (Examen Final Transversal)

API REST de la tienda **Sonido Vivo** en **Node.js + Express**, con base de datos **PostgreSQL en Amazon RDS**, autenticación con **JWT** y pago en línea con **Mercado Pago** (modo de prueba).

- **Frontend:** [Sonido-vivo-Fullstack-2-React](https://github.com/SebastianVallejos18/Sonido-vivo-Fullstack-2-React)
- **Aplicación desplegada:** http://32.195.40.10:5173
- **Documentación Swagger:** http://32.195.40.10:5173/api-docs

Desarrollo Full Stack II (DSY1104) · Sección 003D · Equipo 6 · Caso B

## Integrantes
- Sebastian Vallejos (seb.vallejos@duocuc.cl)
- Enzo Arriati (en.arriati@duocuc.cl)

## Qué resuelve

| Módulo | Qué hace |
|---|---|
| Autenticación | Registro (siempre como CLIENTE) e inicio de sesión con JWT (vigencia de 2 h). Contraseñas con hash bcrypt. |
| Usuarios | CRUD solo para ADMIN: crear, editar, asignar rol, desactivar y reactivar. No permite dejar el sistema sin administradores. |
| Catálogo | Productos con código, marca, modelo, categoría, precio, stock, stock mínimo, imagen y descuento. ADMIN y VENDEDOR crean y editan; solo ADMIN desactiva. |
| Categorías | CRUD: ADMIN y VENDEDOR crean y renombran; solo ADMIN desactiva y reactiva. No se desactiva una categoría con productos activos. |
| Stock crítico | Lista de productos con stock igual o menor que su stock mínimo (ADMIN y VENDEDOR). |
| Pedidos (flujo principal) | El cliente compra con despacho o con retiro en un punto elegido. El stock se descuenta en una transacción y el pedido nace pendiente de pago. El estado solo avanza, y solo con el pago aprobado: En preparación → Despachado → Entregado. |
| Pagos (Mercado Pago) | El servidor crea el cobro (Checkout Pro) con los precios guardados, consulta el pago directamente en Mercado Pago y lo registra. Si se rechaza, el pedido se anula y el stock vuelve una sola vez. |
| Historial y seguimiento | Cada cambio de estado queda en `pedido_estados`, con fecha y usuario. Al despachar se guarda el código de seguimiento. ADMIN ve los pedidos de cualquier usuario. |
| Perfil | Cada usuario ve y edita su nombre, correo, teléfono y dirección, y cambia su contraseña con la actual. No puede cambiar su rol. |
| Ubicaciones (mapa) | Tienda física y puntos de retiro con coordenadas. Solo ADMIN los administra. |
| Reportes | Totales, ventas por día o por mes, productos más vendidos y pedidos por estado de entrega y de pago de un período. Solo ADMIN. |

**Regla de seguridad del caso:** todos los endpoints exigen sesión, excepto `POST /auth/registro`, `POST /auth/login` y `GET /health`.

## Cómo está organizado
```
server.js                  arranca el servidor (puerto 8080)
src/app.js                 configura Express, CORS, Swagger y conecta las rutas
src/config/db.js           conexión a PostgreSQL (Pool, con SSL para RDS)
src/config/mercadopago.js  cliente de Mercado Pago con el Access Token del .env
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
Está en PostgreSQL y el modelo está normalizado en 3FN. Tiene 7 tablas: `usuarios`, `categorias`, `productos`, `pedidos`, `detalle_pedido`, `pedido_estados` y `ubicaciones` (ver el diagrama entidad-relación más abajo).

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
| **El pago se consulta a Mercado Pago desde el servidor** | El navegador solo informa el id del pago: el backend lo busca en Mercado Pago, compara el monto con el total y bloquea la fila del pedido (`FOR UPDATE`) para registrarlo una sola vez. |
| **Pruebas de integración** con `node:test` + `supertest` | Se prueba la API real contra una base PostgreSQL real, aparte (`_test`), incluidos los casos de error. |

## Diagrama entidad-relación
```mermaid
erDiagram
    USUARIOS ||--o{ PEDIDOS : "realiza"
    PEDIDOS ||--|{ DETALLE_PEDIDO : "contiene"
    PRODUCTOS ||--o{ DETALLE_PEDIDO : "aparece en"
    CATEGORIAS |o--o{ PRODUCTOS : "agrupa"
    UBICACIONES |o--o{ PEDIDOS : "punto de retiro de"
    PEDIDOS ||--|{ PEDIDO_ESTADOS : "registra"
    USUARIOS |o--o{ PEDIDO_ESTADOS : "registra el cambio (vendedor o admin)"

    USUARIOS {
        int id PK
        varchar nombre
        varchar email UK
        varchar password_hash
        varchar rol "ADMIN, VENDEDOR o CLIENTE"
        varchar telefono
        varchar direccion
        boolean activo
        timestamp creado_en
    }
    CATEGORIAS {
        int id PK
        varchar slug UK
        varchar titulo UK "sin importar mayúsculas"
        boolean activo
    }
    PRODUCTOS {
        int id PK
        varchar codigo UK
        varchar nombre UK
        varchar marca
        varchar modelo
        text descripcion
        int precio
        int stock "nunca negativo"
        int stock_minimo "0 o más, por defecto 3"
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
        varchar estado "EN_PREPARACION, DESPACHADO, ENTREGADO o ANULADO"
        varchar estado_pago "PENDIENTE, APROBADO o RECHAZADO"
        varchar mp_preferencia_id
        varchar mp_pago_id
        varchar codigo_seguimiento "solo despacho"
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
    PEDIDO_ESTADOS {
        int id PK
        int pedido_id FK
        varchar estado
        int usuario_id FK
        varchar detalle
        timestamptz creado_en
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
Imagen del modelo (hecho en draw.io): [Modelo entidad-relación](https://drive.google.com/file/d/1KH0V1MdgvYhVCjU1zJqMQFjz9VYhsCO0/view?usp=drive_link)

El modelo está en 3FN: la categoría, los datos del cliente, la dirección del punto de retiro y cada cambio de estado viven en su propia tabla y se referencian por id.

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
    A->>DB: INSERT pedidos (estado_pago PENDIENTE) y detalle_pedido (precio del servidor)
    A->>DB: INSERT pedido_estados (EN_PREPARACION, "Pedido creado")
    A->>DB: COMMIT
    A-->>F: 201 pedido creado, pendiente de pago
    F-->>C: carrito vacío y paso a pagar con Mercado Pago
```

### Pagar con Mercado Pago
```mermaid
sequenceDiagram
    actor C as Cliente
    participant F as Frontend (React)
    participant A as API (Express)
    participant MP as Mercado Pago
    participant DB as PostgreSQL (RDS)

    F->>A: POST /api/v1/pagos/preferencia { pedido_id }
    A->>DB: SELECT pedido (dueño y PENDIENTE, si no 403 o 409)
    A->>MP: crear preferencia con los productos y precios guardados
    MP-->>A: id e init_point
    A->>DB: UPDATE pedidos SET mp_preferencia_id
    A-->>F: 201 { init_point }
    F->>MP: el cliente paga en Checkout Pro
    C->>F: vuelve a la tienda o presiona "Ya pagué: verificar pago"
    F->>A: POST /api/v1/pagos/confirmar { pago_id } o /pagos/verificar { pedido_id }
    A->>MP: consulta el pago (por id o por external_reference = pedido)
    MP-->>A: estado y monto
    A->>A: el monto debe ser igual al total, si no 409
    A->>DB: BEGIN y SELECT ... FOR UPDATE (solo si sigue PENDIENTE)
    alt aprobado
        A->>DB: UPDATE estado_pago = APROBADO
    else rechazado o cancelado
        A->>DB: UPDATE estado = ANULADO, estado_pago = RECHAZADO
        A->>DB: devuelve el stock e INSERT pedido_estados (ANULADO)
    end
    A->>DB: COMMIT
    A-->>F: 200 pedido actualizado
```

### Avanzar el estado (despacho con código de seguimiento)
```mermaid
sequenceDiagram
    actor V as Vendedor
    participant F as Frontend (React)
    participant A as API (Express)
    participant DB as PostgreSQL (RDS)

    V->>F: Marcar Despachado (con código de seguimiento)
    F->>A: PATCH /api/v1/pedidos/{id}/estado { estado, codigo_seguimiento }
    A->>A: exigirRol(ADMIN, VENDEDOR) y validar el código (4 a 30 caracteres), si no 403 o 400
    A->>DB: SELECT pedido
    A->>A: pago APROBADO y estado siguiente en orden, si no 409
    A->>DB: BEGIN
    A->>DB: UPDATE pedidos SET estado, codigo_seguimiento
    A->>DB: INSERT pedido_estados (estado, detalle, usuario)
    A->>DB: COMMIT
    A-->>F: 200 pedido con su historial
```

## Estado del trabajo (cierre, 14 de diciembre)
| Funcionalidad | Diseñado | Implementado | Probado |
|---|---|---|---|
| Registro e inicio de sesión con JWT y roles | Sí | Sí | Sí |
| CRUD de usuarios (solo ADMIN), sin dejar el sistema sin administrador | Sí | Sí | Sí |
| Catálogo con código, marca, modelo, stock y descuentos (CRUD por rol) | Sí | Sí | Sí |
| CRUD de categorías, sin desactivar una con productos activos | Sí | Sí | Sí |
| Stock crítico (stock igual o menor que el mínimo) | Sí | Sí | Sí |
| Pedidos: crear, listar, ver detalle y cambiar estado (solo con pago aprobado) | Sí | Sí | Sí |
| Historial de estados y código de seguimiento | Sí | Sí | Sí |
| Pedidos de cada usuario para el ADMIN | Sí | Sí | Sí |
| Perfil: datos, teléfono, dirección y cambio de contraseña | Sí | Sí | Sí |
| Regla de stock con transacción (409) y compras simultáneas | Sí | Sí | Sí |
| Cada cliente ve solo sus pedidos (403) | Sí | Sí | Sí |
| Ubicaciones del mapa: tienda y puntos de retiro | Sí | Sí | Sí |
| Retiro en el punto elegido | Sí | Sí | Sí |
| Resumen de ventas por período y pedidos por estado (ADMIN) | Sí | Sí | Sí |
| Todo exige sesión excepto login y registro | Sí | Sí | Sí |
| Swagger con las 36 operaciones | Sí | Sí | Sí |
| Base en Amazon RDS privada con permisos mínimos | Sí | Sí | Sí |
| Pago en línea con Mercado Pago (modo de prueba) | Sí | Sí | Sí |
| Contenedores Docker | No | No | No (trabajo futuro) |

## Ejecutar en local
Requisitos: Node 22 y PostgreSQL.

```bash
npm install
cp .env.example .env        # completar DB_PASSWORD, JWT_SECRET y MP_ACCESS_TOKEN (el .env no se sube a GitHub)

# crear las tablas y los datos iniciales, en este orden
for f in usuarios productos categorias_y_catalogo catalogo_inicial pedidos ubicaciones pedidos_retiro \
         pagos stock_critico historial perfil categorias_crud; do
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
| `MP_ACCESS_TOKEN` | *(Access Token de prueba de la cuenta vendedora)* | Credencial con la que el backend crea cobros y consulta pagos en Mercado Pago |
| `APP_URL` | `http://localhost:5173` | Dirección del front, para las URL de regreso de Mercado Pago |

Ningún secreto se sube al repositorio, se escribe en la documentación ni aparece en capturas.

## Documentación Swagger
- En el despliegue: http://32.195.40.10:5173/api-docs (el front reenvía `/api` y `/api-docs` a la API).
- En local: http://localhost:8080/api-docs

Para probar las rutas protegidas:
1. Ejecuta `POST /auth/login`.
2. Copia el `token` de la respuesta.
3. Presiona **Authorize** y pega solo el token, sin la palabra "Bearer".

## Endpoints (36 operaciones, base `/api/v1`)
| Método | Ruta | Acceso | Respuestas |
|---|---|---|---|
| GET | `/health` | Público | 200 |
| POST | `/auth/registro` | Público (rol CLIENTE) | 201, 400, 409 |
| POST | `/auth/login` | Público | 200, 400, 401 |
| GET | `/auth/perfil` | Con sesión (el propio usuario) | 200, 401, 404 |
| PUT | `/auth/perfil` | Con sesión (el propio usuario) | 200, 400, 401, 409 |
| GET | `/usuarios` | ADMIN | 200, 401, 403 |
| POST | `/usuarios` | ADMIN | 201, 400, 401, 403, 409 |
| GET | `/usuarios/{id}` | ADMIN o el mismo usuario | 200, 400, 401, 403, 404 |
| PUT | `/usuarios/{id}` | ADMIN | 200, 400, 401, 403, 404, 409 |
| DELETE | `/usuarios/{id}` | ADMIN (desactiva) | 200, 400, 401, 403, 404, 409 |
| PATCH | `/usuarios/{id}/activar` | ADMIN | 200, 400, 401, 403, 404 |
| GET | `/productos/categorias` | Con sesión | 200, 401 |
| GET | `/productos/criticos` | ADMIN, VENDEDOR | 200, 401, 403 |
| GET | `/productos` | Con sesión | 200, 401 |
| POST | `/productos` | ADMIN, VENDEDOR | 201, 400, 401, 403, 409 |
| GET | `/productos/{id}` | Con sesión | 200, 400, 401, 404 |
| PUT | `/productos/{id}` | ADMIN, VENDEDOR | 200, 400, 401, 403, 404, 409 |
| DELETE | `/productos/{id}` | ADMIN (desactiva) | 200, 400, 401, 403, 404 |
| GET | `/categorias` | Con sesión | 200, 401 |
| POST | `/categorias` | ADMIN, VENDEDOR | 201, 400, 401, 403, 409 |
| PUT | `/categorias/{id}` | ADMIN, VENDEDOR | 200, 400, 401, 403, 404, 409 |
| DELETE | `/categorias/{id}` | ADMIN (desactiva; 409 si tiene productos activos) | 200, 400, 401, 403, 404, 409 |
| PATCH | `/categorias/{id}/activar` | ADMIN | 200, 400, 401, 403, 404 |
| POST | `/pedidos` | CLIENTE | 201, 400, 401, 403, 409 |
| GET | `/pedidos` | CLIENTE ve los suyos; ADMIN y VENDEDOR, todos; ADMIN filtra con `?usuario_id=` | 200, 400, 401, 403 |
| GET | `/pedidos/resumen` | ADMIN | 200, 400, 401, 403 |
| GET | `/pedidos/estados` | ADMIN | 200, 400, 401, 403 |
| GET | `/pedidos/{id}` | Dueño del pedido, ADMIN o VENDEDOR (incluye el historial) | 200, 400, 401, 403, 404 |
| PATCH | `/pedidos/{id}/estado` | ADMIN, VENDEDOR (solo con pago aprobado) | 200, 400, 401, 403, 404, 409 |
| POST | `/pagos/preferencia` | CLIENTE dueño del pedido, ADMIN | 201, 400, 401, 403, 404, 409, 502 |
| POST | `/pagos/confirmar` | CLIENTE dueño del pedido, ADMIN | 200, 400, 401, 403, 404, 409, 502 |
| POST | `/pagos/verificar` | CLIENTE dueño del pedido, ADMIN | 200, 400, 401, 403, 404, 502 |
| GET | `/ubicaciones` | Con sesión | 200, 401 |
| POST | `/ubicaciones` | ADMIN | 201, 400, 401, 403, 409 |
| PUT | `/ubicaciones/{id}` | ADMIN | 200, 400, 401, 403, 404, 409 |
| DELETE | `/ubicaciones/{id}` | ADMIN (la tienda física no se puede desactivar) | 200, 400, 401, 403, 404, 409 |

Todas las respuestas son JSON, y los errores tienen la forma `{"error": "mensaje"}`.

## Reglas de negocio destacadas
- **Stock:** el pedido descuenta el stock dentro de una transacción, con `UPDATE ... WHERE stock >= cantidad`. Si un producto no alcanza, responde 409 y no se guarda nada. Dos compras simultáneas no pueden vender la misma unidad.
- **Precio:** el total lo calcula el servidor con el precio y el descuento vigentes. `detalle_pedido.precio_unitario` guarda lo que se pagó.
- **Estado:** solo avanza y solo si el pago está aprobado; si no, responde 409. El código de seguimiento se guarda al despachar un pedido con despacho.
- **Pago:** el cobro se crea con los precios guardados en el pedido. El resultado se consulta a Mercado Pago desde el servidor y el monto debe coincidir con el total (409). Un pago rechazado anula el pedido y devuelve el stock una sola vez, aunque llegue dos veces.
- **Historial:** cada cambio de estado se guarda en `pedido_estados` dentro de la misma transacción que lo produce.
- **Categorías:** no se desactiva una categoría con productos activos (409); el título no se repite sin importar mayúsculas.
- **Stock crítico:** un producto es crítico cuando `stock <= stock_minimo`; lo calcula la base de datos.
- **Perfil:** el rol no se cambia desde el perfil (400) y cambiar la contraseña exige la actual.
- **Privacidad:** un cliente solo ve sus propios pedidos; el de otro cliente responde 403.
- **Administradores:** no se puede desactivar ni quitarle el rol al último ADMIN (409).
- **Tienda física:** debe existir una sola y no se puede desactivar (409).

## Pruebas de integración
Corren contra una base aparte (`sonidovivo_test`), que se borra y se recrea en cada archivo. Si el nombre de la base no termina en `_test`, se niegan a correr.

```bash
createdb -h DB_HOST -U postgres sonidovivo_test
DB_USER=postgres DB_PASSWORD='...' npm test

# con cobertura
DB_USER=postgres DB_PASSWORD='...' node --test --test-concurrency=1 --experimental-test-coverage \
  --test-coverage-include="src/**" "tests/*.test.js"
```
Resultado: **69 pruebas, 69 aprobadas**, ejecutadas sobre Amazon RDS, con **89,55 % de líneas, 70,45 % de ramas y 96,67 % de funciones** cubiertas. La evidencia está en `docs/cobertura-backend.txt` y el detalle en el Informe de cobertura de pruebas (carpeta de Drive).

| Archivo | Qué prueba |
|---|---|
| `auth.test.js` | Registro, login, hash de la contraseña, token inválido o alterado, perfil y cambio de contraseña |
| `usuarios.test.js` | CRUD de usuarios, roles, último administrador |
| `productos.test.js` | Catálogo con sesión, CRUD por rol, nombre o código duplicado, stock crítico |
| `categorias.test.js` | CRUD de categorías, título duplicado, no desactivar con productos activos |
| `pedidos.test.js` | Flujo de compra, regla de stock, compras simultáneas, estados con pago aprobado, historial, código de seguimiento, privacidad, retiro |
| `pagos.test.js` | Preferencia, pago aprobado, rechazado (anula y devuelve el stock una vez), pendiente, verificación, montos y dueños que no calzan |
| `ubicaciones.test.js` | Tienda y puntos de retiro, permisos, una sola tienda |
| `resumen.test.js` | Resumen de ventas por día y por mes, pedidos por estado, hora de Chile, permisos |

## Despliegue en AWS
| Componente | Servicio |
|---|---|
| API (Express) y front (Vite) | EC2 con **Elastic IP** (la dirección no cambia al reiniciar el laboratorio) |
| Base de datos | **Amazon RDS** PostgreSQL 18, en la misma VPC, privada |
| Acceso a la base | Grupo de seguridad de RDS: TCP 5432 solo desde el grupo de seguridad de la EC2 |