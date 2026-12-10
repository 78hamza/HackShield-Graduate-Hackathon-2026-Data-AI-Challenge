"""Prepare Tesseract locally when the existing OCR runtime is insufficient."""

import os
import platform
import re
import shutil
import subprocess
import tarfile
from http.client import HTTPException
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen

from vericlaim.ocr import OCR_RUNTIME_DIR, OCRUnavailableError, find_tesseract, local_tesseract


def micromamba_platform() -> str:
    system, machine = platform.system(), platform.machine().lower()
    arch = {"amd64": "x86_64", "arm64": "aarch64"}.get(machine, machine)
    subdir = {
        ("Linux", "x86_64"): "linux-64",
        ("Linux", "aarch64"): "linux-aarch64",
        ("Linux", "ppc64le"): "linux-ppc64le",
        ("Darwin", "x86_64"): "osx-64",
        ("Darwin", "aarch64"): "osx-arm64",
        ("Windows", "x86_64"): "win-64",
        ("Windows", "aarch64"): "win-arm64",
    }.get((system, arch))
    if subdir is None:
        raise OCRUnavailableError(
            f"Automatic Tesseract setup is unavailable on {system} {machine}. "
            "Use a compatible Tesseract executable and set TESSERACT_CMD."
        )
    return subdir


def micromamba_command(root: Path, subdir: str) -> str:
    name = "micromamba.exe" if subdir.startswith("win-") else "micromamba"
    binary = root / name
    if existing := shutil.which(str(binary)) or shutil.which(name):
        return existing

    url = f"https://micro.mamba.pm/api/micromamba/{subdir}/latest"
    member = "Library/bin/micromamba.exe" if subdir.startswith("win-") else "bin/micromamba"
    try:
        with TemporaryDirectory(dir=root) as temporary:
            archive = Path(temporary) / "micromamba.tar.bz2"
            with urlopen(url, timeout=60) as response, archive.open("wb") as output:
                shutil.copyfileobj(response, output)
            with tarfile.open(archive, "r:bz2") as package:
                entry = package.getmember(member)
                if not entry.isfile():
                    raise tarfile.ExtractError("Expected a regular Micromamba executable")
                staged = Path(temporary) / name
                with package.extractfile(entry) as source, staged.open("wb") as output:
                    shutil.copyfileobj(source, output)
                staged.chmod(0o755)
                staged.replace(binary)
    except (OSError, HTTPException, tarfile.TarError, KeyError, EOFError) as error:
        raise OCRUnavailableError(f"Could not download or unpack Micromamba for {subdir} from {url}: {error}") from error
    return str(binary)


def install_local_tesseract(root: Path) -> None:
    subdir = micromamba_platform()
    root.mkdir(parents=True, exist_ok=True)
    micromamba = micromamba_command(root, subdir)
    prefix = root / "tesseract"
    action = "install" if (prefix / "conda-meta/history").is_file() else "create"
    env = {**os.environ, "CONDA_PKGS_DIRS": str(root / "pkgs")}
    subprocess.run([
        micromamba, "--no-rc", "--root-prefix", str(root / "mamba"), action,
        "--yes", "--prefix", str(prefix), "--platform", subdir,
        "--override-channels", "--channel", "https://conda.anaconda.org/conda-forge",
        "tesseract>=5.5.5,<6",
    ], env=env, check=True)


def main() -> None:
    # English is needed for the demo even when additional OCR languages are requested.
    languages = {"eng", *(os.getenv("OCR_LANG") or "eng").split("+")}
    if any(not re.fullmatch(r"(?:script/)?[A-Za-z][A-Za-z0-9_]*", lang) for lang in languages):
        raise SystemExit("OCR_LANG must contain Tesseract language codes such as eng or eng+fra.")

    try:
        try:
            find_tesseract(languages)
        except OCRUnavailableError:
            if os.getenv("TESSERACT_CMD"):
                raise
            print("Installing Tesseract in .ocr-runtime with Micromamba.", flush=True)
            install_local_tesseract(OCR_RUNTIME_DIR)
            local = local_tesseract(OCR_RUNTIME_DIR / "tesseract")
            if local is None:
                raise OCRUnavailableError("Micromamba did not install the expected Tesseract executable.")
            if missing := languages - local.languages():
                raise OCRUnavailableError(
                    f"The local Tesseract package is missing language data for {', '.join(sorted(missing))}. "
                    "Check OCR_LANG for a supported Tesseract language code."
                )
    except (OCRUnavailableError, OSError, subprocess.SubprocessError) as error:
        raise SystemExit(f"OCR setup failed: {error}") from error

    print(f"OCR ready for {', '.join(sorted(languages))}.")


if __name__ == "__main__":
    main()
