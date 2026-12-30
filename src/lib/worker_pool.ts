import { AsyncResource } from 'node:async_hooks';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { cpus } from 'node:os';
import { Worker } from 'node:worker_threads';

type WorkerPoolCallback<R> = (err: Error, result: R, startTime: number) => void;

const kWorkerFreedEvent = Symbol('kWorkerFreedEvent');

class WorkerPoolTaskInfo<R> extends AsyncResource {
  startTime = Date.now();
  constructor(public callback: WorkerPoolCallback<R>) {
    super('WorkerPoolTaskInfo');
  }
  done(err: Error, result: unknown) {
    this.runInAsyncScope(this.callback, null, err, result, this.startTime);
    this.emitDestroy();
  }
}

export class WorkerPool<T = unknown, R = unknown> extends EventEmitter {
  private workers: Worker[] = [];
  private freeWorkers: Worker[] = [];
  private workerTaskInfo = new Map<Worker, WorkerPoolTaskInfo<R>>();
  private tasks: {
    task: T;
    callback: WorkerPoolCallback<R>;
  }[] = [];
  get totalTask() {
    return this.tasks.length;
  }
  get totalNum() {
    return this.workers.length;
  }
  get freeNum() {
    return this.freeWorkers.length;
  }
  constructor(
    private processorFile: string,
    public numThreads = 0
  ) {
    super();

    numThreads = +numThreads || cpus().length;

    for (let i = 0; i < numThreads; i++) this.addNewWorker(processorFile);

    // worker 默认会撑住事件循环。SDK 作为库被引入时（含单元测试），
    // 不该因为一个还没用到的全局池而无法退出，因此这里 unref。
    // 有任务时 runTask 会 ref 回去，见下。
    for (const worker of this.workers) worker.unref();

    // 每当发出 kWorkerFreedEvent 时，调度队列中待处理的下一个任务（如果有）。
    this.on(kWorkerFreedEvent, () => {
      if (this.tasks.length > 0) {
        const item = this.tasks.shift();
        if (item) this.runTask(item.task, item.callback);
      }
    });
  }
  addNewWorker(processorFile = this.processorFile) {
    if (!existsSync(processorFile)) {
      throw Error(`Not Found: ${processorFile}`);
    }

    const worker = new Worker(processorFile, processorFile.endsWith('.ts') ? { execArgv: ['--import', 'tsx'] } : undefined);

    worker.on('message', (result: R) => {
      // 如果成功：调用传递给`runTask`的回调，删除与Worker关联的`TaskInfo`，并再次将其标记为空闲。
      const r = this.workerTaskInfo.get(worker);
      if (r) {
        this.workerTaskInfo.delete(worker);
        this.freeWorkers.push(worker);
        // 回到空闲后不再撑住事件循环
        worker.unref();
        this.emit(kWorkerFreedEvent);
        r.done(null, result);
      }
    });

    worker.on('error', err => {
      console.error('worker error', err);
      // 如果发生未捕获的异常：调用传递给 `runTask` 并出现错误的回调。
      const r = this.workerTaskInfo.get(worker);
      if (r) {
        r.done(err as Error, null);
        this.workerTaskInfo.delete(worker);
      } else this.emit('error', err);

      // 从列表中删除 Worker 并启动一个新的 Worker 来替换当前的 Worker
      const workerIndex = this.workers.indexOf(worker);
      if (workerIndex >= 0) this.workers.splice(workerIndex, 1);
      const freeIndex = this.freeWorkers.indexOf(worker);
      if (freeIndex >= 0) this.freeWorkers.splice(freeIndex, 1);
      this.addNewWorker();
    });

    this.workers.push(worker);
    this.freeWorkers.push(worker);
    this.emit(kWorkerFreedEvent);
    // 若未被 kWorkerFreedEvent 同步调度占用，保持 unref，避免空闲池撑住进程退出
    if (!this.workerTaskInfo.has(worker)) worker.unref();
    if (this.numThreads < this.workers.length) this.numThreads = this.workers.length;
  }
  runTask(task: T, callback: WorkerPoolCallback<R>) {
    if (this.totalNum === 0) {
      console.error('未初始化 worker 或已销毁');
      return;
    }

    if (this.freeWorkers.length === 0) {
      this.tasks.push({ task, callback });
      return;
    }

    const worker = this.freeWorkers.pop();
    if (worker) {
      // 有任务在跑时必须 ref，否则进程可能在下载途中退出
      worker.ref();
      this.workerTaskInfo.set(worker, new WorkerPoolTaskInfo<R>(callback));
      worker.postMessage(task);
    }
  }
  removeTask(task: T | ((task: T) => boolean)) {
    const filter = (typeof task === 'function' ? task : (t: T) => t === task) as (t: T) => boolean;
    const count = this.tasks.length;
    this.tasks = this.tasks.filter(item => !filter(item.task));
    return count - this.tasks.length;
  }
  close() {
    for (const worker of this.workers) worker.terminate();
  }
}
