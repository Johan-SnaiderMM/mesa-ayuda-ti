# Mesa de ayuda TI

Sistema de tickets de soporte, como un osTicket moderno hecho desde cero: **API en NestJS + Prisma + PostgreSQL** y **web en Angular**, con estados que se validan, asignación, comentarios internos, historial, **panel de métricas de SLA** y administración de usuarios. Proyecto de portafolio de [Johan Moreno](https://github.com/Johan-SnaiderMM).

## Pruébalo en línea

**https://mesa-ayuda-ti-sandy.vercel.app**: la pantalla de inicio de sesión tiene botones para entrar como solicitante, agente o administrador. Es una demo compartida con **datos 100 % ficticios**: las cuentas de demostración están protegidas (no se pueden cambiar ni desactivar) y un cron diario vuelve a cargar los datos. La primera petición puede tardar unos segundos mientras despierta la API.

| Panel de métricas | Gráfico y SLA por prioridad |
|---|---|
| ![Resumen del panel](docs/capturas/metricas-resumen.jpg) | ![Tickets por día y SLA por prioridad](docs/capturas/metricas-grafico.jpg) |

| Detalle del ticket | Administración de usuarios |
|---|---|
| ![Detalle con acciones, comentarios internos e historial](docs/capturas/ticket-detalle.jpg) | ![Lista de cuentas](docs/capturas/usuarios.jpg) |

## Qué hace

- **Cuentas y roles:** registro (siempre como solicitante), inicio de sesión con JWT y contraseñas con argon2. Si desactivan una cuenta o le cambian el rol, el efecto es inmediato aunque tenga un token vigente.
- **Tickets:** crear (el plazo o SLA se calcula según la prioridad o la categoría), listar con **filtros, búsqueda por texto o por código (`TKT-0007`), orden y paginación**, ver el detalle y editar. La lista abre **ordenada por urgencia**, no por orden de llegada: primero los pendientes vencidos, luego los de mayor prioridad y plazo más cercano, y al final los resueltos y cerrados (`sort=urgency`; también se puede ordenar por prioridad, plazo, código o fecha de creación).
- **Quién ve qué:** el solicitante solo ve los suyos; el agente, los asignados a él y los que nadie atiende; el administrador, todos. Un ticket ajeno responde 404, no 403. Los comentarios internos solo los ven agentes y administradores.
- **Estados con reglas:** `abierto → en progreso → en espera / resuelto → cerrado`, con reapertura desde «resuelto». Cada cambio exige lo que corresponde: una **nota** al poner en espera, al resolver (la solución) y al reabrir; un **responsable** para cualquier estado distinto de «abierto»; y el cierre es definitivo. Transición inválida: 409; sin permiso: 403; falta la nota: 400.
- **Sin pisarse entre dos personas:** si dos agentes cambian el mismo ticket a la vez, solo gana uno y el otro recibe un 409 claro (control de concurrencia en la base, probado con una carrera real).
- **Asignación, comentarios e historial:** el agente solo toma tickets para sí; el administrador asigna a cualquier agente. Cada cambio de estado y cada asignación queda en una línea de tiempo (quién, cuándo y la nota).
- **Panel de métricas (administradores):** cumplimiento del SLA, tiempo de resolución (mediana y promedio), vencidos, sin asignar, tickets creados y resueltos por día, y reparto por prioridad, estado, categoría y agente, con periodos de 7, 14, 30 o 90 días. Los días se cuentan en la zona horaria de la organización (`America/Bogota` por defecto), no en UTC. El gráfico es SVG propio, con tooltip, teclado y una vista de tabla.
- **Administración de usuarios (administradores):** lista con filtros, alta con rol, cambio de rol, desactivar y restablecer contraseña. Nadie puede quitarse su propio rol ni desactivarse, y no se desactiva ni se baja de rol a quien tiene tickets activos asignados.
- **Web (Angular):** la página del ticket ofrece **solo los botones que la API permite** a esa persona en ese estado; muestra el motivo si la API rechaza algo; modo claro y oscuro automático; funciona en celular.
- **API documentada** con Swagger en `/api/docs`, validación estricta de datos, `helmet`, CORS y límite de peticiones por IP.

## Arquitectura

```
Navegador ──▶ Vercel (web, Angular estático) ──/api/*──▶ Vercel (API, NestJS en una función) ──▶ Neon (PostgreSQL)
```

La web reenvía `/api` a la API con un `rewrite` (mismo origen: sin CORS). La API es una sola función de Vercel; la base es PostgreSQL en Neon, creada desde la integración de Vercel. Las migraciones se aplican en cada despliegue y un cron diario recarga los datos de la demo. Los detalles y las lecciones del despliegue están en [`docs/despliegue.md`](docs/despliegue.md).

## Tecnologías

| Parte | Tecnología |
|---|---|
| API | NestJS 12, TypeScript, Prisma 7 (con el adaptador `pg`), argon2, JWT, Swagger |
| Base de datos | PostgreSQL 17 (local) · Neon (producción) |
| Web | Angular 22 (componentes standalone, signals, zoneless) y Angular Material 3 |
| Despliegue | Vercel (web y API), GitHub Actions para la integración continua |
| Pruebas | Vitest: unitarias, de componentes y de **integración contra PostgreSQL real** |
| Calidad | oxlint, GitHub Actions |

## Cómo correrlo

Requisitos: Node 24 y npm. Docker es opcional.

```bash
npm run instalar                    # instala la raíz, la API y la web

# 1) Base de datos (elige una; déjala corriendo en su propia terminal)
npm run db:local                    # PostgreSQL real sin Docker, datos en .data/
# docker compose up -d db           # o con Docker (mismos usuario, clave y puerto)

# 2) API: migraciones y datos de ejemplo
cd apps/api
npx prisma migrate dev              # crea las tablas
npx prisma db seed                  # usuarios, categorías y 66 tickets con historial de 4 semanas
npm run start:dev                   # API en http://localhost:3000/api  (Swagger: /api/docs)

# 3) Web
cd ../web && npm start              # http://localhost:4200 (redirige /api a la API con un proxy)
```

**Cuentas de demostración** (datos ficticios, las crea el seed). Clave de todas: `Demo-2026!`

| Rol | Correo |
|---|---|
| Solicitante | `solicitante1@demo.mesa-ayuda.test` |
| Agente | `agente1@demo.mesa-ayuda.test` |
| Administrador | `admin@demo.mesa-ayuda.test` |

**Variables de entorno de la API** (`apps/api/.env`, hay un `.env.example`):

| Variable | Para qué |
|---|---|
| `DATABASE_URL` | Conexión a PostgreSQL (obligatoria) |
| `JWT_SECRET` | Firma de los tokens, mínimo 32 caracteres (obligatoria) |
| `JWT_EXPIRES_IN` | Duración de la sesión (por defecto `8h`) |
| `CORS_ORIGIN` | Orígenes permitidos, separados por comas |
| `TIMEZONE` | Zona horaria de las métricas (por defecto `America/Bogota`) |
| `DEMO_MODE` | `true` en la demo pública: las cuentas de demostración no se pueden modificar |
| `CRON_SECRET` | Con `DEMO_MODE`, habilita `/api/demo/reset` (lo llama el cron de Vercel con este secreto) |
| `TRUST_PROXY` | `true` detrás de un proxy, para limitar peticiones por la IP real |

## Pruebas

```bash
cd apps/api
npm test            # unitarias del dominio (SLA, estados, permisos, métricas, cuentas, limitador)
npm run test:e2e    # integración contra PostgreSQL real (base mesa_ayuda_test): necesita la base arriba
cd ../web
npm test -- --watch=false    # componentes, servicios, guardas e interceptor
```

En total son **312 pruebas**: 72 unitarias y 114 de integración en la API, y 126 en la web. Las de integración levantan la API completa y comprueban, entre otras cosas, que un solicitante no ve tickets ajenos, el ciclo de vida completo de un ticket, la tabla de qué rol puede hacer qué (409/403/400), que dos agentes que cambian el mismo ticket a la vez no se pisan, las cifras exactas del panel de métricas sobre un escenario conocido, y que un cambio de rol o una desactivación vale al instante con el token que la persona ya tenía.

## Plan (sprints)

| Sprint | Contenido |
|---|---|
| 0 · Preparación | Monorepo, base de datos, modelo y datos de ejemplo, CI. ✔ |
| 1 · Núcleo | Autenticación y roles, tickets con filtros y paginación, Swagger; web: inicio de sesión, lista, nuevo ticket y detalle. ✔ |
| 2 · Flujo de trabajo | Máquina de estados, asignación, comentarios internos, historial; web: acciones en el detalle. ✔ |
| 3 · Cierre | Panel de métricas de SLA, administración de usuarios, demo pública en Vercel + Neon y documentación. **✔ terminado** |

Más detalle en [`docs/modelo-de-datos.md`](docs/modelo-de-datos.md) y [`docs/despliegue.md`](docs/despliegue.md).
