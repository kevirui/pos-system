import sqlite3
from contextlib import contextmanager
from typing import Iterator

from app.config import settings

SCHEMA_SQL = """
-- Habilitar claves foráneas
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS productos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo_barras TEXT UNIQUE NOT NULL,
    nombre TEXT NOT NULL,
    categoria TEXT NOT NULL DEFAULT 'Almacén',
    precio REAL NOT NULL CHECK (precio >= 0),
    stock REAL NOT NULL DEFAULT 0,
    unidad TEXT NOT NULL DEFAULT 'un',
    activo INTEGER NOT NULL DEFAULT 1,
    creado_en TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    actualizado_en TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_productos_codigo ON productos(codigo_barras);
CREATE INDEX IF NOT EXISTS idx_productos_nombre ON productos(nombre);

CREATE TABLE IF NOT EXISTS ventas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tipo TEXT NOT NULL CHECK (tipo IN ('X', 'C')),
    punto_venta INTEGER NOT NULL DEFAULT 1,
    nro_comprobante INTEGER NOT NULL,
    total REAL NOT NULL CHECK (total >= 0),
    metodo_pago TEXT NOT NULL DEFAULT 'efectivo',
    cliente_doc_tipo INTEGER DEFAULT 99,
    cliente_doc_nro TEXT DEFAULT '0',
    cae TEXT,
    cae_vencimiento TEXT,
    qr_arca TEXT,
    estado_arca TEXT NOT NULL DEFAULT 'offline',
    impreso INTEGER NOT NULL DEFAULT 0,
    creado_en TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    UNIQUE(tipo, punto_venta, nro_comprobante)
);

CREATE INDEX IF NOT EXISTS idx_ventas_creado ON ventas(creado_en DESC);
CREATE INDEX IF NOT EXISTS idx_ventas_tipo ON ventas(tipo);

CREATE TABLE IF NOT EXISTS venta_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    venta_id INTEGER NOT NULL,
    producto_id INTEGER NOT NULL,
    codigo_barras TEXT NOT NULL,
    nombre_producto TEXT NOT NULL,
    cantidad REAL NOT NULL CHECK (cantidad > 0),
    precio_unitario REAL NOT NULL CHECK (precio_unitario >= 0),
    subtotal REAL NOT NULL CHECK (subtotal >= 0),
    FOREIGN KEY (venta_id) REFERENCES ventas(id) ON DELETE CASCADE,
    FOREIGN KEY (producto_id) REFERENCES productos(id)
);

CREATE INDEX IF NOT EXISTS idx_venta_items_venta ON venta_items(venta_id);

CREATE TABLE IF NOT EXISTS sesiones_qr (
    token TEXT PRIMARY KEY,
    ip_servidor TEXT NOT NULL,
    dispositivo TEXT DEFAULT '',
    activa INTEGER NOT NULL DEFAULT 1,
    creada_en TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    expira_en TEXT NOT NULL,
    ultimo_uso TEXT
);

CREATE INDEX IF NOT EXISTS idx_sesiones_qr_activa ON sesiones_qr(activa, expira_en);
"""

SEED_PRODUCTOS = [
    ("7790895000997", "Coca-Cola Sabor Original 1.5L", "Bebidas", 2850.0, 24, "un"),
    ("7790742000105", "Leche Entera La Serenísima 1L", "Lácteos", 1650.0, 18, "un"),
    ("7790387010012", "Yerba Mate Taragüi 500g", "Almacén", 2900.0, 15, "un"),
    ("7790070411715", "Fideos Tallarines Matarazzo 500g", "Almacén", 1350.0, 30, "un"),
    ("7791293022512", "Aceite Girasol Natura 900ml", "Almacén", 2450.0, 12, "un"),
    ("7790580141004", "Galletitas Criollitas Pack x3", "Almacén", 1800.0, 20, "un"),
    ("7790040121102", "Azúcar Ledesma 1kg", "Almacén", 1250.0, 25, "un"),
    ("2000000000018", "Pan Francés (x Kg)", "Panadería", 2200.0, 10, "kg"),
    ("7791813420018", "Agua Mineral Villavicencio 2L", "Bebidas", 1500.0, 20, "un"),
    ("7790272001003", "Puré de Tomate Arcor 520g", "Almacén", 1100.0, 22, "un"),
]


def _configure_connection(conn: sqlite3.Connection) -> None:
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA busy_timeout = 5000;")
    conn.execute("PRAGMA temp_store = MEMORY;")


@contextmanager
def get_db() -> Iterator[sqlite3.Connection]:
    db_path = settings.db_absolute_path
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=10.0, check_same_thread=False)
    _configure_connection(conn)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    """Inicializa el esquema SQLite en modo WAL y carga datos iniciales si está vacío."""
    with get_db() as conn:
        conn.executescript(SCHEMA_SQL)
        count = conn.execute("SELECT COUNT(*) FROM productos").fetchone()[0]
        if count == 0:
            conn.executemany(
                """
                INSERT INTO productos (codigo_barras, nombre, categoria, precio, stock, unidad)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                SEED_PRODUCTOS,
            )


def get_next_comprobante_nro(conn: sqlite3.Connection, tipo: str, punto_venta: int) -> int:
    row = conn.execute(
        """
        SELECT COALESCE(MAX(nro_comprobante), 0) + 1 AS siguiente
        FROM ventas
        WHERE tipo = ? AND punto_venta = ?
        """,
        (tipo, punto_venta),
    ).fetchone()
    return int(row["siguiente"])
