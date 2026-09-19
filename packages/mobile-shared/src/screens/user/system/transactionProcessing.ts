import type { AppIconName } from '../../../components/ui/AppIcon';

type ProcessingOutcome = {
  nextScreen: string;
  nextParams?: Record<string, any>;
};

/** What is being paid, shown while the task runs. */
export type ProcessingSummary = {
  amount: string;
  /** Who receives it; shown with an avatar. */
  name?: string;
  avatarUrl?: string;
  /** Shown instead of a name, e.g. "Electricity bill". */
  caption?: string;
};

type ProcessingTask = {
  title: string;
  subtitle?: string;
  accent?: string;
  icon?: AppIconName;
  summary?: ProcessingSummary;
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
