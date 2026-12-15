// Runs the Python sheet generator in the background. The combat log is read straight from disk and never leaves the PC.
const PY = 'https://cdn.jsdelivr.net/pyodide/v0.29.5/full/';
importScripts(PY + 'pyodide.js');
const say = (type, more) => postMessage({ type, ...more });

let FS;
const ready = (async () => {
  const [py, zip] = await Promise.all([
    loadPyodide({ indexURL: PY }),
    fetch('engine.zip', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('The sheet generator did not load.'); return r.arrayBuffer(); }),
  ]);
  FS = py.FS;
  py.unpackArchive(zip, 'zip', { extractDir: '/engine' });
  py.runPython("import sys; sys.path[:0] = ['/engine', '/engine/lib']; import engine");
  return py.pyimport('engine');
})();
ready.then(() => say('ready'), e => say('error', { text: 'The app could not start. Check your connection and reload the page. (' + e.message + ')' }));

let mounted = false;
onmessage = async ({ data }) => {
  let engine;
  try { engine = await ready; } catch { return; }
  try {
    if (data.log) {
      if (mounted) FS.unmount('/log'); else FS.mkdir('/log');
      mounted = false;
      FS.mount(FS.filesystems.WORKERFS, { blobs: [{ name: 'log.txt', data: data.log }] }, '/log');
      mounted = true;
      const out = engine.run('/log/log.txt', p => say('progress', { p }), (zone, n, of) => say('stage', { zone, n, of }));
      const docs = out.toJs(); out.destroy();
      say('done', { docs });
    } else if (data.excel) {
      const out = engine.excel(...data.excel), bytes = out.toJs(); out.destroy();
      say('excel', { bytes, name: data.name });
    }
  } catch (e) {
    console.error(e);
    say(data.excel ? 'excelerror' : 'error', { text: 'This file could not be read as a WoW Forever combat log. (' + String(e.message).trim().split('\n').pop() + ')' });
  }
};
