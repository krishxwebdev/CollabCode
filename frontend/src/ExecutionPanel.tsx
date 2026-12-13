import { useEffect, useRef, useState } from 'react';

export function ExecutionPanel({ language, source, onClose }: { language: string; source: string; onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [output, setOutput] = useState(''), [status, setStatus] = useState('Starting…');
  useEffect(() => {
    if (language !== 'javascript') return;
    const id = crypto.randomUUID();
    let timeout: ReturnType<typeof setTimeout>;
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === 'runner-ready') {
        setStatus('Running…');
        frame.current.contentWindow?.postMessage({ type: 'run', id, source }, '*');
        timeout = setTimeout(() => { frame.current?.contentWindow?.postMessage({ type: 'stop' }, '*'); setStatus('Execution timed out.'); }, 5000);
      } else if (event.data?.id === id) {
        if (event.data.type === 'output') setOutput((value) => (value + String(event.data.text).slice(0, 8192) + '\n').slice(0, 65536));
        else if (['done', 'error'].includes(event.data.type)) {
          clearTimeout(timeout);
          setStatus(event.data.type === 'done' ? 'Finished' : String(event.data.text));
        }
      }
    };
    window.addEventListener('message', receive);
    // Start only after the message listener is installed.
    if (frame.current) frame.current.src = '/runner/frame';
    return () => { clearTimeout(timeout); window.removeEventListener('message', receive); frame.current?.contentWindow?.postMessage({ type: 'stop' }, '*'); };
  }, [language, source]);
  const html = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; form-action \'none\';">' + source;
  return <section className="execution-panel" aria-label="Code output">
    <header><strong>{language === 'html' ? 'HTML / CSS preview (scripts disabled)' : 'JavaScript output'}</strong><button className="text-button" onClick={onClose}>Close output</button></header>
    {language === 'html' ? <iframe title="HTML preview" sandbox="" srcDoc={html} /> : <>
      <div role="status" className="execution-status">{status}</div><pre aria-label="Program output">{output || (status === 'Finished' ? 'No console output.' : '')}</pre>
      <iframe ref={frame} title="Isolated JavaScript runner" sandbox="allow-scripts" className="runner-frame" />
    </>}
  </section>;
}
