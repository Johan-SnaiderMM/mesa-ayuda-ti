# Despliegue

La demo pública vive en dos proyectos de Vercel conectados al mismo repositorio (monorepo) y una base de datos PostgreSQL en Neon.

| Pieza | Dónde | Cómo |
|---|---|---|
| Web | Vercel, carpeta `apps/web` | Angular compilado a estático (`dist/web/browser`). `apps/web/vercel.json` reenvía `/api/*` a la API y devuelve `index.html` para las rutas de Angular. |
| API | Vercel, carpeta `apps/api` | NestJS como una sola función (Fluid compute). Vercel detecta `src/main.ts`. `apps/api/vercel.json` programa el cron diario. |
| Base de datos | Neon (plan gratuito), creada desde la integración de Vercel | La integración inyecta `DATABASE_URL` (con pooler) y `DATABASE_URL_UNPOOLED` como variables sensibles. |

Cada `git push` a `main` despliega las dos (y GitHub Actions corre las pruebas en paralelo).

## Comando de build de la API

```bash
npx prisma generate \
  && DATABASE_URL="$DATABASE_URL_UNPOOLED" npx prisma migrate deploy \
  && npm run build
```

Las migraciones se aplican con la conexión directa (sin pooler), que es la que Prisma recomienda para `migrate`. La función en ejecución usa la conexión con pooler.

## Variables de entorno de la API

`JWT_SECRET` y `CRON_SECRET` se generaron al azar y son sensibles (no se pueden leer después en el panel). `DATABASE_URL*` las pone la integración. El resto son valores simples: `JWT_EXPIRES_IN`, `TIMEZONE`, `DEMO_MODE=true`, `TRUST_PROXY=true`, `CORS_ORIGIN`.

## Demo pública

- Con `DEMO_MODE=true` las cuentas `@demo.mesa-ayuda.test` no se pueden modificar (ni siquiera entrando como administrador), para que nadie le cambie la clave a las cuentas con las que entran los demás.
- `GET /api/demo/reset` (el cron de Vercel manda `Authorization: Bearer <CRON_SECRET>`) vacía las tablas y vuelve a cargar los datos de demostración. Solo existe con `DEMO_MODE` y `CRON_SECRET`; en cualquier otro despliegue responde 404, y el secreto se compara en tiempo constante.
- El registro (10 por hora) y el inicio de sesión (20 por minuto) tienen su propio límite por IP, además del general de 120 por minuto.

## Lo que costó descubrir (y por qué el código es como es)

1. **`@nestjs/throttler` no carga en Vercel.** NestJS 12 es ESM puro y `@nestjs/throttler` (CommonJS) hace `require('@nestjs/common')`. Node 24 lo permite, pero el cargador de funciones de Vercel responde `ERR_REQUIRE_ESM`. Se reemplazó por un limitador de ventana fija propio (`src/common/limite`), con pruebas. Es el único paquete de la API que era CommonJS y dependía de Nest.
2. **`await bootstrap()` a nivel de módulo bloquea la función.** El cargador de Vercel espera a que el módulo de entrada termine de evaluarse antes de enviarle peticiones, y ese módulo no termina hasta que el servidor está escuchando. Resultado: 60 s de espera y `INTERNAL_FUNCTION_INVOCATION_FAILED`, sin ningún registro. Ahora `main.ts` llama a `bootstrap()` sin `await` (como en la guía de Vercel) y termina el proceso si falla.
3. **El compilador de Vercel interpreta distinto `import helmet from 'helmet'`.** Según se compile como ESM o CommonJS, TypeScript ve el import por defecto como la función o como el módulo entero. `src/app.setup.ts` lo resuelve de forma válida para los dos, y `test/seguridad.e2e-spec.ts` vigila que las cabeceras de `helmet` sigan saliendo.
4. **Un `await` al importar un módulo retrasa cada arranque en frío.** El hash de relleno de argon2 (para que un correo inexistente tarde lo mismo en el login) se calculaba al cargar `auth.service.ts`; ahora se calcula la primera vez que hace falta.
5. **Angular compila a `dist/web/browser`**, no a `dist/web`: el directorio de salida del proyecto de Vercel tiene que decirlo o la web responde 404.
6. **No tocar las bases de otros proyectos.** La integración de Neon ya tenía otras bases del mismo equipo; esta usa una propia (`mesa-ayuda-ti-db`) porque el reinicio de la demo vacía tablas.

## Límites conocidos

- El limitador de peticiones vive en la memoria de cada instancia de la API: frena abusos obvios, pero no es un límite exacto entre instancias.
- No hay recuperación de contraseña por correo: un administrador restablece la clave de otra persona (en la demo pública, solo en cuentas que no son de demostración).
- Las métricas se calculan leyendo los tickets del periodo y los activos, y agregando en la API: está bien para cientos o pocos miles de tickets; con millones habría que agregar en SQL.
