import {
  BadRequestException,
  Body,
  Controller,
  Get,
  MessageEvent,
  Param,
  Post,
  Sse,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { ConversationsService } from './conversations.service';

interface CreateConversationBody {
  message?: string;
}

const TERMINAL_STATUSES = new Set([
  'COMPLETED',
  'FAILED',
  'MAX_TURNS_EXCEEDED',
]);

const SSE_POLL_INTERVAL_MS = 500;

@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Post()
  create(@Body() body: CreateConversationBody) {
    if (!body.message || body.message.trim().length === 0) {
      throw new BadRequestException('"message" is required');
    }
    return this.conversations.start(body.message);
  }

  @Get(':id')
  getOne(@Param('id') id: string) {
    return this.conversations.getById(id);
  }

  @Sse(':id/stream')
  stream(@Param('id') id: string): Observable<MessageEvent> {
    return new Observable<MessageEvent>((subscriber) => {
      let closed = false;

      const tick = async () => {
        if (closed) return;
        try {
          const conversation = await this.conversations.getById(id);
          subscriber.next({ data: conversation });
          if (TERMINAL_STATUSES.has(conversation.status)) {
            closed = true;
            subscriber.complete();
          }
        } catch (error) {
          closed = true;
          subscriber.error(error);
        }
      };

      void tick();
      const timer = setInterval(() => void tick(), SSE_POLL_INTERVAL_MS);

      return () => {
        closed = true;
        clearInterval(timer);
      };
    });
  }
}
