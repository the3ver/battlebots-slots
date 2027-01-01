/**
 * Fixed pool of worker threads fed from one queue, so all cores stay busy until the end.
 */
import os from 'node:os';
import { Worker } from 'node:worker_threads';

/** BALANCE_WORKERS caps the threads on a machine that has other work to do. */
export function defaultPoolSize(env = process.env, cores = os.availableParallelism()) {
    const wanted = Number(env.BALANCE_WORKERS);
    return Number.isInteger(wanted) && wanted > 0 ? wanted : cores;
}

export function createPool(size = defaultPoolSize()) {
    const idle = [];
    const queue = [];
    const pending = new Map();
    const workers = [];
    let nextId = 0;

    const dispatch = () => {
        while (idle.length && queue.length) {
            const worker = idle.pop();
            const job = queue.shift();
            worker.job = job.id;
            worker.postMessage(job);
        }
    };
    const fail = (error) => {
        for (const job of pending.values()) job.reject(error);
        pending.clear();
        queue.length = 0;
    };

    for (let i = 0; i < size; i++) {
        const worker = new Worker(new URL('./balanceWorker.mjs', import.meta.url));
        worker.on('message', ({ id, result }) => {
            pending.get(id).resolve(result);
            pending.delete(id);
            idle.push(worker);
            dispatch();
        });
        worker.on('error', fail);
        workers.push(worker);
        idle.push(worker);
    }

    return {
        run(task) {
            return new Promise((resolve, reject) => {
                const id = nextId++;
                pending.set(id, { resolve, reject });
                queue.push({ id, task });
                dispatch();
            });
        },
        close: () => Promise.all(workers.map((w) => w.terminate())),
    };
}
