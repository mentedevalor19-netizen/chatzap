import { Body, Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WhatsappConnectionsService } from './whatsapp-connections.service';
import { SaveWhatsappConnectionDto } from './dto/save-whatsapp-connection.dto';

@UseGuards(JwtAuthGuard)
@Controller('whatsapp/connections')
export class WhatsappConnectionsController {
  constructor(private readonly connections: WhatsappConnectionsService) {}
  @Get() list(@CurrentUser() user: AuthenticatedUser) { return this.connections.list(user); }
  @Post() create(@CurrentUser() user: AuthenticatedUser, @Body() dto: SaveWhatsappConnectionDto) { return this.connections.save(user, dto); }
  @Put(':id') update(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: SaveWhatsappConnectionDto) { return this.connections.save(user, dto, id); }
  @Post(':id/bind-legacy') bindLegacy(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.connections.bindLegacy(user, id); }
}
