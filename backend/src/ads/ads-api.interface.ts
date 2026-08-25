export interface UpdateCampaignBudgetInput {
  campaignId: string;
  dailyBudgetCents: number;
}

export interface UpdateCampaignBudgetResult {
  campaignId: string;
  previousDailyBudgetCents: number;
  newDailyBudgetCents: number;
  status: 'applied';
  appliedAt: string;
}

export interface PauseAllCampaignsInput {
  accountId: string;
  reason: string;
}

export interface PauseAllCampaignsResult {
  accountId: string;
  pausedCampaignIds: string[];
  status: 'applied';
  appliedAt: string;
}

export interface GetCampaignStatsInput {
  campaignId: string;
}

export interface GetCampaignStatsResult {
  campaignId: string;
  impressions: number;
  clicks: number;
  spendCents: number;
  conversions: number;
  windowDays: number;
}

export interface AdsApiClient {
  updateCampaignBudget(
    input: UpdateCampaignBudgetInput,
  ): Promise<UpdateCampaignBudgetResult>;

  pauseAllCampaigns(
    input: PauseAllCampaignsInput,
  ): Promise<PauseAllCampaignsResult>;

  getCampaignStats(
    input: GetCampaignStatsInput,
  ): Promise<GetCampaignStatsResult>;
}

export const ADS_API_CLIENT = Symbol('ADS_API_CLIENT');
