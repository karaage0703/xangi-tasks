import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { dateOrderWarning, sortTasks } from '../public/task-dates.js';

const source = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
const save = source.slice(source.indexOf('async function saveQuickDraft('), source.indexOf('function saveBeforeLeavingQuickEdit('));
const visible = source.slice(source.indexOf('function visibleTasks('), source.indexOf('function render()'));

test('goal changes update Today before the response and roll back on failure without losing edits', async () => {
  const today = '2030-01-02';
  const task = { id: 'a', status: 'open', targetDate: today };
  const draft = { task, edits: new Map([['targetDate', '']]) };
  const state = { tasks: [task], filter: 'today', selectedTaskId: task.id };
  const request = Promise.withResolvers();
  const counts = [];
  const context = vm.createContext({
    state, dateOrderWarning, sortTasks, renderedDate: today, quickDrafts: new Map([[task.id, draft]]),
    api: () => request.promise, renderQuickStatus() {},
    render() { counts.push(context.visibleTasks(state.tasks).length); },
  });
  vm.runInContext(save + visible, context);
  const pending = context.saveQuickDraft(draft);
  assert.deepEqual(counts, [0]);
  assert.equal(task.targetDate, today);
  request.reject(new Error('offline'));
  await pending;
  assert.deepEqual(counts, [0, 1]);
  assert.equal(draft.edits.get('targetDate'), '');
  assert.match(draft.error, /offline/);
});
