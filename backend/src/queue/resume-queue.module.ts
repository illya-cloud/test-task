import { Module } from '@nestjs/common';
import { ResumeQueueService } from './resume-queue.service';

@Module({
  providers: [ResumeQueueService],
  exports: [ResumeQueueService],
})
export class ResumeQueueModule {}
