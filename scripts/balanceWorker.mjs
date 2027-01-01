/**
 * Worker thread of the measurement pool: one message per task, one answer per message.
 */
import { parentPort } from 'node:worker_threads';
import { runTask } from './balanceTasks.mjs';

parentPort.on('message', ({ id, task }) => {
    parentPort.postMessage({ id, result: runTask(task) });
});
