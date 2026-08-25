import { Module } from '@nestjs/common';
import { AgentModule } from '../agent/agent.module';
import { AdsModule } from '../ads/ads.module';
import { ResumeQueueModule } from '../queue/resume-queue.module';
import { ConversationsService } from './conversations.service';

@Module({
  imports: [AgentModule, AdsModule, ResumeQueueModule],
  providers: [ConversationsService],
  exports: [ConversationsService],
})
export class ConversationsModule {}
