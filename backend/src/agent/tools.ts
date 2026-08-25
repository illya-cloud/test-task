import Anthropic from '@anthropic-ai/sdk';

export interface ToolDefinition extends Anthropic.Tool {
  requiresApproval: boolean;
}

export const TOOLS: ToolDefinition[] = [
  {
    name: 'get_campaign_stats',
    description:
      'Fetch performance stats (impressions, clicks, spend, conversions) for a campaign over the last 7 days.',
    input_schema: {
      type: 'object',
      properties: {
        campaignId: { type: 'string', description: 'The campaign id' },
      },
      required: ['campaignId'],
    },
    requiresApproval: false,
  },
  {
    name: 'update_campaign_budget',
    description:
      'Change the daily budget of a campaign. High-impact: requires human approval before it takes effect.',
    input_schema: {
      type: 'object',
      properties: {
        campaignId: { type: 'string', description: 'The campaign id' },
        dailyBudgetCents: {
          type: 'integer',
          description: 'New daily budget in cents',
        },
      },
      required: ['campaignId', 'dailyBudgetCents'],
    },
    requiresApproval: true,
  },
  {
    name: 'pause_all_campaigns',
    description:
      'Pause every active campaign in an ad account. High-impact: requires human approval before it takes effect.',
    input_schema: {
      type: 'object',
      properties: {
        accountId: { type: 'string', description: 'The ad account id' },
        reason: {
          type: 'string',
          description: 'Why campaigns are being paused',
        },
      },
      required: ['accountId', 'reason'],
    },
    requiresApproval: true,
  },
];

export function findTool(name: string): ToolDefinition | undefined {
  return TOOLS.find((tool) => tool.name === name);
}

export function toAnthropicTools(): Anthropic.Tool[] {
  return TOOLS.map(({ requiresApproval: _requiresApproval, ...tool }) => tool);
}
