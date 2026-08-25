import { Controller, Get, Param, Post } from '@nestjs/common';
import { ApprovalsService } from './approvals.service';

@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get()
  list() {
    return this.approvals.listPending();
  }

  @Get(':id')
  getOne(@Param('id') id: string) {
    return this.approvals.getById(id);
  }

  @Post(':id/approve')
  approve(@Param('id') id: string) {
    return this.approvals.approve(id);
  }

  @Post(':id/reject')
  reject(@Param('id') id: string) {
    return this.approvals.reject(id);
  }
}
