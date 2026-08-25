import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter } from 'node:events';

export interface ResumeJob {
  approvalId: string;
  conversationId: string;
  decision: 'APPROVED' | 'REJECTED';
}

@Injectable()
export class ResumeQueueService {
  private readonly logger = new Logger(ResumeQueueService.name);
  private readonly emitter = new EventEmitter();
  private static readonly EVENT = 'resume-job';

  publish(job: ResumeJob): void {
    setImmediate(() => this.emitter.emit(ResumeQueueService.EVENT, job));
  }

  subscribe(handler: (job: ResumeJob) => Promise<void>): void {
    this.emitter.on(ResumeQueueService.EVENT, (job: ResumeJob) => {
      handler(job).catch((error: unknown) => {
        this.logger.error(
          `Failed to process resume job for approval ${job.approvalId}`,
          error instanceof Error ? error.stack : String(error),
        );
      });
    });
  }
}
