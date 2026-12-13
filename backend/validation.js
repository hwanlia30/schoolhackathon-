import { z } from 'zod';

const contextText = (max) => z.string().trim().max(max).default('');
export const contextSchema = z.object({
  person: contextText(200),
  common: contextText(500),
  situation: contextText(1000),
  relationship: contextText(200),
  personality: contextText(300),
  tone: contextText(100),
}).strict();

export const chatSchema = z.object({
  mode: z.enum(['starters', 'practice', 'coach']),
  context: contextSchema.prefault({}),
  history: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().trim().min(1).max(4000),
  }).strict()).max(20).default([]),
  message: z.string().trim().max(2000).default(''),
}).strict().superRefine((data, ctx) => {
  if (data.mode !== 'starters' && !data.message) {
    ctx.addIssue({ code: 'custom', path: ['message'], message: 'Please enter a message.' });
  }
  if (data.mode === 'starters' && !data.message && !Object.values(data.context).some(Boolean)) {
    ctx.addIssue({ code: 'custom', path: ['context'], message: 'Add a little about your situation first.' });
  }
  if (data.history.reduce((size, item) => size + item.content.length, 0) > 24000) {
    ctx.addIssue({ code: 'custom', path: ['history'], message: 'Conversation history is too long. Start a new chat.' });
  }
});

export const startersOutput = z.object({
  starters: z.array(z.string().trim().min(1).max(500)).length(3),
  advice: z.string().trim().min(1).max(1200),
}).strict();
export const chatOutput = z.object({
  reply: z.string().trim().min(1).max(3000),
  advice: z.string().trim().min(1).max(1200),
}).strict();
