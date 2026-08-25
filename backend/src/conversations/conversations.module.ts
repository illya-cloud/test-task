import { Module } from '@nestjs/common';
import { AgentModule } from '../agent/agent.module';
import { AdsModule } from '../ads/ads.module';
import { ResumeQueueModule } from '../queue/resume-queue.module';
import { ConversationsController } from './conversations.controller';
import { ConversationsService } from './conversations.service';

@Module({
  imports: [AgentModule, AdsModule, ResumeQueueModule],
  controllers: [ConversationsController],
  providers: [ConversationsService],
  exports: [ConversationsService],
})
export class ConversationsModule {}
