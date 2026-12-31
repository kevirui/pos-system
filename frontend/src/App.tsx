import { VistaCobroRapido } from './components/VistaCobroRapido';

// === VERSIÓN POSTERIOR (v2): Catálogo de productos, Carrito y Escáner Móvil QR ===
// import { VistaCaja } from './components/VistaCaja';
// import { VistaMovil } from './components/VistaMovil';

export default function App() {
  // === VERSIÓN POSTERIOR (v2): Enrutamiento a VistaCaja y VistaMovil ===
  // const path = window.location.pathname;
  // const params = new URLSearchParams(window.location.search);
  // const esMovil = path.startsWith('/movil') || params.get('modo') === 'movil';
  // if (esMovil) {
  //   const token = params.get('token') ?? '';
  //   return <VistaMovil token={token} />;
  // }
  // return <VistaCaja />;

  // VERSIÓN PRINCIPAL (v1): Cobro directo y facturación por monto sin base de datos
  return <VistaCobroRapido />;
}
