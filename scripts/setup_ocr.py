"""Install the Tesseract runtime required by VeriClaim's scanned estimate demo."""

import os
import platform
import re
import shutil
import subprocess

from vericlaim.ocr import OCRUnavailableError, _tesseract_executable


def installed_languages() -> set[str]:
    try:
        executable = _tesseract_executable()
    except OCRUnavailableError:
        # A custom executable is managed by the person who configured it.
        if os.getenv("TESSERACT_CMD"):
            raise
        return set()
    result = subprocess.run([executable, "--list-langs"], check=True, capture_output=True, text=True)
    return set(result.stdout.splitlines())


def install_packages(languages: set[str]) -> None:
    system = platform.system()
    if system == "Darwin" and shutil.which("brew"):
        packages = ["tesseract"]
        if languages - {"eng", "osd"}:
            packages.append("tesseract-lang")
        subprocess.run(["brew", "install", *packages], check=True)
        return

    if system != "Linux" or not (shutil.which("apt-get") or shutil.which("dnf")):
        raise SystemExit(
            "Automatic OCR setup supports Debian/Ubuntu, Fedora, and macOS with Homebrew. "
            "On another system, provide Tesseract with the requested language data and rerun make setup."
        )

    privilege = []
    if os.geteuid() != 0:
        if not shutil.which("sudo"):
            raise SystemExit("The system package manager needs root access to install Tesseract and its language data.")
        privilege = ["sudo"]

    if shutil.which("dnf"):
        packages = ["tesseract", *(f"tesseract-langpack-{lang}" for lang in sorted(languages))]
        subprocess.run([*privilege, "dnf", "install", "-y", *packages], check=True)
    else:
        packages = ["tesseract-ocr", *(f"tesseract-ocr-{lang}" for lang in sorted(languages))]
        subprocess.run([*privilege, "apt-get", "update"], check=True)
        subprocess.run([*privilege, "apt-get", "install", "-y", *packages], check=True)


def main() -> None:
    # English is always needed for the bundled estimate. OCR_LANG can include additional languages.
    languages = {"eng", *(os.getenv("OCR_LANG") or "eng").split("+")}
    if any(not re.fullmatch(r"[a-z][a-z0-9_]*", lang) for lang in languages):
        raise SystemExit("OCR_LANG must contain Tesseract language codes such as eng or eng+fra.")
    try:
        missing = languages - installed_languages()
        if missing:
            print(f"Installing Tesseract OCR support for {', '.join(sorted(missing))}.", flush=True)
            install_packages(missing)
            missing = languages - installed_languages()
            if missing:
                raise OCRUnavailableError(f"Tesseract cannot see the language data for {', '.join(sorted(missing))}.")
    except (OCRUnavailableError, OSError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"OCR setup failed: {error}") from error

    print(f"OCR ready for {', '.join(sorted(languages))}.")


if __name__ == "__main__":
    main()
