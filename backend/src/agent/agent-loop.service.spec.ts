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
  name: string,
  input: Record<string, unknown>,
): Anthropic.Message {
  return {
    id: 'msg_2',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5',
    content: [{ type: 'tool_use', id: 'tool_1', name, input }],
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

describe('AgentLoopService (ungated tools only)', () => {
  it('returns completed with the final text once Claude stops calling tools', async () => {
    const claude = { createMessage: jest.fn() } as unknown as ClaudeClient;
    (claude.createMessage as jest.Mock).mockResolvedValueOnce(
      textResponse('All good, no action needed.'),
    );

    const service = new AgentLoopService(claude, fakeAds().client);
    const result = await service.run('How is campaign camp_1 doing?');

    expect(result.status).toBe('completed');
    expect(result.finalText).toBe('All good, no action needed.');
  });

  it('executes an ungated tool call and feeds the result back to Claude', async () => {
    const { client, getCampaignStats } = fakeAds();
    const claude = { createMessage: jest.fn() } as unknown as ClaudeClient;
    (claude.createMessage as jest.Mock)
      .mockResolvedValueOnce(
        toolUseResponse('get_campaign_stats', { campaignId: 'camp_1' }),
      )
      .mockResolvedValueOnce(textResponse('Spend looks normal.'));

    const service = new AgentLoopService(claude, client);
    const result = await service.run('Check campaign camp_1');

    expect(getCampaignStats).toHaveBeenCalledWith({
      campaignId: 'camp_1',
    });
    expect(result.status).toBe('completed');
    expect(result.finalText).toBe('Spend looks normal.');
  });

  it('stops after MAX_TURNS and reports max_turns_exceeded', async () => {
    const claude = { createMessage: jest.fn() } as unknown as ClaudeClient;
    (claude.createMessage as jest.Mock).mockResolvedValue(
      toolUseResponse('get_campaign_stats', { campaignId: 'camp_1' }),
    );

    const service = new AgentLoopService(claude, fakeAds().client);
    const result = await service.run('Keep checking forever');

    expect(result.status).toBe('max_turns_exceeded');
  });

  it('throws a clear error if Claude calls a gated tool (not wired up yet)', async () => {
    const claude = { createMessage: jest.fn() } as unknown as ClaudeClient;
    (claude.createMessage as jest.Mock).mockResolvedValueOnce(
      toolUseResponse('pause_all_campaigns', {
        accountId: 'acct_1',
        reason: 'overspend',
      }),
    );

    const service = new AgentLoopService(claude, fakeAds().client);

    await expect(service.run('Pause everything')).rejects.toThrow(
      /approval gate is not wired/,
    );
  });
});
