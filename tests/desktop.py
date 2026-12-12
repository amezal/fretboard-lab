"""Exercise the installed window in an isolated login with a virtual USB device."""
import os
from pathlib import Path
import runpy
import sys

assert os.environ['LAB_AUDIO_TEST'] == '1'
root = Path(os.environ['XDG_DATA_HOME']) / 'fretboard-lab/app'
app = runpy.run_path(str(root / 'fretboard-lab'), run_name='desktop')
GLib, WebKit2 = app['GLib'], app['WebKit2']


class TestWindow(app['Lab']):
    passed = False

    def do_activate(self):
        super().do_activate()
        if hasattr(self, 'view'):
            self.view.get_settings().set_enable_write_console_messages_to_stdout(True)
            self.view.connect('load-changed', self.loaded)
            GLib.timeout_add_seconds(34, self.fail, 'Timed out')

    def loaded(self, view, event):
        if event == WebKit2.LoadEvent.FINISHED:
            reopen = 'true' if '--reopen' in sys.argv else 'false'
            script = f'window.reopen={reopen};\n' + Path('tests/desktop.js').read_text()
            view.evaluate_javascript(script + '\n;void 0', -1, None, None, None, self.result)

    def poll(self):
        self.view.evaluate_javascript('window.desktopResult', -1, None, None, None, self.result)
        return False

    def result(self, view, task):
        try:
            value = view.evaluate_javascript_finish(task).to_string()
        except GLib.Error as error:
            return self.fail(error)
        if value in ('undefined', 'running'):
            GLib.timeout_add(100, self.poll)
        elif value == 'pluck':
            # Start Web Audio from a fresh user gesture, outside the async wait.
            view.evaluate_javascript("window.desktopResult='running';document.querySelectorAll('.position')[26].click()",
                                     -1, None, None, None, self.result)
        elif value == 'passed':
            self.passed = True
            self.window.close()
        else:
            self.fail(value)

    def fail(self, message):
        print('Desktop test failed:', message, file=sys.stderr)
        self.quit()
        return False


test = TestWindow()
test.run(['fretboard-lab'])
assert test.passed and test.server.poll() == 0
print('Reopen and persistence passed' if '--reopen' in sys.argv else 'Window, import, manual play, USB rounds and live close passed')
