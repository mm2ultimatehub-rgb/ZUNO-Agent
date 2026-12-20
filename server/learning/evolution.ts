import { config } from '../config';
import { buildMemoryContext, getMemorySnapshot, recordFeedback } from '../core/memory';

export async function getEvolutionStatus() {
  const memory = await getMemorySnapshot();
  return {
    mode: 'feedback-driven',
    automaticCodeMutation: false,
    reviewRequired: true,
    memoryTurns: memory.turnCount,
    learnedLessons: memory.lessonCount,
    maxAgentSteps: config.maxAgentSteps,
    capabilities: [
      'Persist conversation experience',
      'Retrieve relevant previous tasks',
      'Store explicit user feedback as reusable lessons',
      'Inspect workspace source files through read-only tools',
      'Propose reviewable GitHub file changes',
    ],
    limitations: [
      'This system does not train its foundation model automatically.',
      'It does not modify its own production source code without a reviewed change.',
      'Workspace file execution and arbitrary shell commands are disabled.',
    ],
  };
}

export { buildMemoryContext, recordFeedback };
