import { generateText } from 'ai';
import { buildSystemPrompt, buildUserMessage } from './prompt.js';


const DEFAULT_MODEL = 'anthropic/claude-haiku-5.5';

export async function generateRecipe(transcript, languageName) {
  const result = await generateText({
    model: process.env.MODEL || DEFAULT_MODEL,
    instructions: buildSystemPrompt(languageName),
    prompt: buildUserMessage(transcript),
    maxOutputTokens: 8000,
    timeout: 120000,
  });

  if (result.finishReason !== 'stop') {
    throw new Error(`Model stopped early: ${result.finishReason}`);
  }

  const text = result.text.trim();
  if (!text) {
    throw new Error('The model returned an empty reply.');
  }

  return text;
}
