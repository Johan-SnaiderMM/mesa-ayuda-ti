# Mesa de ayuda TI

Sistema de tickets de soporte, como un osTicket moderno hecho desde cero: **API en NestJS + Prisma + PostgreSQL** y **web en Angular**. Proyecto de portafolio de [Johan Moreno](https://github.com/Johan-SnaiderMM).

> **Estado: sprint 0 (preparación).** El esqueleto, la base de datos y los datos de ejemplo están listos; las funciones llegan por sprints (ver el plan abajo). Los datos de la demo son 100 % ficticios.

## Qué va a hacer

- Tres roles: **solicitante** (crea y sigue sus tickets), **agente** (atiende) y **administrador**.
- Tickets con **estados y reglas** (abierto → en progreso → en espera → resuelto → cerrado), asignación, comentarios (algunos internos) e historial.
- **SLA** por prioridad con marca de vencido, y **panel de métricas**.
- Documentación de la API con Swagger y una demo con cuentas ficticias.

## Tecnologías

| Parte | Tecnología |
|---|---|
| API | NestJS 12, TypeScript, Prisma 7 (con el adaptador `pg`), argon2 |
| Base de datos | PostgreSQL 17 |
| Web | Angular 22 (componentes standalone, signals, zoneless) |
| Pruebas | Vitest (API y web) |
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
npm run start:dev                   # API en http://localhost:3000

# 3) Web
cd ../web && npm start              # http://localhost:4200
```

Las cuentas de demostración usan el correo `…@demo.mesa-ayuda.test` y la clave que imprime el seed.

## Plan (sprints)

| Sprint | Contenido |
|---|---|
| 0 · Preparación | Monorepo, base de datos, modelo y datos de ejemplo, CI. **← estás aquí** |
| 1 · Núcleo | Autenticación y roles, CRUD de tickets con filtros y paginación, Swagger; web: inicio de sesión, lista y nuevo ticket |
| 2 · Flujo de trabajo | Máquina de estados, asignación, comentarios internos, historial; web: detalle con línea de tiempo |
| 3 · Cierre | SLA y métricas, panel, administración de usuarios, despliegue y documentación |

Más detalle en [`docs/modelo-de-datos.md`](docs/modelo-de-datos.md).
