/** Convierte «true» / «false» de la URL en booleanos; cualquier otro valor se deja igual para que la validación lo rechace. */
export const aBooleano = ({ value }: { value: unknown }) => (value === 'true' || value === true ? true : value === 'false' || value === false ? false : value);

/** Recorta los espacios de los textos y deja en minúsculas los correos. */
export const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
export const correoNormalizado = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
