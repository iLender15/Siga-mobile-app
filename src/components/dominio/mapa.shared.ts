import type { Coordenada, Evento, Potrero, Severidad } from '@/lib/api/tipos';

export interface PropsMapa {
  potreros: Potrero[];
  eventos?: Pick<Evento, 'idEvento' | 'ubicacion' | 'severidad' | 'tipoEvento'>[];
  /** Zonas de calor (celdas o potreros con frecuencia de eventos). */
  calor?: { latitud: number; longitud: number; intensidad: number }[];
  ubicacion?: Coordenada | null;
  seleccionado?: string | null;
  onPotrero?: (idPotrero: string) => void;
  onEvento?: (idEvento: string) => void;
  alto?: number;
}

export const COLOR_SEVERIDAD: Record<Severidad, string> = {
  Baja: '#3f8f1f',
  Media: '#d97706',
  Alta: '#dc2626',
  Critica: '#7f1d1d',
};
