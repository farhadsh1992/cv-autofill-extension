import sqlite3
import unittest
from unittest.mock import patch
import desk


class TestCareerDesk(unittest.TestCase):
    def setUp(self):
        self.c = sqlite3.connect(":memory:")
        self.c.row_factory = sqlite3.Row
        self.c.executescript(
            """
        create table jobs(url text primary key,state text,updated text);
        insert into jobs values('job','pending','');
        create table docs(source text primary key,kind text,body text);
        create virtual table passages using fts5(source UNINDEXED,body,embedding UNINDEXED);
        """
        )

    @patch("desk.threading.Thread")
    def test_exactly_one_worker(self, worker):
        desk.decide(self.c, "job", "approve")
        for url in ("job", "missing"):
            with self.assertRaises(ValueError):
                desk.decide(self.c, url, "approve")
        worker.return_value.start.assert_called_once()

    @patch("desk.threading.Thread")
    def test_rejection(self, worker):
        desk.decide(self.c, "job", "reject")
        with self.assertRaises(ValueError):
            desk.decide(self.c, "job", "approve")
        worker.assert_not_called()

    @patch("desk.vectors", return_value=[[1.0, 0.0]])
    def test_ranked_search(self, _):
        desk.index(self.c, "cv", "A", "computer vision")
        desk.index(self.c, "website", "B", "image recognition")
        self.c.execute("update passages set embedding='[1,0]' where source='B'")
        hits = desk.search(self.c, "computer vision")
        self.assertEqual([x["source"] for x in hits], ["cv", "website"])

    @patch("desk.vectors", side_effect=OSError)
    def test_offline(self, _):
        desk.index(self.c, "cv", "A", "old data")
        desk.index(self.c, "cv", "A", "new data")
        self.assertEqual(desk.search(self.c, "old"), [])
        self.assertEqual(desk.search(self.c, "new")[0]["text"], "new data")

    def test_no_declarations(self):
        for question in (
            "Do you need visa sponsorship?",
            "Years of experience?",
            "Salary expectation",
            "Are you authorized to work?",
        ):
            self.assertEqual(desk.professional_answer(question, "test"), "")


if __name__ == "__main__":
    unittest.main()
