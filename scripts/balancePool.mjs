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

export function createPool(size = defaultPoolSize(), { workerUrl = new URL('./balanceWorker.mjs', import.meta.url) } = {}) {
    const idle = [];
    const queue = [];
    const pending = new Map();
    const workers = [];
    let nextId = 0;
    let broken = null;
    let closing = false;

    const dispatch = () => {
        while (idle.length && queue.length) {
            idle.pop().postMessage(queue.shift());
        }
    };
    // A lost task would leave the run waiting forever, so one dead worker ends the pool
    const fail = (error) => {
        broken ??= error;
        for (const job of pending.values()) job.reject(broken);
        pending.clear();
        queue.length = 0;
    };

    for (let i = 0; i < size; i++) {
        const worker = new Worker(workerUrl);
        worker.on('message', ({ id, result }) => {
            // Answers may still arrive after another worker failed
            if (broken) return;
            pending.get(id).resolve(result);
            pending.delete(id);
            idle.push(worker);
            dispatch();
        });
        worker.on('error', fail);
        worker.on('exit', (code) => {
            if (!closing) fail(new Error(`Balance worker exited with code ${code}`));
        });
        workers.push(worker);
        idle.push(worker);
    }

    return {
        run(task) {
            if (broken) return Promise.reject(broken);
            return new Promise((resolve, reject) => {
                const id = nextId++;
                pending.set(id, { resolve, reject });
                queue.push({ id, task });
                dispatch();
            });
        },
        close: () => {
            closing = true;
            return Promise.all(workers.map((w) => w.terminate()));
        },
    };
}
