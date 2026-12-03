#!/usr/bin/python3
# SPDX-License-Identifier: MIT
"""Native, explicit-choice PlayFab save dialog. Never chooses on timeout."""
import argparse
import os
import re
import sys


def clean_environment():
    if os.environ.get('NEXUS_SAVE_UI_CLEAN') == '1':
        return
    env = dict(os.environ)
    for key in list(env):
        if key.startswith(('XODUS_', 'XUSER_', 'NEXUS_')) or key in (
            'LD_LIBRARY_PATH', 'LD_PRELOAD', 'GI_TYPELIB_PATH', 'GIO_MODULE_DIR',
            'GSETTINGS_SCHEMA_DIR', 'GTK_PATH', 'GTK_EXE_PREFIX', 'GTK_DATA_PREFIX',
            'PYTHONPATH', 'PYTHONHOME'):
            env.pop(key, None)
    env['NEXUS_SAVE_UI_CLEAN'] = '1'
    env['PATH'] = '/usr/bin:/bin'
    os.execve('/usr/bin/python3', ['/usr/bin/python3', __file__, *sys.argv[1:]], env)


def save_lines(text):
    """Separate progress from opaque identifiers; don't invent missing metadata."""
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    visible, details = [], []
    for line in lines:
        if re.fullmatch(r'[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}', line):
            details.append(line)
        elif line == '0 bytes':
            details.append('Save size was not supplied by the service')
        else:
            visible.append(line)
    return visible, details


def format_required_bytes(raw):
    text = str(raw or '').strip()
    if not text.isdigit():
        return f'{text} bytes' if text else 'additional space'
    size = int(text)
    if size < 1024:
        return f'{size} bytes'
    units = ('KB', 'MB', 'GB', 'TB')
    value = float(size)
    for unit in units:
        value /= 1024.0
        if value < 1024.0 or unit == units[-1]:
            return f'{value:.1f} {unit} ({size:,} bytes)'
    return f'{size:,} bytes'


