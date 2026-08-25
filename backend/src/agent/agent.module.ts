import { Module } from '@nestjs/common';
import { AdsModule } from '../ads/ads.module';
import { AgentLoopService } from './agent-loop.service';
import { ClaudeClient } from './claude.client';

@Module({
  imports: [AdsModule],
  providers: [ClaudeClient, AgentLoopService],
  exports: [AgentLoopService],
})
export class AgentModule {}
