import unittest
from unittest.mock import patch, Mock
import desk


class TestMuse(unittest.TestCase):
    @patch("desk.shutil.which", return_value=None)
    def test_missing(self, _):
        with self.assertRaisesRegex(ValueError, "missing"):
            desk.muse_reply("fixture", {})

    @patch("desk.Path.is_file", return_value=True)
    @patch("desk.shutil.which", return_value="/test/bin/muse-cli")
    @patch("desk.subprocess.run")
    def test_private_input(self, run, *_):
        run.side_effect = [Mock(stdout='{"session_id":"abc"}'),
                           Mock(stdout='{"reply":{"text":"{}"}}')]
        self.assertEqual(desk.muse_reply("private fixture", {}), "{}")
        command = run.call_args.args[0]
        self.assertIn("abc", command)
        self.assertNotIn("private fixture", str(command))
        self.assertIn("private fixture", run.call_args.kwargs["input"])

    @patch("desk.Path.is_file", return_value=True)
    @patch("desk.shutil.which", return_value="/test/bin/muse-cli")
    @patch("desk.subprocess.run")
    def test_no_fallback_to_main_chat(self, run, *_):
        run.return_value.stdout = '{}'
        with self.assertRaisesRegex(ValueError, "separate chat"):
            desk.muse_reply("fixture", {})
        run.assert_called_once()
