import base64
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import alexander_rose  # noqa: E402
import convert  # noqa: E402
import exclusive_sofas  # noqa: E402
import run  # noqa: E402


class FakeDf:
    def __len__(self): return 1
    def to_csv(self, index=False): return "Product code,on hand\nA,1\n"


class AlexanderRoseTests(unittest.TestCase):
    def test_every_kind_of_stock_due_cell(self):
        p = alexander_rose.parse_status
        self.assertEqual(p("LOW STOCK"), ("IN STOCK", ""))
        self.assertEqual(p("Made to order"), ("IN STOCK", ""))
        self.assertEqual(p("DISC - 123"), ("DISCONTINUED", ""))
        self.assertEqual(p("2027"), ("OUT OF STOCK", "20-01-2027"))
        self.assertEqual(p("12/03/2027"), ("OUT OF STOCK", "12-03-2027"))
        self.assertEqual(p("who knows"), ("OUT OF STOCK", ""))
        self.assertEqual(p(""), ("", ""))


class ExclusiveSofasTests(unittest.TestCase):
    def test_weeks_are_the_worst_case_and_various_reads_the_notes(self):
        w = exclusive_sofas.parse_weeks
        self.assertEqual(w("1 - 2 WEEKS"), 2)
        self.assertEqual(w("8 WEEKS"), 8)
        self.assertEqual(w("3-4 Week"), 4)
        self.assertEqual(w("VARIOUS", "PLEASE QUOTE 8 WEEKS"), 8)
        self.assertIsNone(w("VARIOUS"))
        self.assertIsNone(w("soon"))

    def test_up_to_six_weeks_is_in_stock_and_unreadable_rows_are_left_out(self):
        table = [{"name": "Gabrielle Modular Corner", "lead_time": "6 WEEKS", "notes": ""}, {"name": "Torino POWER", "lead_time": "8 WEEKS", "notes": ""}, {"name": "Odd", "lead_time": "soon", "notes": ""}]
        self.assertEqual(exclusive_sofas.standard_rows_from(table), [["name:Gabrielle Modular Corner", "", "IN STOCK", ""], ["name:Torino POWER", "", "OUT OF STOCK", ""]])


    def test_the_weeks_setting_moves_the_line(self):
        table = [{"name": "A", "lead_time": "8 WEEKS", "notes": ""}]
        self.assertEqual(exclusive_sofas.standard_rows_from(table)[0][2], "OUT OF STOCK")
        self.assertEqual(exclusive_sofas.standard_rows_from(table, 8)[0][2], "IN STOCK")


class ConvertTests(unittest.TestCase):
    def test_homebrands_gets_every_file_of_the_mail_and_others_only_the_first(self):
        seen = {}
        old = dict(convert.BRAND_CONVERTERS)
        convert.BRAND_CONVERTERS[219] = lambda paths: (seen.__setitem__("many", [p.name for p in paths]) or FakeDf())
        convert.BRAND_CONVERTERS[304] = lambda path: (seen.__setitem__("one", path.name) or FakeDf())
        try:
            b = base64.b64encode(b"x").decode()
            group = [{"fileId": "1", "filename": "a.pdf", "kind": "pdf", "base64": b}, {"fileId": "2", "filename": "b.pdf", "kind": "pdf", "base64": b}]
            with tempfile.TemporaryDirectory() as w:
                name, data = convert.convert_file({"brandId": 219, "filename": "a.pdf", "kind": "pdf", "base64": b, "group": group}, Path(w))
                self.assertEqual(seen["many"], ["input0.pdf", "input1.pdf"])
                self.assertEqual(name, "a-converted.csv")
                convert.convert_file({"brandId": 304, "filename": "a.pdf", "kind": "pdf", "base64": b, "group": group}, Path(w))
                self.assertEqual(seen["one"], "input0.pdf")
        finally:
            convert.BRAND_CONVERTERS.clear()
            convert.BRAND_CONVERTERS.update(old)

    def test_run_sends_the_group_ids_back(self):
        sent = []

        class C:
            def convert_jobs(self): return [{"fileId": "1", "name": "H", "filename": "a.pdf", "group": [{"fileId": "1"}, {"fileId": "2"}]}]
            def send_converted(self, file_id, **kw): sent.append((file_id, kw))

        run.run_convert(C(), lambda job, work: ("x.csv", b"c"), log=lambda *_: None)
        self.assertEqual(sent[0][1]["file_ids"], ["1", "2"])


if __name__ == "__main__":
    unittest.main()
