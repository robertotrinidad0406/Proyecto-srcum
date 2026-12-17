import { describe, expect, it } from 'vitest';
import { canRoleChangeStatus } from './tasks.service.js';

describe('canRoleChangeStatus', () => {
  it('permite al empleado cerrar o solicitar revision solo desde RESUELTO', () => {
    expect(canRoleChangeStatus('EMPLEADO', 'RESUELTO', 'CERRADO')).toBe(true);
    expect(canRoleChangeStatus('EMPLEADO', 'RESUELTO', 'EN_PROCESO')).toBe(true);
    expect(canRoleChangeStatus('EMPLEADO', 'ABIERTO', 'EN_PROCESO')).toBe(false);
  });

  it('limita al agente a atender y resolver el ticket', () => {
    expect(canRoleChangeStatus('AGENTE', 'ABIERTO', 'EN_PROCESO')).toBe(true);
    expect(canRoleChangeStatus('AGENTE', 'EN_PROCESO', 'RESUELTO')).toBe(true);
    expect(canRoleChangeStatus('AGENTE', 'RESUELTO', 'EN_PROCESO')).toBe(true);
    expect(canRoleChangeStatus('AGENTE', 'RESUELTO', 'CERRADO')).toBe(false);
  });

  it('rechaza toda transicion desde CERRADO y admite al administrador las transiciones validas', () => {
    expect(canRoleChangeStatus('ADMIN', 'RESUELTO', 'CERRADO')).toBe(true);
    expect(canRoleChangeStatus('ADMIN', 'CERRADO', 'ABIERTO')).toBe(false);
  });
});
