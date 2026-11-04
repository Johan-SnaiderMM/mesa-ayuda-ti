import { dejaDeAtender, esCuentaDeDemostracion, validarCambioDeCuenta } from './cuentas.js';

const admin = { id: 'admin' };
const agente = { id: 'agente', email: 'agente@empresa.com', role: 'AGENT' as const, active: true };
const solicitante = { id: 'sol', email: 'sol@empresa.com', role: 'REQUESTER' as const, active: true };

describe('cuentas de demostración', () => {
  it('se reconocen por el dominio, sin importar las mayúsculas', () => {
    expect(esCuentaDeDemostracion('admin@demo.mesa-ayuda.test')).toBe(true);
    expect(esCuentaDeDemostracion('Admin@DEMO.mesa-ayuda.TEST')).toBe(true);
    expect(esCuentaDeDemostracion('admin@empresa.com')).toBe(false);
    expect(esCuentaDeDemostracion('x@otro.demo.mesa-ayuda.test.com')).toBe(false);
  });
});

describe('quién puede cambiar qué cuenta', () => {
  const normal = { modoDemo: false };

  it('un administrador puede cambiar el rol, desactivar o restablecer la clave de otra persona', () => {
    expect(validarCambioDeCuenta(admin, agente, { role: 'ADMIN' }, normal)).toEqual({ ok: true });
    expect(validarCambioDeCuenta(admin, agente, { active: false }, normal)).toEqual({ ok: true });
    expect(validarCambioDeCuenta(admin, agente, { password: 'otra-clave-larga' }, normal)).toEqual({ ok: true });
  });

  it('nadie se quita su propio rol ni desactiva su propia cuenta', () => {
    const yo = { ...agente, id: 'admin', role: 'ADMIN' as const };
    expect(validarCambioDeCuenta(admin, yo, { role: 'AGENT' }, normal)).toEqual({ ok: false, motivo: 'a-si-mismo' });
    expect(validarCambioDeCuenta(admin, yo, { active: false }, normal)).toEqual({ ok: false, motivo: 'a-si-mismo' });
  });

  it('sí puede cambiarse el nombre y la clave, o «cambiar» el rol por el mismo que ya tiene', () => {
    const yo = { ...agente, id: 'admin', role: 'ADMIN' as const };
    expect(validarCambioDeCuenta(admin, yo, { name: 'Nuevo nombre', password: 'otra-clave-larga' }, normal)).toEqual({ ok: true });
    expect(validarCambioDeCuenta(admin, yo, { role: 'ADMIN', active: true }, normal)).toEqual({ ok: true });
  });

  it('en modo demostración las cuentas de la demo no se tocan, pero las demás sí', () => {
    const demo = { ...solicitante, email: 'solicitante1@demo.mesa-ayuda.test' };
    expect(validarCambioDeCuenta(admin, demo, { name: 'Otro' }, { modoDemo: true })).toEqual({ ok: false, motivo: 'demo' });
    expect(validarCambioDeCuenta(admin, demo, { name: 'Otro' }, normal)).toEqual({ ok: true });
    expect(validarCambioDeCuenta(admin, solicitante, { role: 'AGENT' }, { modoDemo: true })).toEqual({ ok: true });
  });
});

describe('cuándo se deja de atender', () => {
  it('un agente que baja a solicitante o se desactiva deja de atender', () => {
    expect(dejaDeAtender(agente, { role: 'REQUESTER' })).toBe(true);
    expect(dejaDeAtender(agente, { active: false })).toBe(true);
  });

  it('subir de rol, cambiar entre agente y administrador o quedarse igual no cuenta', () => {
    expect(dejaDeAtender(agente, { role: 'ADMIN' })).toBe(false);
    expect(dejaDeAtender(agente, { role: 'AGENT', active: true })).toBe(false);
    expect(dejaDeAtender(solicitante, { role: 'AGENT' })).toBe(false);
  });

  it('un solicitante nunca «deja de atender», ni una cuenta que ya estaba desactivada', () => {
    expect(dejaDeAtender(solicitante, { active: false })).toBe(false);
    expect(dejaDeAtender({ role: 'AGENT', active: false }, { active: false })).toBe(false);
  });
});
