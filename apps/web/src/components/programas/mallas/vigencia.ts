import type { Malla } from '../tipos';

/** «Desde 2027-1 · solo cohortes nuevas», «Hasta 2030-2»… */
export function vigenciaTexto(m: Malla): string {
  if (m.estado === 'BORRADOR') return 'Aún no rige';
  const desde = m.desde ? `Desde ${m.desde}` : 'Malla original';
  if (m.estado === 'CERRADA') return `${desde} · rigió hasta ${m.hasta ?? '—'}`;
  if (!m.desde) return desde;
  return `${desde} · ${m.aplicacion === 'TODOS' ? 'todos los estudiantes' : 'solo cohortes nuevas'}`;
}
