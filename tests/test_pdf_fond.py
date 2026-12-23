"""Fond PDF : pdf.js fourni avec la page et servi comme script."""

import mimetypes
import unittest
from pathlib import Path

import ostal_plan.serveur  # noqa: F401  (déclare les types des fichiers de la page)

PAGE = Path(__file__).resolve().parent.parent / "ostal_plan" / "page"


class FondPdf(unittest.TestCase):
    def test_pdfjs_fourni(self):
        for f in ("pdf.min.mjs", "pdf.worker.min.mjs", "LICENSE"):
            self.assertTrue((PAGE / "pdfjs" / f).is_file(), f)

    def test_mjs_servi_comme_script(self):
        self.assertEqual(mimetypes.guess_type("pdf.min.mjs")[0], "text/javascript")

    def test_page_branchee(self):
        html = (PAGE / "index.html").read_text(encoding="utf-8")
        js = (PAGE / "app.js").read_text(encoding="utf-8")
        self.assertIn(".pdf", html)
        self.assertIn('id="pdf-echelle"', html)
        self.assertIn('import("./pdfjs/pdf.min.mjs")', js)


if __name__ == "__main__":
    unittest.main()
