from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BASE_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    pos_host: str = "0.0.0.0"
    pos_port: int = 8000
    pos_db_path: str = "data/pos.db"
    pos_shutdown_script: str = "/usr/local/bin/apagar-pos"

    # Impresora ESC/POS: mock | usb | cups | network
    pos_printer_driver: str = "mock"
    pos_printer_usb_device: str = "/dev/usb/lp0"
    pos_printer_cups_name: str = "termica80"
    pos_printer_net_host: str = "192.168.1.100"
    pos_printer_net_port: int = 9100
    pos_printer_logo_enabled: bool = True
    pos_printer_color_mode: str = "auto"  # auto | mono | color

    # ARCA / AFIP (Factura C)
    arca_modo: str = "stub"  # stub | homologacion | produccion
    arca_cuit: str = "20000000001"
    arca_punto_venta: int = 1
    arca_cert_path: str = "certs/arca.crt"
    arca_key_path: str = "certs/arca.key"

    # Sesiones QR
    qr_session_ttl_hours: int = 12

    @property
    def db_absolute_path(self) -> Path:
        p = Path(self.pos_db_path)
        return p if p.is_absolute() else (BASE_DIR / p)

    @property
    def frontend_dist_dir(self) -> Path:
        return REPO_ROOT / "frontend" / "dist"


settings = Settings()
