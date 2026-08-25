import { MockAdsApiClient } from './mock-ads-api.client';

describe('MockAdsApiClient', () => {
  const client = new MockAdsApiClient();

  it('applies the requested budget and echoes it back', async () => {
    const result = await client.updateCampaignBudget({
      campaignId: 'camp_123',
      dailyBudgetCents: 5000,
    });

    expect(result.campaignId).toBe('camp_123');
    expect(result.newDailyBudgetCents).toBe(5000);
    expect(result.status).toBe('applied');
    expect(new Date(result.appliedAt).toString()).not.toBe('Invalid Date');
  });

  it('pauses at least one campaign and reports which ones', async () => {
    const result = await client.pauseAllCampaigns({
      accountId: 'acct_1',
      reason: 'overspend detected',
    });

    expect(result.accountId).toBe('acct_1');
    expect(result.pausedCampaignIds.length).toBeGreaterThan(0);
    expect(result.status).toBe('applied');
  });

  it('returns internally-consistent campaign stats', async () => {
    const result = await client.getCampaignStats({ campaignId: 'camp_9' });

    expect(result.campaignId).toBe('camp_9');
    expect(result.impressions).toBeGreaterThan(0);
    expect(result.clicks).toBeGreaterThanOrEqual(0);
    expect(result.clicks).toBeLessThanOrEqual(result.impressions);
    expect(result.windowDays).toBe(7);
  });
});
