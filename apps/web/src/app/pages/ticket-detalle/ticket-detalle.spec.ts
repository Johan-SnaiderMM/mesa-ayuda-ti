import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import type { Role, TicketDetail } from '../../core/models';
import { TicketDetallePage } from './ticket-detalle';

const PERMISOS_PERSONAL = { transitions: ['IN_PROGRESS'], canAssign: true, canEdit: true, canComment: true, canCommentInternal: true } as const;

function detalle(extra: Partial<TicketDetail> = {}): TicketDetail {
  return {
    id: 't1',
    number: 7,
    code: 'TKT-0007',
    title: 'VPN no conecta',
    status: 'OPEN',
    priority: 'HIGH',
    dueAt: new Date(Date.now() + 5 * 3_600_000).toISOString(),
    overdue: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    category: { id: 1, name: 'Red' },
    requester: { id: 'sol', name: 'Laura' },
    assignee: null,
    description: 'Dice tiempo de espera agotado.',
    resolvedAt: null,
    closedAt: null,
    comments: [],
    history: [{ id: 'e1', type: 'STATUS_CHANGE', fromStatus: null, toStatus: 'OPEN', note: null, createdAt: new Date().toISOString(), changedBy: { id: 'sol', name: 'Laura' } }],
    permissions: { ...PERMISOS_PERSONAL, transitions: ['IN_PROGRESS'] },
    ...extra,
  };
}

