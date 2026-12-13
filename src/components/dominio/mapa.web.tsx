import { ListaPotreros } from './mapa.lista';
import type { PropsMapa } from './mapa.shared';

export { COLOR_SEVERIDAD, type PropsMapa } from './mapa.shared';

export function MapaPotreros(p: PropsMapa) {
  return <ListaPotreros {...p} />;
}
