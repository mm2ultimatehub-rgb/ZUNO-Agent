import { config } from '../config';
import { buildMemoryContext, getMemorySnapshot, recordFeedback } from '../core/memory';

export async function getEvolutionStatus() {
  const memory = await getMemorySnapshot();
  return {
    mode: 'feedback-driven',
    automaticCodeMutation: false,
    reviewRequired: true,
    localPatchApproval: true,
    rollbackWindowHours: 24,
    memoryTurns: memory.turnCount,
    learnedLessons: memory.lessonCount,
    maxAgentSteps: config.maxAgentSteps,
    capabilities: [
      'Persist conversation experience',
      'Retrieve relevant previous tasks',
      'Store explicit user feedback as reusable lessons',
      'Inspect local workspace source files',
      'Prepare multi-file local code patches',
      'Apply user-approved local patches with backups',
      'Rollback a patch when its files have not changed since application',
      'Prepare reviewable GitHub file changes',
    ],
    limitations: [
      'This system does not train its foundation model automatically.',
      'Local project execution and arbitrary shell commands are disabled.',
      'Only supported text source files in the configured workspace can be proposed.',
      'Every local or GitHub code change requires explicit user approval.',
    ],
  };
}

export { buildMemoryContext, recordFeedback };
