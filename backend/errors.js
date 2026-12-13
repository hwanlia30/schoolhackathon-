export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function publicError(error) {
  if (error instanceof AppError) return error;
  if (error.status === 401 || error.status === 403) {
    return new AppError(503, 'AI_AUTH', 'The AI connection needs attention. Ask the team to check the server API key and model access.');
  }
  if (error.status === 429) {
    return new AppError(429, 'AI_RATE_LIMIT', 'The AI service is busy or its credits are used up. Wait a moment or ask the team to check API billing.');
  }
  if (['APIConnectionTimeoutError', 'AbortError', 'APIUserAbortError'].includes(error.name)) {
    return new AppError(504, 'AI_TIMEOUT', 'The coach took too long. Please try again in a moment.');
  }
  return new AppError(502, 'AI_UNAVAILABLE', 'The AI service could not answer. Please try again; the team may need to check the model setting.');
}
