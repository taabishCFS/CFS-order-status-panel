"""Separate read-only installed assets from per-user application data."""
import json
import os
import sys
import tempfile
from pathlib import Path


def is_frozen():
    return bool(getattr(sys, 'frozen', False))


def application_root():
    return Path(sys.executable).resolve().parent if is_frozen() else Path(__file__).resolve().parent


def asset_root():
    return Path(getattr(sys, '_MEIPASS', application_root())).resolve()


def data_root():
    if is_frozen():
        local = os.environ.get('LOCALAPPDATA')
        if not local:
            raise RuntimeError('Windows local application-data folder is unavailable.')
        return Path(local).resolve() / 'CFS_ScraperX'
    return application_root()


def default_output_dir():
    return data_root() / 'outputs'


def settings_path():
    return data_root() / 'settings.json'


def _read_settings():
    try:
        data = json.loads(settings_path().read_text(encoding='utf-8'))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def output_dir():
    """The user's chosen Excel folder, or the app's own outputs folder."""
    chosen = _read_settings().get('output_folder')
    return Path(chosen) if isinstance(chosen, str) and chosen else default_output_dir()


def clean_folder_text(text):
    # Windows "Copy as path" wraps the path in quotes.
    return str(text or '').strip().strip('"').strip("'").strip()


def set_output_dir(text):
    """Validate and save a pasted folder path; blank restores the default."""
    text = clean_folder_text(text)
    if not text:
        folder = None
    else:
        folder = Path(os.path.expandvars(text))
        if not folder.is_absolute() or (os.name == 'nt' and not folder.drive):
            raise ValueError('Paste the full folder path, for example D:\\Supplier exports.')
        if not folder.exists():
            raise ValueError(f'Folder not found: {folder}')
        if not folder.is_dir():
            raise ValueError(f'That path is a file, not a folder: {folder}')
        folder = folder.resolve()
        private = data_root().resolve()
        if folder == private or any(folder == private / name or private / name in folder.parents
                                    for name in ('runtime', 'logs')):
            raise ValueError('Choose a folder outside the app\'s private data folder.')
        try:
            with tempfile.NamedTemporaryFile(dir=folder, prefix='.cfs_write_test_', delete=True):
                pass
        except OSError:
            raise ValueError(f'The app cannot save files in {folder}. Check the folder permissions.') from None
    settings = _read_settings()
    if folder is None:
        settings.pop('output_folder', None)
    else:
        settings['output_folder'] = str(folder)
    path = settings_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(settings, indent=2), encoding='utf-8')
    tmp.replace(path)
    return output_dir()


def validate_output_path(path, brand):
    path = Path(path).resolve()
    if is_frozen():
        # Read the saved setting here, never a value passed in by the caller.
        allowed = output_dir().resolve()
    elif os.environ.get('SCRAPER_OUTPUT_ROOT'):
        allowed = Path(os.environ['SCRAPER_OUTPUT_ROOT']).resolve()
    else:
        # Developer CLI callers can explicitly choose an output directory.
        allowed = path.parent
    if path.parent != allowed or path.name != brand + '.xlsx':
        raise ValueError('Output must be the selected supplier workbook in the output folder.')
    return path


def is_result_path(path, expected):
    path, expected = Path(path).resolve(), Path(expected).resolve()
    names = {expected.name, expected.stem + '.partial.xlsx', expected.stem + '.sample.xlsx',
             expected.stem + '.partial.csv'}
    return path.parent == expected.parent and path.name in names