def parse_args(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument('--kind', type=int, choices=range(1, 5), required=True)
    parser.add_argument('--local', default='')
    parser.add_argument('--remote', default='')
    parser.add_argument('--error', default='')
    parser.add_argument('--required', default='')
    parser.add_argument('--preview', action='store_true')
    return parser.parse_args(argv)


def main():
    clean_environment()
    args = parse_args()
    import gi
    gi.require_version('Gtk', '4.0')
    from gi.repository import Gtk, Gdk, Gio, GLib
    parent = os.getppid()

    class SaveDialog(Gtk.Application):
        result = 12  # cancel; 10/11 are explicit first/second choices
        confirming = False

        def label(self, text, style=None):
            label = Gtk.Label(label=text, xalign=0)
            label.set_wrap(True)
            label.set_max_width_chars(78)
            label.set_selectable(False)
            if style:
                label.add_css_class(style)
            return label

        def card(self, heading, data, tag):
            card = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=10, hexpand=True)
            card.add_css_class('save-card')
            card.append(self.label(heading, 'card-title'))
            card.append(self.label(tag, 'muted'))
            lines, details = save_lines(data)
            for line in lines or ['No save details available']:
                label = self.label(line, 'stat')
                label.set_max_width_chars(33)
                card.append(label)
            if details:
                expander = Gtk.Expander(label='Technical details')
                expander.set_child(self.label('\n'.join(details), 'muted'))
                card.append(expander)
            return card

        def do_activate(self):
            window = Gtk.ApplicationWindow(application=self, title='Nexus — Cloud saves')
            window.set_default_size(760, -1)
            window.set_resizable(False)
            window.add_css_class('nexus-save')
            self.window = window
            root = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=18)
            for side in ('top', 'bottom', 'start', 'end'):
                getattr(root, 'set_margin_' + side)(28)
            root.append(self.label('NEXUS  /  CLOUD SAVES', 'eyebrow'))
            titles = {1: 'Another device hasn’t finished syncing', 2: 'Which progress would you like to keep?',
                      3: 'Your cloud save couldn’t sync', 4: 'Your save needs more space'}
            root.append(self.label(titles[args.kind], 'heading'))
            descriptions = {
                1: 'For the newest progress, close the game on the other device, let its upload finish, then choose Retry.',
                2: 'Local and cloud progress differ. Compare the saves below before choosing. Cancel leaves the conflict unresolved.',
                3: f'Synchronization failed ({args.error}). Check your connection and retry. Cancelling does not delete local files.',
                4: f'Synchronization needs {format_required_bytes(args.required)} of free space. Free some space, then retry.'}
            root.append(self.label(descriptions[args.kind], 'intro'))
            if args.kind in (1, 2):
                cards = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=14, homogeneous=True)
                cards.append(self.card('Unfinished session' if args.kind == 1 else 'Local save', args.local,
                                       'Not fully uploaded' if args.kind == 1 else 'On this computer'))
                cards.append(self.card('Last completed cloud save' if args.kind == 1 else 'Cloud save', args.remote,
                                       'Available to synchronize'))
                root.append(cards)
            self.warning = self.label(
                'Using the last completed cloud save may replace local files and discard the other device’s unfinished upload. If no completed save exists, the profile may be missing.'
                if args.kind == 1 else 'The selected version will be used for synchronization.', 'warning')
            self.warning.set_visible(args.kind in (1, 2))
            root.append(self.warning)
            self.confirm_ack = Gtk.CheckButton(label='I understand that the unfinished upload may be lost.')
            self.confirm_ack.set_visible(False)
            self.confirm_ack.connect('toggled', lambda check: self.cloud.set_sensitive(check.get_active()))
            root.append(self.confirm_ack)
            buttons = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=10, halign=Gtk.Align.END)
            cancel = Gtk.Button(label='Cancel')
            cancel.connect('clicked', lambda *_: self.finish(12))
            buttons.append(cancel)
            if args.kind == 1:
                self.cloud = Gtk.Button(label='Use last completed save…')
                self.cloud.connect('clicked', self.confirm_cloud)
                buttons.append(self.cloud)
                primary = Gtk.Button(label='Retry sync')
                primary.connect('clicked', lambda *_: self.finish(11))
            elif args.kind == 2:
                local = Gtk.Button(label='Use local save')
                local.connect('clicked', lambda *_: self.finish(11))
                buttons.append(local)
                primary = Gtk.Button(label='Use cloud save')
                primary.connect('clicked', lambda *_: self.finish(10))
            else:
                primary = Gtk.Button(label='Retry sync')
                primary.connect('clicked', lambda *_: self.finish(10))
            primary.add_css_class('suggested-action')
            buttons.append(primary)
            root.append(buttons)
            window.set_child(root)
            window.connect('close-request', lambda *_: self.finish(12))
            keys = Gtk.EventControllerKey()
            keys.connect('key-pressed', lambda _c, key, _code, _state: self.finish(12) if key == Gdk.KEY_Escape else False)
            window.add_controller(keys)
            css = Gtk.CssProvider()
            css.load_from_data(b'''
                .nexus-save { background: #15191f; color: #edf2f7; font-family: sans-serif; }
                .eyebrow { color: #85dca7; font-size: 11px; font-weight: 700; letter-spacing: 2px; }
                .heading { font-size: 24px; font-weight: 700; }
                .intro { color: #c3cbd6; font-size: 14px; }
                .save-card { background: #20262f; border: 1px solid #37414e; border-radius: 14px; padding: 18px; }
                .card-title { font-size: 16px; font-weight: 700; }
                .muted { color: #a4afbd; font-size: 11px; }
                .stat { font-size: 13px; }
                .warning { color: #f0c982; background: #30291f; border-radius: 10px; padding: 14px; font-size: 12px; }
                .nexus-save button { background: #2a333f; color: #edf2f7; border: 1px solid #465263; border-radius: 9px; padding: 10px 14px; }
                .nexus-save button:hover { background: #394757; }
                .nexus-save button:focus-visible { outline: 2px solid #85dca7; outline-offset: 2px; }
                .nexus-save button.suggested-action { background: #8bdfac; color: #10261a; border-color: #8bdfac; font-weight: 700; }
            ''')
            Gtk.StyleContext.add_provider_for_display(window.get_display(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
            window.present()
            cancel.grab_focus()
            GLib.timeout_add(500, self.parent_alive)

        def parent_alive(self):
            if os.getppid() != parent:
                self.finish(12)
                return False
            return True

        def confirm_cloud(self, _button):
            if not self.confirming:
                self.confirming = True
                self.cloud.set_label('Confirm: replace with completed save')
                self.cloud.set_sensitive(False)
                self.confirm_ack.set_visible(True)
                self.confirm_ack.grab_focus()
                self.warning.set_text('Confirm only if you accept losing the unfinished upload. Local files may be replaced. Cancel or Retry sync remains available.')
            elif self.confirm_ack.get_active():
                self.finish(10)

        def finish(self, result):
            self.result = result
            self.quit()
            return True

    app = SaveDialog(application_id='io.github.nexus.CloudSaves', flags=Gio.ApplicationFlags.NON_UNIQUE)
    app.run([])
    return 0 if args.preview else app.result


if __name__ == '__main__':
    raise SystemExit(main())
