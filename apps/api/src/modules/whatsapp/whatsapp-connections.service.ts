import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHash, randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { PrismaService } from '../prisma/prisma.service';
import { SaveWhatsappConnectionDto } from './dto/save-whatsapp-connection.dto';

export const connectionSummary = { id: true, name: true, phoneNumberId: true, displayPhone: true, businessAccountId: true, graphApiVersion: true, isActive: true } as const;

@Injectable()
export class WhatsappConnectionsService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}

  private assertAdmin(user: AuthenticatedUser) {
    if (user.role !== 'ADMIN') throw new ForbiddenException('Somente administradores podem gerenciar conexões.');
  }

  async list(user: AuthenticatedUser) {
    this.assertAdmin(user);
    const connections = await this.prisma.whatsappConnection.findMany({ where: { organizationId: user.organizationId }, select: connectionSummary, orderBy: { createdAt: 'asc' } });
    const base = (this.config.get<string>('PUBLIC_API_URL') ?? 'http://localhost:4000').replace(/\/$/, '');
    return connections.map((c) => ({ ...c, webhookUrl: `${base}/api/v1/webhooks/whatsapp/${c.id}` }));
  }

  async save(user: AuthenticatedUser, dto: SaveWhatsappConnectionDto, id?: string) {
    this.assertAdmin(user);
    const existing = id ? await this.prisma.whatsappConnection.findFirst({ where: { id, organizationId: user.organizationId } }) : null;
    if (id && !existing) throw new NotFoundException('Conexão não encontrada.');
    if (!existing && (!dto.accessToken || !dto.appSecret || !dto.verifyToken)) throw new BadRequestException('Informe token de acesso, App Secret e token de verificação.');
    const data = {
      name: dto.name, displayPhone: dto.displayPhone, businessAccountId: dto.businessAccountId,
      graphApiVersion: dto.graphApiVersion, isActive: dto.isActive,
      ...(dto.accessToken ? { accessTokenEncrypted: this.encrypt(dto.accessToken) } : {}),
      ...(dto.appSecret ? { appSecretEncrypted: this.encrypt(dto.appSecret) } : {}),
      ...(dto.verifyToken ? { verifyTokenHash: this.hash(dto.verifyToken) } : {}),
    };
    if (existing && dto.phoneNumberId !== existing.phoneNumberId) throw new BadRequestException('Crie outra conexão para um Phone Number ID diferente.');
    try {
      const result = existing
        ? await this.prisma.whatsappConnection.update({ where: { id: existing.id }, data, select: connectionSummary })
        : await this.prisma.whatsappConnection.create({ data: { ...data, organizationId: user.organizationId, phoneNumberId: dto.phoneNumberId, accessTokenEncrypted: this.encrypt(dto.accessToken!), appSecretEncrypted: this.encrypt(dto.appSecret!), verifyTokenHash: this.hash(dto.verifyToken!) }, select: connectionSummary });
      return result;
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('Este Phone Number ID já está cadastrado.');
      throw error;
    }
  }

  async bindLegacy(user: AuthenticatedUser, id: string) {
    this.assertAdmin(user);
    await this.credentials(id, user.organizationId);
    // Explicit action: never guess which number owns the existing history.
    return this.prisma.conversation.updateMany({ where: { organizationId: user.organizationId, whatsappConnectionId: null }, data: { whatsappConnectionId: id } });
  }

  async credentials(id: string | null, organizationId?: string) {
    if (!id) throw new BadRequestException('Vincule a conversa a uma conexão WhatsApp antes de enviar.');
    const connection = await this.prisma.whatsappConnection.findFirst({ where: { id, ...(organizationId ? { organizationId } : {}), isActive: true } });
    if (!connection) throw new NotFoundException('Conexão WhatsApp indisponível.');
    return { ...connection, accessToken: this.decrypt(connection.accessTokenEncrypted), appSecret: this.decrypt(connection.appSecretEncrypted) };
  }

  async verifyToken(id: string, token: string) {
    const connection = await this.prisma.whatsappConnection.findFirst({ where: { id, isActive: true } });
    return !!token && !!connection && this.hash(token) === connection.verifyTokenHash;
  }

  async authenticateWebhook(id: string, rawBody: Buffer | undefined, signature?: string) {
    const connection = await this.credentials(id);
    if (!rawBody || !signature || !/^sha256=[a-f0-9]{64}$/.test(signature)) throw new ForbiddenException('Assinatura inválida.');
    const expected = createHmac('sha256', connection.appSecret).update(rawBody).digest();
    if (!timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'))) throw new ForbiddenException('Assinatura inválida.');
    return connection;
  }

  private hash(value: string) { return createHash('sha256').update(value).digest('hex'); }
  private key() {
    const key = this.config.get<string>('WHATSAPP_CREDENTIALS_KEY');
    if (!key || !/^[a-fA-F0-9]{64}$/.test(key)) throw new ServiceUnavailableException('Configure WHATSAPP_CREDENTIALS_KEY com 64 caracteres hexadecimais.');
    return Buffer.from(key, 'hex');
  }
  private encrypt(value: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64')).join('.');
  }
  private decrypt(value: string) {
    const [iv, tag, encrypted] = value.split('.').map((part) => Buffer.from(part, 'base64'));
    const decipher = createDecipheriv('aes-256-gcm', this.key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  }
}
