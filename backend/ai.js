import OpenAI from 'openai';
import { demoResponse } from './demo.js';
import { buildInput, instructionsFor } from './prompts.js';
import { chatOutput, startersOutput } from './validation.js';
import { AppError, publicError } from './errors.js';

function outputFormat(mode) {
  const properties = mode === 'starters'
    ? { starters: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 3 }, advice: { type: 'string' } }
    : { reply: { type: 'string' }, advice: { type: 'string' } };
  return {
    type: 'json_schema', name: 'convo_coach', strict: true,
    schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
  };
}

export function createCoach({ apiKey, model }, client) {
  const demo = !apiKey;
  // This module is server-only. The browser never receives the SDK or API key.
  const openai = demo ? null : client || new OpenAI({ apiKey, timeout: 22000, maxRetries: 0 });
  return {
    demo,
    async respond(request, signal) {
      let result;
      if (demo) result = demoResponse(request);
      else {
        try {
          const response = await openai.responses.create({
            model,
            instructions: instructionsFor(request.mode),
            input: buildInput(request),
            text: { format: outputFormat(request.mode) },
            reasoning: { effort: 'none' },
            max_output_tokens: 1400,
            store: false,
          }, { signal });
          const refusal = response.output?.some((item) => item.content?.some((part) => part.type === 'refusal'));
          if (refusal) throw new AppError(422, 'AI_REFUSAL', 'Try describing a respectful, everyday conversation you would like help with.');
          if (response.status !== 'completed' || !response.output_text) {
            throw new AppError(502, 'AI_INCOMPLETE', 'The coach could not finish its answer. Please try again.');
          }
          result = JSON.parse(response.output_text);
        } catch (error) {
          throw publicError(error);
        }
      }
      const parsed = (request.mode === 'starters' ? startersOutput : chatOutput).safeParse(result);
      if (!parsed.success) throw new AppError(502, 'AI_FORMAT', 'The coach returned an incomplete answer. Please try again.');
      result = parsed.data;
      return {
        ...result,
        // Preserve the original frontend API contract for older clients.
        reply: request.mode === 'starters' ? result.starters.map((text, i) => `${i + 1}. ${text}`).join('\n') : result.reply,
        demo,
      };
    },
  };
}
