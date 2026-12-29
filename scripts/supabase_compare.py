# =============================================================================
# PHASE 1: Read DATABASE_URL from backend .env (read-only, no credentials)
# =============================================================================
import os

ENV_PATH = 'd:/attar_frontend/ms_fragrance_backend/.env'

def read_db_url():
    """Read DATABASE_URL from backend .env file. Never display the value."""
    if not os.path.exists(ENV_PATH):
        raise FileNotFoundError('DATABASE_URL not found at ' + ENV_PATH + '.')
    db_url = None
    with open(ENV_PATH, 'r', encoding='utf-8') as f:
        for line in f:
            if line.startswith('DATABASE_URL='):
                db_url = line.split('=', 1)[1].strip()
    if not db_url:
        raise ValueError('DATABASE_URL not found.')
    return db_url

_db_url = read_db_url()
