import { Controller, Get, Post, Query, Body, Res, HttpStatus, Param, Req, Headers } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request, Response } from 'express';
import { WhatsappWebhookService } from './whatsapp-webhook.service';
import { WhatsappConnectionsService } from './whatsapp-connections.service';

@Controller('webhooks/whatsapp')
export class WhatsappController {
  constructor(private readonly connections: WhatsappConnectionsService, private readonly webhookService: WhatsappWebhookService) {}

  @Get(':connectionId')
  async verifyWebhook(@Param('connectionId') id: string, @Query('hub.mode') mode: string, @Query('hub.verify_token') token: string, @Query('hub.challenge') challenge: string, @Res() response: Response) {
    if (mode === 'subscribe' && await this.connections.verifyToken(id, token)) return response.status(HttpStatus.OK).send(challenge);
    return response.status(HttpStatus.FORBIDDEN).send('Forbidden');
  }

  @Post(':connectionId')
  async receiveWebhook(@Param('connectionId') id: string, @Body() payload: unknown, @Req() request: RawBodyRequest<Request>, @Headers('x-hub-signature-256') signature?: string) {
    const connection = await this.connections.authenticateWebhook(id, request.rawBody, signature);
    await this.webhookService.handle(payload, connection);
    return { ok: true };
  }
}
