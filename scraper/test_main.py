"""Run: python3 -m unittest test_main (from scraper/)"""

import unittest
from unittest import mock

import main


class LoadPullsFirst(unittest.TestCase):
    def test_pulls_d1_once_before_the_first_load(self):
        main.pull_d1.cache_clear()
        with mock.patch.object(main.subprocess, "run") as run:
            main.run_load("2026;1", None, False, False)
            main.run_load("2026;2", None, False, False)
        commands = [call.args[0][:2] for call in run.call_args_list]
        load = ["node", "scripts/db/load-semester.mjs"]
        self.assertEqual(commands, [["pnpm", "db:pull"], load, load])


if __name__ == "__main__":
    unittest.main()
