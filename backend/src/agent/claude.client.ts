import { Injectable } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';

export const MODEL = 'claude-sonnet-5';
export const MAX_TOKENS = 1024;

@Injectable()
export class ClaudeClient {
  private readonly client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
  });

  createMessage(
    params: Omit<
      Anthropic.MessageCreateParamsNonStreaming,
      'model' | 'max_tokens'
    >,
  ) {
    return this.client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      ...params,
    });
  }
}
