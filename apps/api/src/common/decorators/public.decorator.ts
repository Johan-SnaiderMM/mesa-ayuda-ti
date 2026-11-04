import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
/** Marca una ruta como pública: no exige token. Todo lo demás sí lo exige. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
