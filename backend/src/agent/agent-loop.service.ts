import { Inject, Injectable } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { ADS_API_CLIENT } from '../ads/ads-api.interface';
import type { AdsApiClient } from '../ads/ads-api.interface';
import { ClaudeClient } from './claude.client';
import { findTool, toAnthropicTools } from './tools';

export const MAX_TURNS = Number(process.env.MAX_TURNS ?? 20);

export type AgentLoopStepResult =
  | {
      status: 'completed';
      messages: Anthropic.MessageParam[];
      finalText: string;
    }
  | { status: 'max_turns_exceeded'; messages: Anthropic.MessageParam[] }
  | {
      status: 'awaiting_approval';
      messages: Anthropic.MessageParam[];
      pendingToolUseId: string;
      pendingToolName: string;
      pendingToolInput: unknown;
      resolvedResults: Anthropic.ToolResultBlockParam[];
    };

@Injectable()
export class AgentLoopService {
  constructor(
    private readonly claude: ClaudeClient,
    @Inject(ADS_API_CLIENT) private readonly ads: AdsApiClient,
  ) {}

  start(userMessage: string): Promise<AgentLoopStepResult> {
    const messages: Anthropic.MessageParam[] = [
      { role: 'user', content: userMessage },
    ];
    return this.driveLoop(messages);
  }

  resume(
    messages: Anthropic.MessageParam[],
    resolvedResults: Anthropic.ToolResultBlockParam[],
  ): Promise<AgentLoopStepResult> {
    messages.push({ role: 'user', content: resolvedResults });
    return this.driveLoop(messages);
  }

  private async driveLoop(
    messages: Anthropic.MessageParam[],
  ): Promise<AgentLoopStepResult> {
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const response = await this.claude.createMessage({
        tools: toAnthropicTools(),
        messages,
      });

      messages.push({ role: 'assistant', content: response.content });

      if (response.stop_reason !== 'tool_use') {
        const finalText = response.content
          .filter(
            (block): block is Anthropic.TextBlock => block.type === 'text',
          )
          .map((block) => block.text)
          .join('\n');
        return { status: 'completed', messages, finalText };
      }

      const toolUseBlocks = response.content.filter(
        (block): block is Anthropic.ToolUseBlock => block.type === 'tool_use',
      );

      const resolvedResults: Anthropic.ToolResultBlockParam[] = [];
      const gatedBlocks: Anthropic.ToolUseBlock[] = [];

      for (const block of toolUseBlocks) {
        const tool = findTool(block.name);
        if (tool?.requiresApproval) {
          gatedBlocks.push(block);
        } else {
          resolvedResults.push(await this.executeUngatedTool(block));
        }
      }

      if (gatedBlocks.length === 0) {
        messages.push({ role: 'user', content: resolvedResults });
        continue;
      }

      const [pending, ...blocked] = gatedBlocks;
      for (const extra of blocked) {
        resolvedResults.push({
          type: 'tool_result',
          tool_use_id: extra.id,
          is_error: true,
          content:
            'Blocked: another high-impact action in this turn is already pending approval.',
        });
      }

      return {
        status: 'awaiting_approval',
        messages,
        pendingToolUseId: pending.id,
        pendingToolName: pending.name,
        pendingToolInput: pending.input,
        resolvedResults,
      };
    }

    return { status: 'max_turns_exceeded', messages };
  }

  private async executeUngatedTool(
    block: Anthropic.ToolUseBlock,
  ): Promise<Anthropic.ToolResultBlockParam> {
    const tool = findTool(block.name);
    if (!tool) {
      return {
        type: 'tool_result',
        tool_use_id: block.id,
        is_error: true,
        content: `Unknown tool "${block.name}"`,
      };
    }

    const input = block.input as { campaignId: string };
    const result = await this.ads.getCampaignStats(input);

    return {
      type: 'tool_result',
      tool_use_id: block.id,
      content: JSON.stringify(result),
    };
  }
}
