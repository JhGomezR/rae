import type {
  AplicacionMalla,
  EstadoMalla,
  EstructuraPrograma,
  NivelFormacion,
  RangoCiclo,
  TipoCiclo,
} from '@rae/shared';

export interface Ciclo {
  tipo: TipoCiclo;
  desde: number;
  hasta: number;
  oferta: { nombre: string };
}
/** Versión de la malla curricular. */
export interface Malla {
  id: number;
  version: number;
  nombre: string;
  acto: string;
  estado: EstadoMalla;
  aplicacion: AplicacionMalla;
  desde: string | null;
  hasta: string | null;
  semestres: number;
  ciclos: RangoCiclo[];
}
export interface MallaConConteo extends Malla {
  base: { nombre: string } | null;
  /** La vigente más reciente: es la que describe al programa. */
  referencia: boolean;
  materias: number;
  creditos: number;
  estudiantes: number;
}
export interface Programa {
  id: number;
  nombre: string;
  nivel: NivelFormacion;
  estructura: EstructuraPrograma;
  semestres: number;
  activo: boolean;
  facultadId: number | null;
  ciclos: Ciclo[];
  mallas: Malla[];
}
export interface ProgramaConConteo extends Programa {
  conteo: { unidades: number; docentes: number; estudiantes: number };
}
export interface Facultad {
  id: number;
  nombre: string;
  activo: boolean;
  programas: ProgramaConConteo[];
}
