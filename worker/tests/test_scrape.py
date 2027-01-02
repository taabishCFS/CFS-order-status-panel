import datetime as dt
import json
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import fetch  # noqa: E402
import scrape  # noqa: E402

TODAY = dt.date(2027, 1, 2)


def rows(key, *items):
    return scrape.standardise(key, list(items), TODAY)[0].decode().splitlines()


class StandardiseTests(unittest.TestCase):
    def test_dutch_imports_status_only_with_a_next_date(self):
        out = rows("dutch_imports",
                   {"SKU": "1", "Stock Status": "In Stock"},
                   {"SKU": "2", "Stock Status": "Out of Stock", "Next Available": dt.datetime(2027, 1, 30), "Restock Date": "Back in Stock end January"},
                   {"SKU": "3", "Stock Status": "Out of Stock", "Restock Date": "Back in Stock end February"})
        self.assertEqual(out, ["Product code,on hand,inOutStock,Next Available Date", "1,,IN STOCK,", "2,0,OUT OF STOCK,30-01-2027", "3,0,OUT OF STOCK,28-02-2027"])

    def test_house_nordic_plus_100_and_dotted_dates(self):
        out = rows("house_nordic",
                   {"SKU": "A", "Stock Status": "In stock", "Qty": "+100", "Next Delivery Date": "30. Apr 2027"},
                   {"SKU": "B", "Stock Status": "Out of stock", "Qty": "0", "Next Delivery Date": " 8. Jan 2027"})
        self.assertEqual(out[1:], ["A,100,IN STOCK,", "B,0,OUT OF STOCK,08-01-2027"])

    def test_livingfurn_wording(self):
        out = rows("living_furn",
                   {"SKU": "1", "Stock Status": "In stock"},
                   {"SKU": "2", "Stock Status": "6 in stock", "Qty": "6"},
                   {"SKU": "3", "Stock Status": "In stock in week 8"})
        self.assertEqual(out[1:], ["1,,IN STOCK,", "2,6,IN STOCK,", "3,0,OUT OF STOCK,22-02-2027"])

    def test_first_code_wins_blank_codes_skipped_and_empty_is_a_failure(self):
        out = rows("garden_trading", {"SKU": "X", "Stock Status": "In stock", "In Stock Qty": "4"}, {"SKU": "X", "Stock Status": "Out of stock"}, {"SKU": " "})
        self.assertEqual(out[1:], ["X,4,IN STOCK,"])
        with self.assertRaises(scrape.ScrapeFailed):
            scrape.standardise("libra_interiors", [{"SKU": ""}], TODAY)

    def test_unknown_wording_is_kept_so_the_app_can_show_it(self):
        self.assertEqual(scrape.status_of("Pre-order", None, TODAY), ("PRE-ORDER", "", ""))
        self.assertEqual(scrape.status_of("Low stock", 3, TODAY), ("LOW STOCK", 3, ""))


class ScrapeFileTests(unittest.TestCase):
    def test_brand_found_by_id_or_name(self):
        self.assertEqual(scrape.brand_key({"brandId": 329}), "dutch_imports")
        self.assertEqual(scrape.brand_key({"brandId": 1, "name": "Garden Trading Ltd"}), "garden_trading")
        self.assertIsNone(scrape.brand_key({"brandId": 1, "name": "Nobody"}))

    def test_runs_the_scraper_with_a_temporary_login_and_returns_the_csv(self):
        import openpyxl
        seen = {}

        def fake(cmd, cwd, env, **kw):
            work = Path(cwd)
            seen["creds"] = json.loads(Path(env["SCRAPER_CREDENTIALS_FILE"]).read_text())
            seen["cmd"] = cmd[1:]
            wb = openpyxl.Workbook()
            ws = wb.active
            ws.title = "Products"
            ws.append(["Title", "SKU", "Stock Status"])
            ws.append(["Chair", "77", "In Stock"])
            wb.save(env["SCRAPER_OUTPUT_FILE"])
            seen["dir"] = work
            return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

        name, data = scrape.scrape_file({"brandId": 329, "credentials": {"username": "u", "password": "p"}}, run=fake, today=TODAY)
        self.assertEqual(name, "dutch_imports-stock.csv")
        self.assertIn(b"77,,IN STOCK,", data)
        self.assertEqual(seen["creds"], {"dutch_imports": {"username": "u", "password": "p"}})
        self.assertEqual(seen["cmd"], ["-m", "bulk.runner", "dutch_imports"])
        self.assertFalse(seen["dir"].exists(), "the folder holding the login must be removed")

    def test_failures_and_the_fetch_hook(self):
        with self.assertRaisesRegex(scrape.ScrapeFailed, "login"):
            scrape.scrape_file({"brandId": 329, "credentials": {}})

        def bad(cmd, **kw): return subprocess.CompletedProcess(cmd, 1, stdout="Trade login was not confirmed.", stderr="")
        with self.assertRaisesRegex(scrape.ScrapeFailed, "Trade login"):
            scrape.scrape_file({"brandId": 335, "credentials": {"username": "u", "password": "p"}}, run=bad)
        with self.assertRaisesRegex(fetch.FetchFailed, "Trade login"):
            fetch.fetch_file({"brandId": 335, "credentials": {"username": "u", "password": "p"}}, run=bad)
        with self.assertRaisesRegex(fetch.FetchFailed, "No connector"):
            fetch.fetch_file({"brandId": 9999, "name": "Nobody"})


if __name__ == "__main__":
    unittest.main()
