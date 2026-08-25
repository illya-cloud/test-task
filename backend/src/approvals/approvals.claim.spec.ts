import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ResumeQueueService } from '../queue/resume-queue.service';
import { ApprovalsService } from './approvals.service';

function createFakePrisma(): PrismaService {
  const record = {
    id: 'appr_1',
    conversationId: 'conv_1',
    status: 'PENDING' as string,
    resolvedAt: null as Date | null,
  };

  const fake = {
    pendingApproval: {
      async updateMany({
        where,
        data,
      }: {
        where: { id: string; status: string };
        data: { status: string; resolvedAt: Date };
      }) {
        await Promise.resolve();

        if (record.id !== where.id || record.status !== where.status) {
          return { count: 0 };
        }
        record.status = data.status;
        record.resolvedAt = data.resolvedAt;
        return { count: 1 };
      },
      findUnique({ where }: { where: { id: string } }) {
        return Promise.resolve(where.id === record.id ? { ...record } : null);
      },
      findUniqueOrThrow({ where }: { where: { id: string } }) {
        if (where.id !== record.id)
          return Promise.reject(new Error('not found'));
        return Promise.resolve({ ...record });
      },
    },
  };

  return fake as unknown as PrismaService;
}

function fakeQueue() {
  const publish = jest.fn();
  const queue: ResumeQueueService = {
    publish,
  } as unknown as ResumeQueueService;
  return { queue, publish };
}

function isRejected(
  r: PromiseSettledResult<unknown>,
): r is PromiseRejectedResult {
  return r.status === 'rejected';
}

describe('ApprovalsService — atomic claim under concurrency', () => {
  it('lets exactly one of two concurrent approve calls succeed', async () => {
    const service = new ApprovalsService(createFakePrisma(), fakeQueue().queue);

    const results = await Promise.allSettled([
      service.approve('appr_1'),
      service.approve('appr_1'),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter(isRejected);

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);
  });

  it('lets approve win and reject lose when they race on the same approval', async () => {
    const service = new ApprovalsService(createFakePrisma(), fakeQueue().queue);

    const [approveResult, rejectResult] = await Promise.allSettled([
      service.approve('appr_1'),
      service.reject('appr_1'),
    ]);

    const outcomes = [approveResult.status, rejectResult.status];
    expect(outcomes.filter((s) => s === 'fulfilled')).toHaveLength(1);
    expect(outcomes.filter((s) => s === 'rejected')).toHaveLength(1);
  });

  it('rejects a claim on an approval that no longer exists', async () => {
    const service = new ApprovalsService(createFakePrisma(), fakeQueue().queue);

    await expect(service.approve('does-not-exist')).rejects.toThrow();
  });

  it('publishes exactly one resume job for the winning claim', async () => {
    const { queue, publish } = fakeQueue();
    const service = new ApprovalsService(createFakePrisma(), queue);

    await Promise.allSettled([
      service.approve('appr_1'),
      service.approve('appr_1'),
    ]);

    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith({
      approvalId: 'appr_1',
      conversationId: 'conv_1',
      decision: 'APPROVED',
    });
  });
});
