import express from 'express';
import { randomUUID } from 'node:crypto';

// A factory gives each test its own app and empty notes collection.
export function createApp() {
  const app = express();
  const notes = new Map();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', service: 'collabcode-backend' });
  });

  app.get('/api/notes', (req, res) => {
    res.json({ data: [...notes.values()] });
  });

  // Middleware runs before the handlers that need a validated body.
  function validateNote(req, res, next) {
    const { title, content } = req.body ?? {};
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 80) {
      return res.status(400).json({ error: {
        code: 'INVALID_TITLE', message: 'Title must contain 1–80 characters after trimming.',
      } });
    }
    if (typeof content !== 'string' || content.length > 10000) {
      return res.status(400).json({ error: {
        code: 'INVALID_CONTENT', message: 'Content must be a string of at most 10,000 characters.',
      } });
    }
    req.validatedNote = { title: title.trim(), content };
    next();
  }

  // Reuse the same missing-note check for read, update, and delete.
  function findNote(req, res, next) {
    const note = notes.get(req.params.noteId);
    if (!note) {
      return res.status(404).json({ error: {
        code: 'NOTE_NOT_FOUND', message: 'This note does not exist.',
      } });
    }
    req.note = note;
    next();
  }

  app.post('/api/notes', validateNote, (req, res) => {
    const now = new Date().toISOString();
    const note = { id: randomUUID(), ...req.validatedNote, createdAt: now, updatedAt: now };
    notes.set(note.id, note);
    res.location(`/api/notes/${note.id}`).status(201).json({ data: note });
  });

  app.get('/api/notes/:noteId', findNote, (req, res) => {
    res.json({ data: req.note });
  });

  // PUT replaces the editable fields, so both title and content are required.
  app.put('/api/notes/:noteId', findNote, validateNote, (req, res) => {
    const note = { ...req.note, ...req.validatedNote, updatedAt: new Date().toISOString() };
    notes.set(note.id, note);
    res.json({ data: note });
  });

  app.delete('/api/notes/:noteId', findNote, (req, res) => {
    notes.delete(req.note.id);
    res.status(204).end();
  });

  app.use((req, res) => {
    res.status(404).json({ error: { code: 'ROUTE_NOT_FOUND', message: 'This route does not exist.' } });
  });

  // Express identifies error middleware by its four parameters.
  app.use((error, req, res, next) => {
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Send a valid JSON body.' } });
    }
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ error: { code: 'BODY_TOO_LARGE', message: 'Request body exceeds 16 KB.' } });
    }
    console.error('Unexpected request error:', error.name);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' } });
  });

  return app;
}
