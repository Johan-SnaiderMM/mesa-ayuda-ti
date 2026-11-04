import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmetImportado from 'helmet';

// Según se compile (ESM o CommonJS, como hace el compilador de Vercel), TypeScript ve el import por defecto de helmet como la
// función o como el módulo entero; esto vale para los dos casos.
const helmet = ((helmetImportado as unknown as { default?: unknown }).default ?? helmetImportado) as typeof import('helmet').default;

/** Configuración común de la API: la usan `main.ts` y las pruebas de integración. */
export function configureApp(app: INestApplication, opciones: { swagger?: boolean } = {}): void {
  const config = app.get(ConfigService);

  // Detrás de Vercel todas las peticiones llegan por un proxy: sin esto el límite de peticiones vería una sola IP para todos.
  if (config.get<boolean>('TRUST_PROXY') === true) (app.getHttpAdapter().getInstance() as { set(clave: string, valor: unknown): void }).set('trust proxy', true);

  app.setGlobalPrefix('api');
  app.use(helmet());
  app.enableCors({ origin: config.getOrThrow<string>('CORS_ORIGIN').split(',').map((o) => o.trim()) });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // descarta campos que no están en el DTO
      forbidNonWhitelisted: true, // y avisa con un 400 en vez de ignorarlos en silencio
      transform: true,
    }),
  );

  if (opciones.swagger) {
    const documento = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Mesa de ayuda TI')
        .setDescription('API de la mesa de ayuda. Inicia sesión en POST /api/auth/login y pega el token con «Authorize».')
        .setVersion('0.1.0')
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup('api/docs', app, documento);
  }
}
