# Mesa de ayuda TI

Sistema de tickets de soporte, como un osTicket moderno hecho desde cero: **API en NestJS + Prisma + PostgreSQL** y **web en Angular**. Proyecto de portafolio de [Johan Moreno](https://github.com/Johan-SnaiderMM).

> **Estado: sprint 2 terminado** (ya se puede atender un ticket de principio a fin: estados con reglas, asignación, comentarios internos e historial, en la API y en la web). Faltan las métricas de SLA, la administración de usuarios y el despliegue (sprint 3). Los datos de la demo son 100 % ficticios.

## Qué hace hoy

- **Cuentas y roles:** registro (siempre como solicitante), inicio de sesión con JWT y contraseñas con argon2. Si desactivan una cuenta, su token deja de servir al instante.
- **Tickets:** crear (el plazo o SLA se calcula según la prioridad o la categoría), listar con **filtros, búsqueda por texto o por código (`TKT-0007`), orden y paginación**, ver el detalle y editar.
- **Quién ve qué:** el solicitante solo ve los suyos; el agente, los asignados a él y los que nadie atiende; el administrador, todos. Un ticket ajeno responde 404, no 403. Los comentarios internos solo los ven agentes y administradores.
- **Estados con reglas:** `abierto → en progreso → en espera / resuelto → cerrado`, con reapertura desde «resuelto». Cada cambio exige lo que corresponde: una **nota** al poner en espera, al resolver (la solución) y al reabrir; un **responsable** para cualquier estado distinto de «abierto» (si nadie lo tiene, quien empieza a atender se lo asigna); y el cierre es definitivo. Una transición inválida responde 409; si no tienes permiso, 403; si falta la nota, 400.
- **Sin pisarse entre dos personas:** si dos agentes cambian el mismo ticket a la vez, solo gana uno y el otro recibe un 409 claro (control de concurrencia en la base, probado con una carrera real).
- **Asignación:** el agente solo puede tomarlo para sí; el administrador, asignarlo a cualquier agente o administrador activo. No se puede quitar el responsable de un ticket ya en curso ni reasignar uno cerrado.
- **Comentarios:** el solicitante comenta en los suyos; agentes y administradores pueden marcar un comentario como **interno**. Un ticket cerrado ya no admite comentarios.
- **Historial:** cada cambio de estado y cada asignación queda registrado (quién, cuándo y la nota) y se ve como línea de tiempo.
- **Web (Angular):** la página del ticket ofrece **solo los botones que la API permite** a esa persona en ese estado, pide la nota en un cuadro cuando es obligatoria, muestra el motivo si la API rechaza algo y vuelve a leer el ticket; selector de responsable; comentarios con casilla «interno». Inicio de sesión con cuentas de demostración de un clic, filtros guardados en la URL, modo claro y oscuro automático, funciona en celular.
- **API documentada** con Swagger en `/api/docs`, validación estricta de datos, `helmet`, CORS y límite de peticiones.

## Qué falta (sprint 3)

- **SLA** con panel de métricas (tickets vencidos, tiempos de resolución por prioridad y por agente).
- Administración de usuarios (activar/desactivar, cambiar rol).
- Despliegue con una demo pública de cuentas ficticias.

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
npm test            # unitarias del dominio (SLA, códigos, visibilidad, estados y permisos)
npm run test:e2e    # integración contra PostgreSQL real (base mesa_ayuda_test): necesita la base arriba
cd ../web
npm test -- --watch=false    # componentes, servicios, guardas e interceptor
```

En total son **172 pruebas**: 27 unitarias y 72 de integración en la API, y 73 en la web. Las de integración levantan la API completa y comprueban, entre otras cosas, que un solicitante no ve tickets ajenos, que el plazo se recalcula al cambiar la prioridad, que desactivar una cuenta invalida su token, el ciclo de vida completo de un ticket, la tabla de qué rol puede hacer qué (409/403/400) y que dos agentes que cambian el mismo ticket a la vez no se pisan.

## Plan (sprints)

| Sprint | Contenido |
|---|---|
| 0 · Preparación | Monorepo, base de datos, modelo y datos de ejemplo, CI. ✔ |
| 1 · Núcleo | Autenticación y roles, tickets con filtros y paginación, Swagger; web: inicio de sesión, lista, nuevo ticket y detalle. ✔ |
| 2 · Flujo de trabajo | Máquina de estados, asignación, comentarios internos, historial; web: acciones en el detalle. **✔ terminado** |
| 3 · Cierre | SLA y métricas, panel, administración de usuarios, despliegue y documentación. **← sigue** |

Más detalle en [`docs/modelo-de-datos.md`](docs/modelo-de-datos.md).
