"""Builds the English PDF and picture of the example project into public/demo/.

Usage: python src/demo/assets/build.py [path to Chrome]   (needs Pillow, only to save the picture as JPEG)
If the PDF's words change, update `pdf.text` in content.en.ts: demoProject.test.ts compares them.
"""
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

here = Path(__file__).resolve().parent
out = here.parents[2] / "public" / "demo"
chrome = sys.argv[1] if len(sys.argv) > 1 else r"C:\Program Files\Google\Chrome\Application\chrome.exe"

with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
    def run(page, *args):
        subprocess.run([chrome, "--headless=new", "--disable-gpu", f"--user-data-dir={tmp}/profile", *args, (here / page).as_uri()], check=True, capture_output=True)

    run("staff-climate-report.html", "--no-pdf-header-footer", f"--print-to-pdf={out / 'staff-climate-report.pdf'}")
    shot = Path(tmp) / "board.png"
    # Taller than the picture: headless Chrome takes the window frame out of the height.
    run("staff-room-board.html", "--window-size=960,800", "--hide-scrollbars", f"--screenshot={shot}")
    Image.open(shot).convert("RGB").crop((0, 0, 960, 640)).save(out / "staff-room-board.jpg", quality=88)