describe('TicketDetallePage', () => {
  let fixture: ComponentFixture<TicketDetallePage>;
  let http: HttpTestingController;
  let abrirDialogo: ReturnType<typeof vi.spyOn>;
  let avisos: ReturnType<typeof vi.spyOn>;
  const html = () => fixture.nativeElement as HTMLElement;
  const botones = () => [...html().querySelectorAll('button')].map((b) => b.textContent?.trim() ?? '');
  const boton = (texto: string) => [...html().querySelectorAll('button')].find((b) => b.textContent?.includes(texto)) as HTMLButtonElement;

  async function crear(rol: Role, ticket: TicketDetail, usuarioId = rol === 'REQUESTER' ? 'sol' : 'ag1') {
    localStorage.setItem('mesa-ayuda.sesion', JSON.stringify({ accessToken: 't', user: { id: usuarioId, email: 'x@x.test', name: 'Yo', role: rol } }));
    TestBed.configureTestingModule({ imports: [TicketDetallePage], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    abrirDialogo = vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of('Nota de prueba') } as never);
    avisos = vi.spyOn(TestBed.inject(MatSnackBar), 'open').mockReturnValue(undefined as never);
    fixture = TestBed.createComponent(TicketDetallePage);
    fixture.componentRef.setInput('id', 't1');
    await fixture.whenStable();
    http.expectOne('/api/tickets/t1').flush(ticket);
    await fixture.whenStable();
    // Si el usuario puede asignar, la página pide la lista de personas.
    http.match('/api/users/assignable').forEach((r) => r.flush([{ id: 'ag1', name: 'Carlos', role: 'AGENT' }, { id: 'ag2', name: 'Diana', role: 'AGENT' }, { id: 'adm', name: 'Ana', role: 'ADMIN' }]));
    await fixture.whenStable();
  }

  beforeEach(() => localStorage.clear());

  it('muestra el ticket con su descripción, estado, prioridad e historial', async () => {
    await crear('AGENT', detalle());
    const texto = html().textContent ?? '';
    expect(texto).toContain('TKT-0007');
    expect(texto).toContain('VPN no conecta');
    expect(texto).toContain('Dice tiempo de espera agotado.');
    expect(html().querySelector('app-estado')?.textContent).toContain('Abierto');
    expect(html().querySelectorAll('.linea-de-tiempo li')).toHaveLength(1);
  });

  describe('acciones de estado', () => {
    it('muestra solo los botones que la API permite para este usuario', async () => {
      await crear('AGENT', detalle({ status: 'RESOLVED', permissions: { ...PERMISOS_PERSONAL, transitions: ['CLOSED', 'IN_PROGRESS'] } }));
      const acciones = [...html().querySelectorAll('.acciones button')].map((b) => b.textContent?.trim());
      expect(acciones.some((t) => t?.includes('Cerrar ticket'))).toBe(true);
      expect(acciones.some((t) => t?.includes('Reabrir'))).toBe(true);
      expect(acciones.some((t) => t?.includes('Empezar a atender'))).toBe(false);
    });

    it('el solicitante sin transiciones permitidas no ve ningún botón de acción', async () => {
      await crear('REQUESTER', detalle({ permissions: { transitions: [], canAssign: false, canEdit: true, canComment: true, canCommentInternal: false } }));
      expect(html().querySelector('.acciones')).toBeNull();
    });

    it('el solicitante dueño ve «Confirmar y cerrar» cuando el ticket está resuelto', async () => {
      await crear('REQUESTER', detalle({ status: 'RESOLVED', assignee: { id: 'ag1', name: 'Carlos' }, permissions: { transitions: ['CLOSED', 'IN_PROGRESS'], canAssign: false, canEdit: false, canComment: true, canCommentInternal: false } }));
      expect(botones().some((t) => t.includes('Confirmar y cerrar'))).toBe(true);
    });

    it('«Empezar a atender» abre el cuadro de nota (opcional) y manda el cambio con la nota', async () => {
      await crear('AGENT', detalle());
      boton('Empezar a atender').click();
      expect(abrirDialogo).toHaveBeenCalled();
      const p = http.expectOne('/api/tickets/t1/status');
      expect(p.request.method).toBe('PATCH');
      expect(p.request.body).toEqual({ status: 'IN_PROGRESS', note: 'Nota de prueba' });
      p.flush(detalle({ status: 'IN_PROGRESS', assignee: { id: 'ag1', name: 'Yo' }, permissions: { ...PERMISOS_PERSONAL, transitions: ['ON_HOLD', 'RESOLVED'] } }));
      await fixture.whenStable();
      expect(html().querySelector('app-estado')?.textContent).toContain('En progreso');
      expect(botones().some((t) => t.includes('Marcar como resuelto'))).toBe(true); // los botones se actualizan con lo que responde la API
      expect(avisos).toHaveBeenCalledWith('Ticket en progreso', 'Cerrar', expect.anything());
    });

    it('si se cancela el cuadro de nota, no se manda nada', async () => {
      await crear('AGENT', detalle({ status: 'IN_PROGRESS', permissions: { ...PERMISOS_PERSONAL, transitions: ['ON_HOLD', 'RESOLVED'] } }));
      abrirDialogo.mockReturnValue({ afterClosed: () => of(undefined) } as never);
      boton('Marcar como resuelto').click();
      http.expectNone('/api/tickets/t1/status');
    });

    it('cerrar un ticket resuelto no pide nota: se manda directo', async () => {
      await crear('REQUESTER', detalle({ status: 'RESOLVED', permissions: { transitions: ['CLOSED', 'IN_PROGRESS'], canAssign: false, canEdit: false, canComment: true, canCommentInternal: false } }));
      boton('Confirmar y cerrar').click();
      expect(abrirDialogo).not.toHaveBeenCalled();
      const p = http.expectOne('/api/tickets/t1/status');
      expect(p.request.body).toEqual({ status: 'CLOSED', note: undefined });
      p.flush(detalle({ status: 'CLOSED', permissions: { transitions: [], canAssign: false, canEdit: false, canComment: false, canCommentInternal: false } }));
    });

    it('si la API rechaza el cambio, muestra el motivo y vuelve a leer el ticket (pudo cambiar)', async () => {
      await crear('AGENT', detalle());
      boton('Empezar a atender').click();
      http.expectOne('/api/tickets/t1/status').flush({ message: 'El ticket cambió de estado mientras lo editabas. Recarga la página.' }, { status: 409, statusText: 'Conflict' });
      await fixture.whenStable();
      expect(html().querySelector('[role=alert]')?.textContent).toContain('El ticket cambió de estado');
      // Mientras se vuelve a leer el ticket, la página sigue visible (no se tapa con el indicador de carga).
      expect(html().textContent).toContain('VPN no conecta');
      http.expectOne('/api/tickets/t1').flush(detalle({ status: 'IN_PROGRESS', permissions: { ...PERMISOS_PERSONAL, transitions: ['ON_HOLD', 'RESOLVED'] } }));
      await fixture.whenStable();
      expect(html().querySelector('[role=alert]')?.textContent).toContain('El ticket cambió de estado');
      expect(html().querySelector('app-estado')?.textContent).toContain('En progreso'); // y ya muestra el estado real
    });

    it('si tras el rechazo el ticket ya no es visible para esta persona, muestra «no encontramos ese ticket»', async () => {
      await crear('AGENT', detalle());
      boton('Empezar a atender').click();
      http.expectOne('/api/tickets/t1/status').flush({ message: 'Ticket no encontrado' }, { status: 409, statusText: 'Conflict' });
      http.expectOne('/api/tickets/t1').flush({ message: 'Ticket no encontrado' }, { status: 404, statusText: 'Not Found' });
      await fixture.whenStable();
      expect(html().textContent).toContain('No encontramos ese ticket');
    });
  });

  describe('asignación', () => {
    it('el administrador puede elegir entre todo el personal; el agente solo a sí mismo', async () => {
      await crear('ADMIN', detalle(), 'adm');
      const comoAdmin = fixture.componentInstance as unknown as { opcionesAsignar: () => { id: string }[] };
      expect(comoAdmin.opcionesAsignar().map((p) => p.id)).toEqual(['ag1', 'ag2', 'adm']);

      TestBed.resetTestingModule();
      localStorage.clear();
      await crear('AGENT', detalle(), 'ag1');
      const comoAgente = fixture.componentInstance as unknown as { opcionesAsignar: () => { id: string }[] };
      expect(comoAgente.opcionesAsignar().map((p) => p.id)).toEqual(['ag1']);
    });

    it('el solicitante no ve el selector de asignación ni pide la lista de personas', async () => {
      await crear('REQUESTER', detalle({ assignee: { id: 'ag1', name: 'Carlos' }, permissions: { transitions: [], canAssign: false, canEdit: true, canComment: true, canCommentInternal: false } }));
      expect(html().querySelector('mat-select')).toBeNull();
      expect(html().textContent).toContain('Carlos');
    });

    it('asignar manda la persona elegida y refleja la respuesta', async () => {
      await crear('ADMIN', detalle(), 'adm');
      (fixture.componentInstance as unknown as { asignar: (t: TicketDetail, id: string | null) => void }).asignar(detalle(), 'ag2');
      const p = http.expectOne('/api/tickets/t1/assignee');
      expect(p.request.body).toEqual({ assigneeId: 'ag2' });
      p.flush(detalle({ assignee: { id: 'ag2', name: 'Diana' } }));
      await fixture.whenStable();
      expect(html().textContent).toContain('Diana');
    });
  });

  describe('comentarios', () => {
    it('el agente ve la casilla de comentario interno y puede enviarlo', async () => {
      await crear('AGENT', detalle());
      expect(html().textContent).toContain('Interno (solo lo ve el equipo)');
      const area = html().querySelector<HTMLTextAreaElement>('textarea[formcontrolname=body]')!;
      area.value = '  Reinicié el servicio.  ';
      area.dispatchEvent(new Event('input'));
      (html().querySelector('mat-checkbox input') as HTMLInputElement).click();
      await fixture.whenStable();
      html().querySelector('form.nuevo-comentario')!.dispatchEvent(new Event('submit'));
      const p = http.expectOne('/api/tickets/t1/comments');
      expect(p.request.body).toEqual({ body: 'Reinicié el servicio.', internal: true });
      p.flush({ id: 'c1', body: 'Reinicié el servicio.', internal: true, createdAt: new Date().toISOString(), author: { id: 'ag1', name: 'Yo', role: 'AGENT' } });
      await fixture.whenStable();
      expect(html().querySelectorAll('.comentarios li')).toHaveLength(1);
      expect(html().querySelector('.comentarios li.interno')).not.toBeNull();
      expect(area.value).toBe(''); // el formulario queda limpio
      expect(html().querySelector('form.nuevo-comentario')?.classList).not.toContain('ng-submitted'); // y sin el campo vacío en rojo
    });

    it('el solicitante no ve la casilla de «interno» y nunca manda internal: true', async () => {
      await crear('REQUESTER', detalle({ permissions: { transitions: [], canAssign: false, canEdit: true, canComment: true, canCommentInternal: false } }));
      expect(html().textContent).not.toContain('Interno (solo lo ve el equipo)');
      const area = html().querySelector<HTMLTextAreaElement>('textarea[formcontrolname=body]')!;
      area.value = '¿Alguna novedad?';
      area.dispatchEvent(new Event('input'));
      html().querySelector('form.nuevo-comentario')!.dispatchEvent(new Event('submit'));
      expect(http.expectOne('/api/tickets/t1/comments').request.body).toEqual({ body: '¿Alguna novedad?', internal: false });
    });

    it('un comentario vacío no se envía', async () => {
      await crear('AGENT', detalle());
      const area = html().querySelector<HTMLTextAreaElement>('textarea[formcontrolname=body]')!;
      area.value = '    ';
      area.dispatchEvent(new Event('input'));
      html().querySelector('form.nuevo-comentario')!.dispatchEvent(new Event('submit'));
      http.expectNone('/api/tickets/t1/comments');
      expect(boton('Enviar').disabled).toBe(true);
    });

    it('en un ticket cerrado no hay formulario y se explica por qué', async () => {
      await crear('AGENT', detalle({ status: 'CLOSED', permissions: { transitions: [], canAssign: false, canEdit: false, canComment: false, canCommentInternal: true } }));
      expect(html().querySelector('form.nuevo-comentario')).toBeNull();
      expect(html().textContent).toContain('ya no admite comentarios');
    });
  });

  describe('historial', () => {
    it('distingue las asignaciones de los cambios de estado y muestra las notas', async () => {
      const ahora = new Date().toISOString();
      await crear(
        'AGENT',
        detalle({
          history: [
            { id: 'e1', type: 'STATUS_CHANGE', fromStatus: null, toStatus: 'OPEN', note: null, createdAt: ahora, changedBy: { id: 'sol', name: 'Laura' } },
            { id: 'e2', type: 'ASSIGNMENT', fromStatus: null, toStatus: null, note: 'Asignado a Carlos', createdAt: ahora, changedBy: { id: 'adm', name: 'Ana' } },
            { id: 'e3', type: 'STATUS_CHANGE', fromStatus: 'IN_PROGRESS', toStatus: 'ON_HOLD', note: 'Esperando el repuesto', createdAt: ahora, changedBy: { id: 'ag1', name: 'Carlos' } },
          ],
        }),
      );
      const filas = [...html().querySelectorAll('.linea-de-tiempo li')].map((l) => l.textContent?.replace(/\s+/g, ' ') ?? '');
      expect(filas).toHaveLength(3);
      expect(filas[0]).toContain('Abierto');
      expect(filas[1]).toContain('Asignado a Carlos');
      expect(filas[2]).toContain('En progreso → En espera');
      expect(filas[2]).toContain('Esperando el repuesto');
    });
  });
});
