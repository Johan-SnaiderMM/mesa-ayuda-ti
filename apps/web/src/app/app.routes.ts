import { Routes } from '@angular/router';
import { adminGuard, authGuard, invitadoGuard } from './core/auth.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'tickets' },
  {
    path: 'login',
    canActivate: [invitadoGuard],
    title: 'Iniciar sesión · Mesa de ayuda',
    loadComponent: () => import('./pages/login/login').then((m) => m.LoginPage),
  },
  {
    path: 'registro',
    canActivate: [invitadoGuard],
    title: 'Crear cuenta · Mesa de ayuda',
    loadComponent: () => import('./pages/registro/registro').then((m) => m.RegistroPage),
  },
  {
    path: 'tickets',
    canActivate: [authGuard],
    title: 'Tickets · Mesa de ayuda',
    loadComponent: () => import('./pages/tickets/tickets').then((m) => m.TicketsPage),
  },
  {
    // Va antes que :id para que «nuevo» no se interprete como un id.
    path: 'tickets/nuevo',
    canActivate: [authGuard],
    title: 'Nuevo ticket · Mesa de ayuda',
    loadComponent: () => import('./pages/ticket-nuevo/ticket-nuevo').then((m) => m.TicketNuevoPage),
  },
  {
    path: 'tickets/:id',
    canActivate: [authGuard],
    title: 'Ticket · Mesa de ayuda',
    loadComponent: () => import('./pages/ticket-detalle/ticket-detalle').then((m) => m.TicketDetallePage),
  },
  {
    path: 'metricas',
    canActivate: [authGuard, adminGuard],
    title: 'Métricas · Mesa de ayuda',
    loadComponent: () => import('./pages/metricas/metricas').then((m) => m.MetricasPage),
  },
  {
    path: 'usuarios',
    canActivate: [authGuard, adminGuard],
    title: 'Usuarios · Mesa de ayuda',
    loadComponent: () => import('./pages/usuarios/usuarios').then((m) => m.UsuariosPage),
  },
  {
    path: '**',
    title: 'No encontrada · Mesa de ayuda',
    loadComponent: () => import('./pages/no-encontrada/no-encontrada').then((m) => m.NoEncontradaPage),
  },
];
