import type { TicketStatus } from '../../generated/prisma/client.js';
import { esTransicionValida, exigeAgente, exigeNota, TRANSICIONES } from './estados.js';
import { puedeComentar, puedeComentarInterno, transicionesPermitidas, validarAsignacion, type DatosDeTicket } from './permisos.js';

const ESTADOS: TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'CLOSED'];

describe('máquina de estados', () => {
  it('permite exactamente las transiciones del diseño', () => {
    expect(TRANSICIONES.OPEN).toEqual(['IN_PROGRESS']);
    expect(TRANSICIONES.IN_PROGRESS).toEqual(['ON_HOLD', 'RESOLVED']);
    expect(TRANSICIONES.ON_HOLD).toEqual(['IN_PROGRESS']);
    expect(TRANSICIONES.RESOLVED).toEqual(['CLOSED', 'IN_PROGRESS']);
    expect(TRANSICIONES.CLOSED).toEqual([]);
  });

  it('ninguna transición lleva al mismo estado (no hay «cambios» vacíos)', () => {
    for (const e of ESTADOS) expect(esTransicionValida(e, e)).toBe(false);
  });

  it('no se puede saltar pasos: de abierto no se pasa a resuelto ni a cerrado', () => {
    expect(esTransicionValida('OPEN', 'RESOLVED')).toBe(false);
    expect(esTransicionValida('OPEN', 'CLOSED')).toBe(false);
    expect(esTransicionValida('IN_PROGRESS', 'CLOSED')).toBe(false);
    expect(esTransicionValida('ON_HOLD', 'RESOLVED')).toBe(false);
  });

  it('un ticket cerrado es definitivo', () => {
    for (const e of ESTADOS) expect(esTransicionValida('CLOSED', e)).toBe(false);
  });

  it('desde cualquier estado se puede llegar al cierre siguiendo las transiciones (no hay callejones sin salida)', () => {
    const llegaACerrado = (desde: TicketStatus, visitados = new Set<TicketStatus>()): boolean => {
      if (desde === 'CLOSED') return true;
      if (visitados.has(desde)) return false;
      visitados.add(desde);
      return TRANSICIONES[desde].some((siguiente) => llegaACerrado(siguiente, visitados));
    };
    for (const e of ESTADOS) expect(llegaACerrado(e)).toBe(true);
  });

  it('exige una nota al poner en espera, al resolver y al reabrir; no al empezar ni al cerrar', () => {
    expect(exigeNota('IN_PROGRESS', 'ON_HOLD')).toBe(true);
    expect(exigeNota('IN_PROGRESS', 'RESOLVED')).toBe(true);
    expect(exigeNota('RESOLVED', 'IN_PROGRESS')).toBe(true);
    expect(exigeNota('OPEN', 'IN_PROGRESS')).toBe(false);
    expect(exigeNota('ON_HOLD', 'IN_PROGRESS')).toBe(false); // retomar tras una espera no necesita explicación
    expect(exigeNota('RESOLVED', 'CLOSED')).toBe(false);
  });

  it('todo estado menos OPEN exige tener agente', () => {
    expect(exigeAgente('OPEN')).toBe(false);
    for (const e of ESTADOS.filter((x) => x !== 'OPEN')) expect(exigeAgente(e)).toBe(true);
  });
});

describe('permisos sobre transiciones', () => {
  const ticket = (status: TicketStatus, extra: Partial<DatosDeTicket> = {}): DatosDeTicket => ({ status, requesterId: 'sol', assigneeId: null, ...extra });

  it('el personal puede todas las transiciones válidas del estado actual', () => {
    expect(transicionesPermitidas({ id: 'a', role: 'AGENT' }, ticket('IN_PROGRESS'))).toEqual(['ON_HOLD', 'RESOLVED']);
    expect(transicionesPermitidas({ id: 'x', role: 'ADMIN' }, ticket('RESOLVED'))).toEqual(['CLOSED', 'IN_PROGRESS']);
    expect(transicionesPermitidas({ id: 'a', role: 'AGENT' }, ticket('CLOSED'))).toEqual([]);
  });

  it('el solicitante dueño solo puede cerrar o reabrir cuando el ticket ya está resuelto', () => {
    const sol = { id: 'sol', role: 'REQUESTER' as const };
    expect(transicionesPermitidas(sol, ticket('RESOLVED'))).toEqual(['CLOSED', 'IN_PROGRESS']);
    for (const e of ESTADOS.filter((x) => x !== 'RESOLVED')) expect(transicionesPermitidas(sol, ticket(e))).toEqual([]);
  });

  it('un solicitante que no es el dueño no puede nada', () => {
    expect(transicionesPermitidas({ id: 'otro', role: 'REQUESTER' }, ticket('RESOLVED'))).toEqual([]);
  });

  it('devuelve una copia: modificarla no altera la máquina de estados', () => {
    const lista = transicionesPermitidas({ id: 'a', role: 'AGENT' }, ticket('OPEN'));
    lista.push('CLOSED');
    expect(TRANSICIONES.OPEN).toEqual(['IN_PROGRESS']);
  });
});

describe('reglas de asignación', () => {
  const t = (status: TicketStatus, assigneeId: string | null = null): DatosDeTicket => ({ status, requesterId: 'sol', assigneeId });
  const agente = { id: 'ag1', role: 'AGENT' as const };
  const admin = { id: 'adm', role: 'ADMIN' as const };

  it('el solicitante no asigna', () => {
    expect(validarAsignacion({ id: 'sol', role: 'REQUESTER' }, t('OPEN'), 'ag1')).toEqual({ ok: false, motivo: 'sin-permiso' });
  });

  it('un agente solo puede asignarse a sí mismo', () => {
    expect(validarAsignacion(agente, t('OPEN'), 'ag1')).toEqual({ ok: true });
    expect(validarAsignacion(agente, t('OPEN'), 'ag2')).toEqual({ ok: false, motivo: 'solo-a-si-mismo' });
  });

  it('el administrador asigna a cualquiera', () => {
    expect(validarAsignacion(admin, t('OPEN'), 'ag2')).toEqual({ ok: true });
  });

  it('un ticket cerrado no se reasigna', () => {
    expect(validarAsignacion(admin, t('CLOSED', 'ag1'), 'ag2')).toEqual({ ok: false, motivo: 'cerrado' });
  });

  it('solo un ticket abierto puede quedarse sin agente', () => {
    expect(validarAsignacion(agente, t('OPEN', 'ag1'), null)).toEqual({ ok: true });
    for (const e of ['IN_PROGRESS', 'ON_HOLD', 'RESOLVED'] as const) {
      expect(validarAsignacion(admin, t(e, 'ag1'), null)).toEqual({ ok: false, motivo: 'necesita-agente' });
    }
  });
});

describe('comentarios', () => {
  it('se puede comentar salvo que el ticket esté cerrado', () => {
    expect(puedeComentar({ status: 'OPEN' })).toBe(true);
    expect(puedeComentar({ status: 'RESOLVED' })).toBe(true);
    expect(puedeComentar({ status: 'CLOSED' })).toBe(false);
  });

  it('solo el personal escribe comentarios internos', () => {
    expect(puedeComentarInterno({ id: 'a', role: 'AGENT' })).toBe(true);
    expect(puedeComentarInterno({ id: 'x', role: 'ADMIN' })).toBe(true);
    expect(puedeComentarInterno({ id: 's', role: 'REQUESTER' })).toBe(false);
  });
});
