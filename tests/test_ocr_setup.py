from urllib.error import URLError

import pytest

from scripts import setup_ocr
from vericlaim import ocr


@pytest.mark.parametrize(("system", "machine", "subdir"), [
    ("Linux", "x86_64", "linux-64"),
    ("Linux", "aarch64", "linux-aarch64"),
    ("Darwin", "arm64", "osx-arm64"),
    ("Windows", "AMD64", "win-64"),
    ("Windows", "ARM64", "win-arm64"),
])
def test_maps_native_micromamba_platform(monkeypatch, system, machine, subdir):
    monkeypatch.setattr(setup_ocr.platform, "system", lambda: system)
    monkeypatch.setattr(setup_ocr.platform, "machine", lambda: machine)
    assert setup_ocr.micromamba_platform() == subdir


def test_rejects_an_unsupported_platform(monkeypatch):
    monkeypatch.setattr(setup_ocr.platform, "system", lambda: "Linux")
    monkeypatch.setattr(setup_ocr.platform, "machine", lambda: "i686")
    with pytest.raises(ocr.OCRUnavailableError, match="Linux i686"):
        setup_ocr.micromamba_platform()


def test_setup_reuses_a_working_runtime(monkeypatch):
    monkeypatch.setenv("OCR_LANG", "eng+fra")

    def find(languages):
        assert languages == {"eng", "fra"}
        return ocr.TesseractRuntime("tesseract")

    def install(root):
        pytest.fail("Setup must reuse a runtime with all requested languages")

    monkeypatch.setattr(setup_ocr, "find_tesseract", find)
    monkeypatch.setattr(setup_ocr, "install_local_tesseract", install)
    setup_ocr.main()


def test_local_runtime_data_directory_is_scoped(monkeypatch, tmp_path):
    monkeypatch.setenv("TESSDATA_PREFIX", "system-data")
    monkeypatch.delenv("TESSERACT_CMD", raising=False)
    runtime = ocr.TesseractRuntime("local-tesseract", tmp_path / "tessdata")
    monkeypatch.setattr(ocr, "local_tesseract", lambda prefix: runtime)
    monkeypatch.setattr(ocr.TesseractRuntime, "languages", lambda self: {"eng"})
    assert ocr.find_tesseract({"eng"}) == runtime
    with runtime.configure_data():
        assert ocr.os.environ["TESSDATA_PREFIX"] == str(runtime.tessdata)
    assert ocr.os.environ["TESSDATA_PREFIX"] == "system-data"


def test_explicit_runtime_reports_missing_ocr_language(monkeypatch, tmp_path):
    binary = tmp_path / "custom-tesseract"
    monkeypatch.setenv("TESSERACT_CMD", str(binary))
    monkeypatch.setattr(ocr, "local_tesseract", lambda prefix: None)
    monkeypatch.setattr(ocr.shutil, "which", lambda path: str(binary))
    monkeypatch.setattr(ocr.TesseractRuntime, "languages", lambda self: {"eng"})
    assert ocr.find_tesseract({"eng"}).executable == str(binary)
    with pytest.raises(ocr.OCRUnavailableError, match="missing language data for fra"):
        ocr.find_tesseract({"fra"})


def test_micromamba_download_failure_is_actionable(monkeypatch, tmp_path):
    monkeypatch.setattr(setup_ocr.shutil, "which", lambda name: None)

    def download(url, timeout):
        assert url.startswith("https://micro.mamba.pm/")
        raise URLError("offline")

    monkeypatch.setattr(setup_ocr, "urlopen", download)
    with pytest.raises(ocr.OCRUnavailableError, match="Could not download or unpack Micromamba for linux-64"):
        setup_ocr.micromamba_command(tmp_path, "linux-64")
    assert not list(tmp_path.iterdir())
