# SPDX-License-Identifier: MIT
"""Account-free safety checks; GTK and a graphical session are not required."""
import argparse
import ast
from pathlib import Path
import re
import unittest

source = Path(__file__).with_name('nexus-cloud-saves.py')
tree = ast.parse(source.read_text())
lines = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'save_lines')
fmt_bytes = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'format_required_bytes')
parse_args = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'parse_args')
main = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'main')
dialog = next(n for n in main.body if isinstance(n, ast.ClassDef) and n.name == 'SaveDialog')
dialog.bases = []
namespace = {'argparse': argparse, 're': re}
exec(compile(ast.Module(body=[lines, fmt_bytes, parse_args, dialog], type_ignores=[]), str(source), 'exec'), namespace)


class Widget:
    checked = False
    def set_label(self, value): self.label = value
    def set_sensitive(self, value): self.sensitive = value
    def set_visible(self, value): self.visible = value
    def set_text(self, value): self.text = value
    def grab_focus(self): pass
    def get_active(self): return self.checked


class CloudSaveUi(unittest.TestCase):
    def test_missing_size_is_not_presented_as_an_empty_save(self):
        visible, details = namespace['save_lines']('XP: 123\n0 bytes')
        self.assertEqual(visible, ['XP: 123'])
        self.assertIn('not supplied', details[0])

    def test_opaque_identifier_goes_to_details_without_losing_progress(self):
        guid = '03c174b3-66e6-44b6-9f3c-6942d6aa6648'
        visible, details = namespace['save_lines']('Unknown future stat: 42\n' + guid)
        self.assertEqual(visible, ['Unknown future stat: 42'])
        self.assertEqual(details, [guid])

    def test_markup_is_plain_text_data(self):
        visible, _ = namespace['save_lines']('<b>progress & more</b>')
        self.assertEqual(visible, ['<b>progress & more</b>'])

    def test_default_is_cancel_and_replacement_requires_acknowledgement(self):
        app = namespace['SaveDialog']()
        app.cloud, app.warning, app.confirm_ack = Widget(), Widget(), Widget()
        app.quit = lambda: None
        self.assertEqual(app.result, 12)
        app.confirm_cloud(None)
        self.assertFalse(app.cloud.sensitive)
        self.assertTrue(app.confirm_ack.visible)
        app.confirm_cloud(None)  # A repeated/double activation cannot confirm.
        self.assertEqual(app.result, 12)
        app.confirm_ack.checked = True
        app.confirm_cloud(None)
        self.assertEqual(app.result, 10)

    def test_leading_hyphen_save_descriptions_parse_with_equals_syntax(self):
        parsed = namespace['parse_args'](['--kind', '2', '--local=-500 XP', '--remote=--draft'])
        self.assertEqual(parsed.local, '-500 XP')
        self.assertEqual(parsed.remote, '--draft')

    def test_required_bytes_formats_human_readable_units(self):
        self.assertEqual(namespace['format_required_bytes']('512'), '512 bytes')
        self.assertEqual(namespace['format_required_bytes']('13107200'), '12.5 MB (13,107,200 bytes)')
        self.assertEqual(namespace['format_required_bytes'](''), 'additional space')


if __name__ == '__main__':
    unittest.main()
