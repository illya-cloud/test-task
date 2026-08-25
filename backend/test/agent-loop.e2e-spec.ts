import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Anthropic from '@anthropic-ai/sdk';
import { AppModule } from '../src/app.module';
import { ClaudeClient } from '../src/agent/claude.client';
import { ConversationsService } from '../src/conversations/conversations.service';
import { ApprovalsService } from '../src/approvals/approvals.service';
import { PrismaService } from '../src/prisma/prisma.service';

function textResponse(text: string): Anthropic.Message {
  return {
    id: 'msg_final',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5',
    content: [{ type: 'text', text, citations: [] }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: {} as Anthropic.Usage,
  } as unknown as Anthropic.Message;
}

function toolUseResponse(
  name: string,
  input: Record<string, unknown>,
): Anthropic.Message {
  return {
    id: 'msg_tool',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5',
    content: [{ type: 'tool_use', id: 'tool_1', name, input }],
    stop_reason: 'tool_use',
    stop_sequence: null,
    usage: {} as Anthropic.Usage,
  } as unknown as Anthropic.Message;
}

async function waitForStatus(
  prisma: PrismaService,
  conversationId: string,
  status: string,
  timeoutMs = 3000,
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const conversation = await prisma.conversation.findUniqueOrThrow({
      where: { id: conversationId },
    });
    if (conversation.status === status) return conversation;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(
    `Timed out waiting for conversation ${conversationId} to reach ${status}`,
  );
}

async function bootstrapApp(createMessage: jest.Mock): Promise<{
  app: INestApplication;
  conversations: ConversationsService;
  approvals: ApprovalsService;
  prisma: PrismaService;
}> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(ClaudeClient)
    .useValue({ createMessage })
    .compile();

  const app = moduleRef.createNestApplication();
  await app.init();

  return {
    app,
    conversations: app.get(ConversationsService),
    approvals: app.get(ApprovalsService),
    prisma: app.get(PrismaService),
  };
}

describe('Approval gate — full pipeline (e2e)', () => {
  it('approve: pauses campaigns and resumes the loop to completion', async () => {
    const createMessage = jest
      .fn()
      .mockResolvedValueOnce(
        toolUseResponse('pause_all_campaigns', {
          accountId: 'acct_1',
          reason: 'overspend detected',
        }),
      )
      .mockResolvedValueOnce(textResponse('Done, campaigns paused.'));

    const { app, conversations, approvals, prisma } =
      await bootstrapApp(createMessage);

    try {
      const conversation = await conversations.start('Pause everything now');
      expect(conversation.status).toBe('AWAITING_APPROVAL');

      const pending = await prisma.pendingApproval.findFirstOrThrow({
        where: { conversationId: conversation.id },
      });
      expect(pending.toolName).toBe('pause_all_campaigns');

      await approvals.approve(pending.id);

      const resolved = await waitForStatus(
        prisma,
        conversation.id,
        'COMPLETED',
      );
      expect(resolved.finalText).toBe('Done, campaigns paused.');

      const approvalAfter = await prisma.pendingApproval.findUniqueOrThrow({
        where: { id: pending.id },
      });
      expect(approvalAfter.status).toBe('APPROVED');
      expect(approvalAfter.resultJson).not.toBeNull();
    } finally {
      await app.close();
    }
  });

  it('reject: skips the ads call and resumes the loop with an error result', async () => {
    const createMessage = jest
      .fn()
      .mockResolvedValueOnce(
        toolUseResponse('update_campaign_budget', {
          campaignId: 'camp_1',
          dailyBudgetCents: 10000,
        }),
      )
      .mockResolvedValueOnce(
        textResponse('Understood, no budget change made.'),
      );

    const { app, conversations, approvals, prisma } =
      await bootstrapApp(createMessage);

    try {
      const conversation = await conversations.start('Raise the budget a lot');
      expect(conversation.status).toBe('AWAITING_APPROVAL');

      const pending = await prisma.pendingApproval.findFirstOrThrow({
        where: { conversationId: conversation.id },
      });

      await approvals.reject(pending.id);

      const resolved = await waitForStatus(
        prisma,
        conversation.id,
        'COMPLETED',
      );
      expect(resolved.finalText).toBe('Understood, no budget change made.');

      const approvalAfter = await prisma.pendingApproval.findUniqueOrThrow({
        where: { id: pending.id },
      });
      expect(approvalAfter.status).toBe('REJECTED');
      expect(approvalAfter.resultJson).toBeNull();
    } finally {
      await app.close();
    }
  });
});
