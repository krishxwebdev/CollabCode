import { useEffect, useRef, useState } from 'react';
import * as monaco from 'monaco-editor/editor/editor.api.js';
import 'monaco-editor/languages/definitions/javascript/register.js';
import 'monaco-editor/languages/definitions/html/register.js';
import 'monaco-editor/editor/contrib/clipboard/browser/clipboard.js';
import 'monaco-editor/editor/contrib/contextmenu/browser/contextmenu.js';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import * as Y from 'yjs';
import { MonacoBinding } from 'y-monaco';
import { CollaborationProvider, type LiveState, type Participant } from './provider';
import type { Room, User } from './api';
import { ExecutionPanel } from './ExecutionPanel';

(globalThis as any).MonacoEnvironment = { getWorker: () => new EditorWorker() };
monaco.editor.defineTheme('collabcode', {
  base: 'vs-dark', inherit: true,
  rules: [{ token: 'comment', foreground: '727988', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'BAA5FF' }, { token: 'string', foreground: '9BCEAA' }, { token: 'number', foreground: 'E6B881' }],
  colors: { 'editor.background': '#15161d', 'editorLineNumber.foreground': '#545867',
    'editorLineNumber.activeForeground': '#bab7cd', 'editor.lineHighlightBackground': '#1b1d27',
    'editor.selectionBackground': '#7563ae50', 'editorCursor.foreground': '#c6b4ff',
    'editorIndentGuide.background1': '#292b37' },
});

