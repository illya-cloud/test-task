import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ResumeQueueService } from '../queue/resume-queue.service';
import { ApprovalStatus, canTransition } from './approval-state-machine';

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: ResumeQueueService,
  ) {}

  listPending() {
    return this.prisma.pendingApproval.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
    });
  }

  async getById(id: string) {
    const approval = await this.prisma.pendingApproval.findUnique({
      where: { id },
    });
    if (!approval) {
      throw new NotFoundException(`Approval ${id} not found`);
    }
    return approval;
  }

  private async claim(id: string, target: ApprovalStatus) {
    if (!canTransition('PENDING', target)) {
      throw new ConflictException(`Cannot transition PENDING to ${target}`);
    }

    const result = await this.prisma.pendingApproval.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: target, resolvedAt: new Date() },
    });

    if (result.count === 0) {
      const existing = await this.prisma.pendingApproval.findUnique({
        where: { id },
      });
      if (!existing) {
        throw new NotFoundException(`Approval ${id} not found`);
      }
      throw new ConflictException(
        `Approval ${id} was already resolved as ${existing.status}`,
      );
    }

    const approval = await this.prisma.pendingApproval.findUniqueOrThrow({
      where: { id },
    });

    this.queue.publish({
      approvalId: approval.id,
      conversationId: approval.conversationId,
      decision: target === 'APPROVED' ? 'APPROVED' : 'REJECTED',
    });

    return approval;
  }

  async approve(id: string) {
    return this.claim(id, 'APPROVED');
  }

  async reject(id: string) {
    return this.claim(id, 'REJECTED');
  }
}
