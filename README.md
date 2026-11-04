# Mesa de ayuda TI

Sistema de tickets de soporte, como un osTicket moderno hecho desde cero: **API en NestJS + Prisma + PostgreSQL** y **web en Angular**. Proyecto de portafolio de [Johan Moreno](https://github.com/Johan-SnaiderMM).

> **Estado: sprint 1 terminado** (autenticación, roles y tickets con filtros y paginación, en la API y en la web). El flujo de trabajo (estados, asignación, comentarios) llega en el sprint 2. Los datos de la demo son 100 % ficticios.

## Qué hace hoy (sprint 1)

- **Cuentas y roles:** registro (siempre como solicitante), inicio de sesión con JWT y contraseñas con argon2. Si desactivan una cuenta, su token deja de servir al instante.
- **Tickets:** crear (el plazo o SLA se calcula según la prioridad o la categoría), listar con **filtros, búsqueda por texto o por código (`TKT-0007`), orden y paginación**, ver el detalle con historial, y editar.
- **Quién ve qué:** el solicitante solo ve los suyos; el agente, los asignados a él y los que nadie atiende; el administrador, todos. Un ticket ajeno responde 404, no 403. Los comentarios internos solo los ven agentes y administradores.
- **Web (Angular):** inicio de sesión con cuentas de demostración de un clic, lista con filtros guardados en la URL, formulario de nuevo ticket con validación, detalle con línea de tiempo y comentarios; modo claro y oscuro automático, funciona en celular.
- **API documentada** con Swagger en `/api/docs`, validación estricta de datos, `helmet`, CORS y límite de peticiones.

## Qué va a hacer después

- Tres roles: **solicitante** (crea y sigue sus tickets), **agente** (atiende) y **administrador**.
- Tickets con **estados y reglas** (abierto → en progreso → en espera → resuelto → cerrado), asignación, comentarios (algunos internos) e historial.
- **SLA** por prioridad con marca de vencido, y **panel de métricas**.
- Documentación de la API con Swagger y una demo con cuentas ficticias.

## Tecnologías

| Parte | Tecnología |
|---|---|
| API | NestJS 12, TypeScript, Prisma 7 (con el adaptador `pg`), argon2, JWT, Swagger |
| Base de datos | PostgreSQL 17 |
| Web | Angular 22 (componentes standalone, signals, zoneless) y Angular Material 3 |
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
npx prisma db seed                  # usuarios, categorías y tickets de ejemplo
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

La pantalla de inicio de sesión tiene botones para entrar con cada una.

## Pruebas

```bash
cd apps/api
npm test            # unitarias del dominio (SLA, códigos, visibilidad)
npm run test:e2e    # integración contra PostgreSQL real (base mesa_ayuda_test): necesita la base arriba
cd ../web
npm test -- --watch=false    # componentes, servicios, guardas e interceptor
```

Las pruebas de integración levantan la API completa y comprueban, entre otras cosas, que un solicitante no ve tickets ajenos, que el plazo se recalcula al cambiar la prioridad y que desactivar una cuenta invalida su token.

## Plan (sprints)

| Sprint | Contenido |
|---|---|
| 0 · Preparación | Monorepo, base de datos, modelo y datos de ejemplo, CI. ✔ |
| 1 · Núcleo | Autenticación y roles, tickets con filtros y paginación, Swagger; web: inicio de sesión, lista, nuevo ticket y detalle. **✔ terminado** |
| 2 · Flujo de trabajo | Máquina de estados, asignación, comentarios internos, historial; web: acciones en el detalle. **← sigue** |
| 3 · Cierre | SLA y métricas, panel, administración de usuarios, despliegue y documentación |

Más detalle en [`docs/modelo-de-datos.md`](docs/modelo-de-datos.md).
