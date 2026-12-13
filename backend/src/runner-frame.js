// Runs in an opaque-origin frame. User JavaScript only executes in a disposable worker.
let worker, timer, activeId;
function stop() { clearTimeout(timer); worker?.terminate(); worker = undefined; }
const reply = (type, text = '') => parent.postMessage({ type, text, id: activeId }, '*');
window.addEventListener('message', (event) => {
  if (event.source !== parent) return;
  const request = event.data;
  if (request?.type === 'stop') { stop(); return; }
  if (request?.type !== 'run' || typeof request.source !== 'string' || request.source.length > 102400) return;
  stop(); activeId = request.id;
  const bootstrap = `
    const send = self.postMessage.bind(self);
    let outputBytes = 0;
    const format = value => { try { return typeof value === 'string' ? value : JSON.stringify(value) ?? String(value); } catch { return String(value); } };
    const write = (...values) => { const text = values.map(format).join(' ').slice(0, 8192); outputBytes += text.length; if (outputBytes > 65536) throw new Error('Output limit exceeded (64 KB).'); send({type:'output', text}); };
    self.console = {log:write, info:write, warn:write, error:write, debug:write};
    self.addEventListener('unhandledrejection', event => send({type:'error', text:String(event.reason)}));
    (async () => {\n${request.source}\n})().then(() => send({type:'done'}), error => send({type:'error', text:String(error)}));
  `;
  const url = URL.createObjectURL(new Blob([bootstrap], { type: 'text/javascript' }));
  try {
    worker = new Worker(url);
    let count = 0, bytes = 0;
    worker.onmessage = ({ data }) => {
      if (!['output', 'done', 'error'].includes(data?.type)) return;
      const text = String(data.text ?? '').slice(0, 8192);
      if (++count > 1000 || (bytes += text.length) > 65536) { reply('error', 'Output limit exceeded.'); stop(); return; }
      reply(data.type, text);
      if (data.type !== 'output') stop();
    };
    worker.onerror = (event) => { event.preventDefault(); reply('error', event.message || 'JavaScript failed.'); stop(); };
    timer = setTimeout(() => { reply('error', 'Execution stopped: 3 second time limit exceeded.'); stop(); }, 3000);
  } catch { reply('error', 'Could not start the JavaScript runner.'); stop(); }
  finally { URL.revokeObjectURL(url); }
});
parent.postMessage({ type: 'runner-ready' }, '*');
