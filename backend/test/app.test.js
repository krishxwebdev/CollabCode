import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/app.js';

async function startApi(t) {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  const base = `http://127.0.0.1:${server.address().port}`;
  return (path, method = 'GET', body) => fetch(base + path, {
    method,
    ...(body !== undefined && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
}

test('health route reports availability', async (t) => {
  const request = await startApi(t);
  const response = await request('/api/health');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, 'ok');
});

test('a note can be created, listed, read, replaced, and deleted', async (t) => {
  const request = await startApi(t);
  assert.deepEqual(await (await request('/api/notes')).json(), { data: [] });
  const created = await request('/api/notes', 'POST', { title: '  First note  ', content: 'Hello' });
  assert.equal(created.status, 201);
  const { data: note } = await created.json();
  assert.equal(note.title, 'First note');
  assert.equal(created.headers.get('location'), `/api/notes/${note.id}`);
  assert.deepEqual((await (await request('/api/notes')).json()).data, [note]);
  assert.deepEqual((await (await request(`/api/notes/${note.id}`)).json()).data, note);
  const updated = await request(`/api/notes/${note.id}`, 'PUT', { title: 'Updated', content: 'New text' });
  assert.equal(updated.status, 200);
  const { data: replacement } = await updated.json();
  assert.equal(replacement.id, note.id);
  assert.equal(replacement.createdAt, note.createdAt);
  assert.equal(replacement.content, 'New text');
  const deleted = await request(`/api/notes/${note.id}`, 'DELETE');
  assert.equal(deleted.status, 204);
  assert.equal(await deleted.text(), '');
  assert.equal((await request(`/api/notes/${note.id}`)).status, 404);
  assert.deepEqual((await (await request('/api/notes')).json()).data, []);
});

test('invalid requests do not create or change a note', async (t) => {
  const request = await startApi(t);
  for (const body of [null, {}, { title: ' ', content: '' }, { title: 'a'.repeat(81), content: '' },
    { title: 'Valid', content: 123 }, { title: 'Valid', content: 'a'.repeat(10001) }]) {
    assert.equal((await request('/api/notes', 'POST', body)).status, 400);
  }
  assert.deepEqual((await (await request('/api/notes')).json()).data, []);
  const { data: note } = await (await request('/api/notes', 'POST', { title: 'Keep', content: 'Original' })).json();
  assert.equal((await request(`/api/notes/${note.id}`, 'PUT', { title: ' ' })).status, 400);
  assert.deepEqual((await (await request(`/api/notes/${note.id}`)).json()).data, note);
});

test('missing notes and routes return JSON errors', async (t) => {
  const request = await startApi(t);
  for (const method of ['GET', 'PUT', 'DELETE']) {
    const response = await request('/api/notes/missing', method);
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error.code, 'NOTE_NOT_FOUND');
  }
  const response = await request('/missing');
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error.code, 'ROUTE_NOT_FOUND');
});

test('malformed JSON and oversized bodies have useful errors', async (t) => {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  const url = `http://127.0.0.1:${server.address().port}/api/notes`;
  for (const [body, status, code] of [
    ['{"title":', 400, 'INVALID_JSON'],
    [JSON.stringify({ title: 'Large', content: 'x'.repeat(20000) }), 413, 'BODY_TOO_LARGE'],
  ]) {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    assert.equal(response.status, status);
    assert.equal((await response.json()).error.code, code);
  }
});
