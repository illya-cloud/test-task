import Anthropic from '@anthropic-ai/sdk';
import { AdsApiClient } from '../ads/ads-api.interface';
import { AgentLoopService } from './agent-loop.service';
import { ClaudeClient } from './claude.client';

function textResponse(text: string): Anthropic.Message {
  return {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5',
    content: [{ type: 'text', text, citations: [] }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: {} as Anthropic.Usage,
  } as unknown as Anthropic.Message;
}

function toolUseResponse(
  calls: { name: string; input: Record<string, unknown> }[],
): Anthropic.Message {
  return {
    id: 'msg_2',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5',
    content: calls.map((call, i) => ({
      type: 'tool_use',
      id: `tool_${i + 1}`,
      name: call.name,
      input: call.input,
    })),
    stop_reason: 'tool_use',
    stop_sequence: null,
    usage: {} as Anthropic.Usage,
  } as unknown as Anthropic.Message;
}

function fakeAds() {
  const getCampaignStats = jest.fn().mockResolvedValue({
    campaignId: 'camp_1',
    impressions: 100,
    clicks: 5,
    spendCents: 1000,
    conversions: 2,
    windowDays: 7,
  });
  const client: AdsApiClient = {
    getCampaignStats,
    updateCampaignBudget: jest.fn(),
    pauseAllCampaigns: jest.fn(),
  };
  return { client, getCampaignStats };
}

describe('AgentLoopService', () => {
  it('returns completed with the final text once Claude stops calling tools', async () => {
    const claude = { createMessage: jest.fn() } as unknown as ClaudeClient;
    (claude.createMessage as jest.Mock).mockResolvedValueOnce(
      textResponse('All good, no action needed.'),
    );

    const service = new AgentLoopService(claude, fakeAds().client);
    const result = await service.start('How is campaign camp_1 doing?');

    expect(result.status).toBe('completed');
    if (result.status === 'completed') {
      expect(result.finalText).toBe('All good, no action needed.');
    }
  });

  it('executes an ungated tool call and feeds the result back to Claude', async () => {
    const { client, getCampaignStats } = fakeAds();
    const claude = { createMessage: jest.fn() } as unknown as ClaudeClient;
    (claude.createMessage as jest.Mock)
      .mockResolvedValueOnce(
        toolUseResponse([
          { name: 'get_campaign_stats', input: { campaignId: 'camp_1' } },
        ]),
      )
      .mockResolvedValueOnce(textResponse('Spend looks normal.'));

    const service = new AgentLoopService(claude, client);
    const result = await service.start('Check campaign camp_1');

    expect(getCampaignStats).toHaveBeenCalledWith({ campaignId: 'camp_1' });
    expect(result.status).toBe('completed');
  });

  it('stops after MAX_TURNS and reports max_turns_exceeded', async () => {
    const claude = { createMessage: jest.fn() } as unknown as ClaudeClient;
    (claude.createMessage as jest.Mock).mockResolvedValue(
      toolUseResponse([
        { name: 'get_campaign_stats', input: { campaignId: 'camp_1' } },
      ]),
    );

    const service = new AgentLoopService(claude, fakeAds().client);
    const result = await service.start('Keep checking forever');

    expect(result.status).toBe('max_turns_exceeded');
  });

  it('stops the loop and reports awaiting_approval when Claude calls a gated tool', async () => {
    const claude = { createMessage: jest.fn() } as unknown as ClaudeClient;
    (claude.createMessage as jest.Mock).mockResolvedValueOnce(
      toolUseResponse([
        {
          name: 'pause_all_campaigns',
          input: { accountId: 'acct_1', reason: 'overspend' },
        },
      ]),
    );

    const service = new AgentLoopService(claude, fakeAds().client);
    const result = await service.start('Pause everything');

    expect(result.status).toBe('awaiting_approval');
    if (result.status === 'awaiting_approval') {
      expect(result.pendingToolName).toBe('pause_all_campaigns');
      expect(result.pendingToolInput).toEqual({
        accountId: 'acct_1',
        reason: 'overspend',
      });
      expect(result.resolvedResults).toHaveLength(0);
    }
  });

  it('executes ungated tools in the same turn, then gates the high-impact one', async () => {
    const { client, getCampaignStats } = fakeAds();
    const claude = { createMessage: jest.fn() } as unknown as ClaudeClient;
    (claude.createMessage as jest.Mock).mockResolvedValueOnce(
      toolUseResponse([
        { name: 'get_campaign_stats', input: { campaignId: 'camp_1' } },
        {
          name: 'update_campaign_budget',
          input: { campaignId: 'camp_1', dailyBudgetCents: 5000 },
        },
      ]),
    );

    const service = new AgentLoopService(claude, client);
    const result = await service.start('Check and maybe raise the budget');

    expect(getCampaignStats).toHaveBeenCalled();
    expect(result.status).toBe('awaiting_approval');
    if (result.status === 'awaiting_approval') {
      expect(result.pendingToolName).toBe('update_campaign_budget');
      expect(result.resolvedResults).toHaveLength(1);
      expect(result.resolvedResults[0].tool_use_id).toBe('tool_1');
    }
  });

  it('auto-blocks a second gated tool call in the same turn', async () => {
    const claude = { createMessage: jest.fn() } as unknown as ClaudeClient;
    (claude.createMessage as jest.Mock).mockResolvedValueOnce(
      toolUseResponse([
        {
          name: 'update_campaign_budget',
          input: { campaignId: 'camp_1', dailyBudgetCents: 5000 },
        },
        {
          name: 'pause_all_campaigns',
          input: { accountId: 'acct_1', reason: 'x' },
        },
      ]),
    );

    const service = new AgentLoopService(claude, fakeAds().client);
    const result = await service.start('Do two risky things at once');

    expect(result.status).toBe('awaiting_approval');
    if (result.status === 'awaiting_approval') {
      expect(result.pendingToolName).toBe('update_campaign_budget');
      expect(result.resolvedResults).toHaveLength(1);
      expect(result.resolvedResults[0].is_error).toBe(true);
    }
  });

  it('resume() replays resolved results and continues the conversation', async () => {
    const claude = { createMessage: jest.fn() } as unknown as ClaudeClient;
    (claude.createMessage as jest.Mock).mockResolvedValueOnce(
      textResponse('Budget updated successfully.'),
    );

    const service = new AgentLoopService(claude, fakeAds().client);
    const messages: Anthropic.MessageParam[] = [
      { role: 'user', content: 'Raise the budget' },
      {
        role: 'assistant',
        content: [
          {
            type: 'tool_use',
            id: 'tool_1',
            name: 'update_campaign_budget',
            input: { campaignId: 'camp_1', dailyBudgetCents: 5000 },
          },
        ],
      },
    ];

    const result = await service.resume(messages, [
      {
        type: 'tool_result',
        tool_use_id: 'tool_1',
        content: JSON.stringify({ status: 'applied' }),
      },
    ]);

    expect(result.status).toBe('completed');
    if (result.status === 'completed') {
      expect(result.finalText).toBe('Budget updated successfully.');
    }
  });
});