export function CodeEditor({ room, user, onState, onParticipants, onControl }: {
  room: Room; user: User; onState: (state: LiveState) => void; onParticipants: (users: Participant[]) => void;
  onControl: (message: Record<string, any>) => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const instance = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const undoManager = useRef<Y.UndoManager | null>(null);
  const [language, setLanguage] = useState('javascript'), [clipboardMessage, setClipboardMessage] = useState('');
  const [run, setRun] = useState<{ language: string; source: string; id: number }>();
  const [editable, setEditable] = useState(false), [ready, setReady] = useState(false);
  const callbacks = useRef({ onState, onParticipants, onControl });
  callbacks.current = { onState, onParticipants, onControl };
  const [position, setPosition] = useState({ line: 1, column: 1 });
  useEffect(() => {
    const doc = new Y.Doc();
    const provider = new CollaborationProvider(doc, room.id, room.documentId, user, room.role,
      (message) => callbacks.current.onControl(message));
    const model = monaco.editor.createModel('', 'javascript');
    const editor = monaco.editor.create(element.current!, {
      model, theme: 'collabcode', readOnly: true, automaticLayout: true,
      fontFamily: "'Cascadia Code', 'Consolas', monospace", fontSize: 14, lineHeight: 24,
      padding: { top: 24, bottom: 24 }, minimap: { enabled: false }, scrollBeyondLastLine: false,
      renderLineHighlight: 'line', tabSize: 2, wordWrap: 'on', fontLigatures: true,
      ariaLabel: 'Shared JavaScript code editor', overviewRulerLanes: 0, hideCursorInOverviewRuler: true,
      // Native browser clipboard events are reliable across supported desktop browsers.
      editContext: false,
    });
    instance.current = editor;
    const binding = new MonacoBinding(doc.getText('content'), model, new Set([editor]), provider.awareness);
    const undo = new Y.UndoManager(doc.getText('content'), { trackedOrigins: new Set([binding]) });
    undoManager.current = undo;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyZ, () => { if (!editor.getOption(monaco.editor.EditorOption.readOnly)) undo.undo(); });
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyZ, () => { if (!editor.getOption(monaco.editor.EditorOption.readOnly)) undo.redo(); });
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyY, () => { if (!editor.getOption(monaco.editor.EditorOption.readOnly)) undo.redo(); });
    const cursor = editor.onDidChangeCursorPosition((e) => setPosition({ line: e.position.lineNumber, column: e.position.column }));
    const style = document.createElement('style'); document.head.append(style);
    const update = () => {
      const state = provider.state;
      editor.updateOptions({ readOnly: !state.synced || state.role === 'viewer' || state.connection === 'denied' });
      setEditable(state.synced && state.role !== 'viewer' && state.connection !== 'denied');
      setReady(state.synced && state.connection !== 'denied');
      callbacks.current.onState(state); callbacks.current.onParticipants(provider.participants());
      const rules: string[] = [];
      provider.awareness.getStates().forEach((entry, id) => {
        if (id === doc.clientID || !entry.user) return;
        const color = /^#[0-9a-f]{6}$/i.test(entry.user.color) ? entry.user.color : '#9c8cff';
        const label = JSON.stringify(String(entry.user.name).slice(0, 80)).replace(/</g, '\\3c ');
        rules.push(`.yRemoteSelection-${id}{background:${color}30}.yRemoteSelectionHead-${id}{border-left:2px solid ${color};position:absolute;height:100%}.yRemoteSelectionHead-${id}::after{content:${label};position:absolute;top:-17px;left:-2px;background:${color};color:#101116;font:10px sans-serif;padding:2px 5px;white-space:nowrap;border-radius:3px}`);
      });
      style.textContent = rules.join('\n');
    };
    const unsubscribe = provider.subscribe(update); update();
    const beforeUnload = (event: BeforeUnloadEvent) => { if (provider.state.save !== 'saved') { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload); unsubscribe(); cursor.dispose();
      undo.destroy(); binding.destroy(); provider.destroy(); editor.dispose(); model.dispose(); doc.destroy(); style.remove();
      instance.current = null;
      undoManager.current = null;
    };
  }, [room.id, room.documentId, user.id]);
  async function clipboard(action: 'copy' | 'paste') {
    const editor = instance.current, model = editor?.getModel(), selection = editor?.getSelection();
    if (!editor || !model || !selection) return;
    setClipboardMessage('');
    try {
      if (action === 'copy') {
        const text = selection.isEmpty() ? model.getLineContent(selection.startLineNumber) + '\n' : model.getValueInRange(selection);
        await navigator.clipboard.writeText(text); setClipboardMessage(selection.isEmpty() ? 'Line copied.' : 'Selection copied.');
      } else {
        if (editor.getOption(monaco.editor.EditorOption.readOnly)) return;
        const text = await navigator.clipboard.readText();
        // Recheck permissions after the browser permission prompt.
        if (instance.current !== editor || editor.getOption(monaco.editor.EditorOption.readOnly)) return;
        undoManager.current?.stopCapturing();
        editor.pushUndoStop(); editor.executeEdits('clipboard', [{ range: selection, text, forceMoveMarkers: true }]); editor.pushUndoStop();
        undoManager.current?.stopCapturing();
        setClipboardMessage('Pasted.');
      }
    } catch { setClipboardMessage('Clipboard access was blocked. Focus the editor and use Ctrl+C / Ctrl+V (⌘ on Mac). Buttons require HTTPS or localhost.'); }
    editor.focus();
  }
  function selectLanguage(value: string) {
    setLanguage(value); setRun(undefined);
    const model = instance.current?.getModel(); if (model) monaco.editor.setModelLanguage(model, value);
  }
  return <div className="editor-pane"><div className="code-toolbar">
    <label>Run as<select aria-label="Execution language" value={language} onChange={(e) => selectLanguage(e.target.value)}><option value="javascript">JavaScript</option><option value="html">HTML / CSS</option></select></label>
    <button className="button secondary compact" disabled={!ready} onMouseDown={(e) => e.preventDefault()} onClick={() => clipboard('copy')}>Copy</button>
    <button className="button secondary compact" disabled={!editable} onMouseDown={(e) => e.preventDefault()} onClick={() => clipboard('paste')}>Paste</button>
    <button className="button primary compact" disabled={!ready} onClick={() => setRun({ language, source: instance.current?.getValue() ?? '', id: Date.now() })}>{language === 'html' ? 'Preview' : 'Run code'}</button>
    <span className="muted">Ctrl+C / Ctrl+V</span>
  </div>{clipboardMessage && <div className="clipboard-message" role="status">{clipboardMessage}</div>}
    <div ref={element} className="monaco-container" />
    {run && <ExecutionPanel key={run.id} language={run.language} source={run.source} onClose={() => setRun(undefined)} />}
    <footer className="editor-footer"><span>{language === 'html' ? 'HTML' : 'JavaScript'} <span className="footer-divider">/</span> UTF-8</span>
      <span>Ln {position.line}, Col {position.column} <span className="footer-divider">/</span> Spaces: 2</span></footer></div>;
}
