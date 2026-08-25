import { Injectable } from '@nestjs/common';
import {
  AdsApiClient,
  GetCampaignStatsInput,
  GetCampaignStatsResult,
  PauseAllCampaignsInput,
  PauseAllCampaignsResult,
  UpdateCampaignBudgetInput,
  UpdateCampaignBudgetResult,
} from './ads-api.interface';

function fakeDelay(minMs = 150, maxMs = 400): Promise<void> {
  const ms = Math.floor(Math.random() * (maxMs - minMs)) + minMs;
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

@Injectable()
export class MockAdsApiClient implements AdsApiClient {
  async updateCampaignBudget(
    input: UpdateCampaignBudgetInput,
  ): Promise<UpdateCampaignBudgetResult> {
    await fakeDelay();
    const previousDailyBudgetCents = Math.floor(Math.random() * 20000) + 1000;
    return {
      campaignId: input.campaignId,
      previousDailyBudgetCents,
      newDailyBudgetCents: input.dailyBudgetCents,
      status: 'applied',
      appliedAt: new Date().toISOString(),
    };
  }

  async pauseAllCampaigns(
    input: PauseAllCampaignsInput,
  ): Promise<PauseAllCampaignsResult> {
    await fakeDelay();
    const count = Math.floor(Math.random() * 5) + 1;
    const pausedCampaignIds = Array.from({ length: count }, () =>
      randomId('camp'),
    );
    return {
      accountId: input.accountId,
      pausedCampaignIds,
      status: 'applied',
      appliedAt: new Date().toISOString(),
    };
  }

  async getCampaignStats(
    input: GetCampaignStatsInput,
  ): Promise<GetCampaignStatsResult> {
    await fakeDelay(100, 250);
    const impressions = Math.floor(Math.random() * 50000) + 500;
    return {
      campaignId: input.campaignId,
      impressions,
      clicks: Math.floor(impressions * (Math.random() * 0.05 + 0.005)),
      spendCents: Math.floor(Math.random() * 500000) + 1000,
      conversions: Math.floor(Math.random() * 100),
      windowDays: 7,
    };
  }
}
