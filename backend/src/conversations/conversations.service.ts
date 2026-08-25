import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import type Anthropic from '@anthropic-ai/sdk';
import { PrismaService } from '../prisma/prisma.service';
import { AgentLoopService } from '../agent/agent-loop.service';
import type { AgentLoopStepResult } from '../agent/agent-loop.service';
import { ADS_API_CLIENT } from '../ads/ads-api.interface';
import type {
  AdsApiClient,
  PauseAllCampaignsInput,
  UpdateCampaignBudgetInput,
} from '../ads/ads-api.interface';
import { ResumeQueueService } from '../queue/resume-queue.service';
import type { ResumeJob } from '../queue/resume-queue.service';

interface PendingTurnSnapshot {
  resolvedResults: Anthropic.ToolResultBlockParam[];
}

@Injectable()
export class ConversationsService implements OnModuleInit {
  private readonly logger = new Logger(ConversationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly agentLoop: AgentLoopService,
    @Inject(ADS_API_CLIENT) private readonly ads: AdsApiClient,
    private readonly queue: ResumeQueueService,
  ) {}

  onModuleInit() {
    this.queue.subscribe((job) => this.handleResumeJob(job));
  }

  async start(userMessage: string) {
    const conversation = await this.prisma.conversation.create({
      data: { status: 'ACTIVE', messagesJson: '[]' },
    });

    const result = await this.agentLoop.start(userMessage);
    return this.persistStepResult(conversation.id, result);
  }

  async getById(id: string) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id },
    });
    if (!conversation) {
      throw new NotFoundException(`Conversation ${id} not found`);
    }
    return conversation;
  }

  private async persistStepResult(
    conversationId: string,
    result: AgentLoopStepResult,
  ) {
    if (result.status === 'completed') {
      return this.prisma.conversation.update({
        where: { id: conversationId },
        data: {
          status: 'COMPLETED',
          messagesJson: JSON.stringify(result.messages),
          pendingTurnJson: null,
          finalText: result.finalText,
        },
      });
    }

    if (result.status === 'max_turns_exceeded') {
      return this.prisma.conversation.update({
        where: { id: conversationId },
        data: {
          status: 'MAX_TURNS_EXCEEDED',
          messagesJson: JSON.stringify(result.messages),
          pendingTurnJson: null,
        },
      });
    }

    const snapshot: PendingTurnSnapshot = {
      resolvedResults: result.resolvedResults,
    };

    const conversation = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        status: 'AWAITING_APPROVAL',
        messagesJson: JSON.stringify(result.messages),
        pendingTurnJson: JSON.stringify(snapshot),
      },
    });

    await this.prisma.pendingApproval.create({
      data: {
        conversationId,
        toolUseId: result.pendingToolUseId,
        toolName: result.pendingToolName,
        toolInputJson: JSON.stringify(result.pendingToolInput),
      },
    });

    return conversation;
  }

  private async handleResumeJob(job: ResumeJob): Promise<void> {
    const approval = await this.prisma.pendingApproval.findUniqueOrThrow({
      where: { id: job.approvalId },
    });
    const conversation = await this.prisma.conversation.findUniqueOrThrow({
      where: { id: approval.conversationId },
    });

    const messages = JSON.parse(
      conversation.messagesJson,
    ) as Anthropic.MessageParam[];
    const snapshot: PendingTurnSnapshot = conversation.pendingTurnJson
      ? (JSON.parse(conversation.pendingTurnJson) as PendingTurnSnapshot)
      : { resolvedResults: [] };

    let finalToolResult: Anthropic.ToolResultBlockParam;

    if (job.decision === 'APPROVED') {
      try {
        const toolInput = JSON.parse(approval.toolInputJson) as Record<
          string,
          unknown
        >;
        const apiResult = await this.callAdsApi(approval.toolName, toolInput);
        await this.prisma.pendingApproval.update({
          where: { id: approval.id },
          data: { resultJson: JSON.stringify(apiResult) },
        });
        finalToolResult = {
          type: 'tool_result',
          tool_use_id: approval.toolUseId,
          content: JSON.stringify(apiResult),
        };
      } catch (error) {
        await this.markFailed(conversation.id, error);
        return;
      }
    } else {
      finalToolResult = {
        type: 'tool_result',
        tool_use_id: approval.toolUseId,
        is_error: true,
        content: 'This action was rejected by a human reviewer.',
      };
    }

    try {
      const result = await this.agentLoop.resume(messages, [
        ...snapshot.resolvedResults,
        finalToolResult,
      ]);
      await this.persistStepResult(conversation.id, result);
    } catch (error) {
      await this.markFailed(conversation.id, error);
    }
  }

  private async markFailed(conversationId: string, error: unknown) {
    this.logger.error(
      `Conversation ${conversationId} failed to resume`,
      error instanceof Error ? error.stack : String(error),
    );
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { status: 'FAILED' },
    });
  }

  private callAdsApi(
    toolName: string,
    input: Record<string, unknown>,
  ): Promise<unknown> {
    switch (toolName) {
      case 'update_campaign_budget':
        return this.ads.updateCampaignBudget(
          input as unknown as UpdateCampaignBudgetInput,
        );
      case 'pause_all_campaigns':
        return this.ads.pauseAllCampaigns(
          input as unknown as PauseAllCampaignsInput,
        );
      default:
        return Promise.reject(
          new Error(`No Ads API mapping for gated tool "${toolName}"`),
        );
    }
  }
}
