import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ApprovalStatus, canTransition } from './approval-state-machine';

@Injectable()
export class ApprovalsService {
  constructor(private readonly prisma: PrismaService) {}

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

    return this.prisma.pendingApproval.findUniqueOrThrow({ where: { id } });
  }

  async approve(id: string) {
    return this.claim(id, 'APPROVED');
  }

  async reject(id: string) {
    return this.claim(id, 'REJECTED');
  }
}
