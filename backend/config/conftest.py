import pytest

INDEX_HTML = '<!doctype html><html><body><div id="root"></div></body></html>'


@pytest.fixture
def frontend(settings, tmp_path):
    """A stand-in for the built frontend, so tests don't need `vite build`."""
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text(INDEX_HTML)
    (tmp_path / "assets" / "app.js").write_text("console.log('app');")
    settings.WHITENOISE_ROOT = str(tmp_path)
    settings.WHITENOISE_INDEX_FILE = True
    return tmp_path
