import { Module } from '@nestjs/common';
import { ADS_API_CLIENT } from './ads-api.interface';
import { MockAdsApiClient } from './mock-ads-api.client';

@Module({
  providers: [{ provide: ADS_API_CLIENT, useClass: MockAdsApiClient }],
  exports: [ADS_API_CLIENT],
})
export class AdsModule {}
