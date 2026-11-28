import { WhatsappConnectionsService } from './whatsapp-connections.service';
import { WhatsappConnectionsController } from './whatsapp-connections.controller';
import { Module } from '@nestjs/common';
import { MetaModule } from '../meta/meta.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { FunnelAdminController } from './funnel-admin.controller';
import { FunnelController } from './funnel.controller';
import { FunnelService } from './funnel.service';
import { WhatsappController } from './whatsapp.controller';
import { WhatsappMediaController } from './whatsapp-media.controller';
import { WhatsappService } from './whatsapp.service';
import { WhatsappWebhookService } from './whatsapp-webhook.service';

@Module({
  imports: [RealtimeModule, MetaModule],
  controllers: [
    WhatsappController,
    WhatsappConnectionsController,
    WhatsappMediaController,
    FunnelController,
    FunnelAdminController,
  ],
  providers: [WhatsappConnectionsService, WhatsappService, WhatsappWebhookService, FunnelService],
  exports: [WhatsappConnectionsService, WhatsappService, FunnelService],
})
export class WhatsappModule {}
