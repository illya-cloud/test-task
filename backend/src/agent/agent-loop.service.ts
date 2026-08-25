import { Inject, Injectable } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { ADS_API_CLIENT } from '../ads/ads-api.interface';
import type { AdsApiClient } from '../ads/ads-api.interface';
import { ClaudeClient } from './claude.client';
import { findTool, toAnthropicTools } from './tools';

export const MAX_TURNS = Number(process.env.MAX_TURNS ?? 20);

export interface AgentLoopResult {
  status: 'completed' | 'max_turns_exceeded';
  messages: Anthropic.MessageParam[];
  finalText?: string;
}

@Injectable()
export class AgentLoopService {
  constructor(
    private readonly claude: ClaudeClient,
    @Inject(ADS_API_CLIENT) private readonly ads: AdsApiClient,
  ) {}

  async run(userMessage: string): Promise<AgentLoopResult> {
    const messages: Anthropic.MessageParam[] = [
      { role: 'user', content: userMessage },
    ];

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

      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const block of toolUseBlocks) {
        toolResults.push(await this.executeUngatedTool(block));
      }

      messages.push({ role: 'user', content: toolResults });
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

    if (tool.requiresApproval) {
      throw new Error(
        `Gated tool "${block.name}" was called, but the approval gate is not wired into the loop yet.`,
      );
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
