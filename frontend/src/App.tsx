import { VistaCaja } from './components/VistaCaja';
import { VistaMovil } from './components/VistaMovil';

export default function App() {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  const esMovil = path.startsWith('/movil') || params.get('modo') === 'movil';

  if (esMovil) {
    const token = params.get('token') ?? '';
    return <VistaMovil token={token} />;
  }

  return <VistaCaja />;
}
