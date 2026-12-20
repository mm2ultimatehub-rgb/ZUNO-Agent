import { z } from 'zod';

export const chatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(12000),
});

export const chatRequestSchema = z.object({
  messages: z.array(chatMessageSchema).min(1).max(30),
});

export const feedbackSchema = z.object({
  turnId: z.string().uuid(),
  rating: z.enum(['helpful', 'not_helpful']),
  note: z.string().max(1000).optional(),
});
