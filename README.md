# Buen Día Capilla — Sistema POS Local-First

Sistema Punto de Venta diseñado para ejecutarse 100% offline en una netbook con **Debian 13 mínimo + i3wm** (Intel Celeron, 4 GB RAM), sirviendo la interfaz Kiosco y la vista móvil Companion desde un único proceso liviano en el puerto `8000`.

## Estructura del Monorepo

```text
pos-despensa/
├── .gitignore
├── README.md
├── backend/
│   ├── .env.example
│   ├── requirements.txt
│   ├── certs/                  # Certificados ARCA/AFIP (.crt, .key - ignorados por git)
│   └── app/
│       ├── main.py             # FastAPI: API REST + WebSocket + Frontend estático
│       ├── config.py           # Configuración pydantic-settings
│       ├── database.py         # SQLite en modo WAL + esquema y seed inicial
│       ├── schemas.py          # Modelos Pydantic
│       └── services/
│           ├── system_service.py   # /sys/class/power_supply/BAT*, IP LAN y /usr/local/bin/apagar-pos
│           ├── printer_service.py  # ESC/POS (USB /dev/usb/lp*, CUPS, Red TCP 9100, Mock)
│           ├── arca_service.py     # Módulo abstracto + Stub Factura C (CAE + QR ARCA)
│           └── ws_manager.py       # Sincronización en tiempo real Caja <-> Celulares
├── frontend/
│   ├── package.json
│   ├── vite.config.ts
│   └── src/
│       ├── App.tsx
│       ├── types/pos.ts
│       ├── hooks/useCarritoWS.ts
│       └── components/
│           ├── HeaderCaja.tsx  # Indicador de batería, estado WS, botón QR y Apagar
│           ├── ModalQR.tsx     # Generador de QR offline con IP LAN + token temporal
│           ├── VistaCaja.tsx   # Caja Desktop con atajos (F2, F4, F8, F9, Esc) + lector HID
│           └── VistaMovil.tsx  # Companion móvil con cámara BarcodeDetector y carrito vivo
└── deploy/
    ├── pos-despensa.service    # Unidad systemd para Debian 13
    └── actualizar.sh           # Script rápido de git pull + build + restart
```

## Desarrollo Local y Pruebas (PC de escritorio)

### Opción rápida con Docker (un solo comando)
Ideal para probar y desarrollar sin instalar Python ni Node localmente (en la netbook de 4 GB RAM se recomienda el servicio `systemd` nativo más abajo):

```bash
docker compose up --build
```

### Opción manual (sin Docker)
#### 1. Backend
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

#### 2. Frontend (modo dev con HMR o compilado)
```bash
cd frontend
npm install
npm run dev        # Desarrollo en :5173 (proxy a :8000)
# o compilar para servir todo desde FastAPI :8000:
npm run build
```

## Despliegue inicial en la Netbook (Debian 13)

Asumiendo usuario `buendiacapilla` y entorno `i3wm` + `mpv` + `/usr/local/bin/apagar-pos` ya configurados:

```bash
git clone <URL_REPO_PRIVADO_GITHUB> /home/buendiacapilla/pos-despensa
cd /home/buendiacapilla/pos-despensa

# 1. Entorno Python
cd backend
python3 -m venv venv
./venv/bin/pip install -r requirements.txt
cp .env.example .env
# Editar .env para elegir POS_PRINTER_DRIVER=usb (o cups/network)

# 2. Compilar Frontend
cd ../frontend
npm ci
npm run build

# 3. Instalar y habilitar servicio systemd
sudo cp /home/buendiacapilla/pos-despensa/deploy/pos-despensa.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now pos-despensa.service
```

> **Nota sobre apagado seguro:** Asegurate de que el usuario `buendiacapilla` tenga permiso de ejecución sobre `/usr/local/bin/apagar-pos` (y `NOPASSWD` en `sudoers` si internamente invoca `systemctl poweroff`). El endpoint `POST /api/sistema/apagar` rechaza con `403` cualquier petición que no provenga de `localhost`.

## Actualización rápida en la Netbook (`git pull`)

```bash
chmod +x /home/buendiacapilla/pos-despensa/deploy/actualizar.sh
/home/buendiacapilla/pos-despensa/deploy/actualizar.sh
```

## Atajos de Teclado en Caja

| Tecla | Acción |
|---|---|
| `F2` | Enfocar buscador / lector de código de barras HID |
| `F4` | Abrir / cerrar modal QR para vincular celulares |
| `F8` | Cobrar y emitir **Comprobante X** (offline) |
| `F9` | Cobrar y emitir **Factura C** (ARCA/AFIP) |
| `Esc` | Cerrar modal o limpiar búsqueda |
