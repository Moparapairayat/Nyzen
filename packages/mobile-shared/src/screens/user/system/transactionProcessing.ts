type ProcessingOutcome = {
  nextScreen: string;
  nextParams?: Record<string, any>;
};

type ProcessingTask = {
  title: string;
  subtitle?: string;
  accent?: string;
  steps: string[];
  minDurationMs?: number;
  execute: () => Promise<ProcessingOutcome>;
};

const tasks = new Map<string, ProcessingTask>();

function makeTaskId() {
  return `txn-proc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function registerTransactionProcessingTask(task: ProcessingTask) {
  const id = makeTaskId();
  tasks.set(id, task);
  return id;
}

export function getTransactionProcessingTask(id: string) {
  return tasks.get(id);
}

export function clearTransactionProcessingTask(id: string) {
  tasks.delete(id);
}

export function launchTransactionProcessing(
  navigation: any,
  task: ProcessingTask,
) {
  const taskId = registerTransactionProcessingTask(task);
  navigation.navigate('TransactionProcessingScreen', { taskId });
  return taskId;
}
