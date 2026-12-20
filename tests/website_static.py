"""Public presentation acceptance only; no research execution or network."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
import unittest

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / "index.html").read_text(encoding="utf-8")

class Homepage(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = []
        self.links = []
    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if "id" in values:
            self.ids.append(values["id"])
        if tag == "a" and "href" in values:
            self.links.append(values["href"])

class PresentationTests(unittest.TestCase):
    def test_calendar_is_not_source_acceptance(self):
        for phrase in ("Calendar completion is not source acceptance",
                       "84 days and 588 source identities",
                       "Funding completeness and REST equivalence are not established",
                       "source substitution is not authorized",
                       "SOURCE ACCEPTANCE PENDING",
                       "not scientific validation or performance evidence"):
            self.assertIn(phrase, HTML)
        self.assertNotIn("reserve is still accruing", HTML)

    def test_research_locks_preserved(self):
        for label, style, value in (
            ("Fresh candidate performance", "warn", "SEALED"),
            ("Historical TEST", "bad", "LOCKED"),
            ("Selection", "warn", "NOT EXECUTED"),
            ("Live trading", "bad", "NO"),
        ):
            self.assertIn(f'{label}</span><span class="badge {style}">{value}', HTML)
        self.assertIn("no selection or live trading is authorized", HTML)

    def test_public_homepage_links_and_ids(self):
        page = Homepage()
        page.feed(HTML)
        self.assertEqual(len(page.ids), len(set(page.ids)))
        self.assertGreaterEqual(len(page.links), 24)
        for link in page.links:
            p = urlsplit(link)
            if p.scheme:
                self.assertEqual(p.scheme, "https")
                continue
            self.assertFalse(p.netloc)
            if not p.path:
                self.assertIn(p.fragment, page.ids)
                continue
            relative = unquote(p.path).lstrip("/")
            target = (ROOT / relative).resolve()
            self.assertTrue(target.is_relative_to(ROOT))
            if target.is_dir():
                target /= "index.html"
            self.assertTrue(target.is_file(), link)

if __name__ == "__main__":
    unittest.main(verbosity=2)
