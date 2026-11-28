import { WhatsappConnectionsService } from './whatsapp-connections.service';
import { PrismaService } from '../prisma/prisma.service';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { MessageType } from '@prisma/client';

interface CloudApiResponse {
  messages?: Array<{ id: string }>;
}

interface MediaMessageOptions {
  type: Extract<MessageType, 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT'>;
  to: string;
  mediaId?: string;
  mediaUrl?: string;
  caption?: string;
  fileName?: string;
  audioAsVoice?: boolean;
}

interface TemplateMessageOptions {
  to: string;
  name: string;
  languageCode: string;
  components?: unknown[];
}

@Injectable()
export class WhatsappService {
  constructor(private readonly config: ConfigService, private readonly connections: WhatsappConnectionsService, private readonly prisma: PrismaService) {}

  async forConversation(organizationId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findFirst({ where: { id: conversationId, organizationId } });
    const credentials = await this.connections.credentials(conversation?.whatsappConnectionId ?? null, organizationId);
    return credentials.id;
  }

  async sendText(connectionId: string, to: string, text: string) {
    return this.sendMessage(connectionId, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: {
        preview_url: true,
        body: text,
      },
    });
  }

  async sendMedia(connectionId: string, options: MediaMessageOptions) {
    const field = options.type.toLowerCase();
    const payload: Record<string, unknown> = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: options.to,
      type: field,
      [field]: {
        ...(options.mediaId ? { id: options.mediaId } : { link: options.mediaUrl }),
        ...(options.caption && field !== 'audio' ? { caption: options.caption } : {}),
        ...(options.fileName && field === 'document' ? { filename: options.fileName } : {}),
        ...(options.audioAsVoice && field === 'audio' ? { voice: true } : {}),
      },
    };

    return this.sendMessage(connectionId, payload);
  }

  async sendLocation(
    connectionId: string,
    to: string,
    location: { latitude: number; longitude: number; name?: string; address?: string },
  ) {
    return this.sendMessage(connectionId, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'location',
      location,
    });
  }

  async sendContact(connectionId: string, to: string, contacts: unknown[]) {
    return this.sendMessage(connectionId, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'contacts',
      contacts,
    });
  }

  async sendTemplate(connectionId: string, options: TemplateMessageOptions) {
    return this.sendMessage(connectionId, {
      messaging_product: 'whatsapp',
      to: options.to,
      type: 'template',
      template: {
        name: options.name,
        language: {
          code: options.languageCode,
        },
        ...(options.components?.length ? { components: options.components } : {}),
      },
    });
  }

  async markIncomingAsRead(connectionId: string, messageId: string) {
    return this.sendMessage(connectionId, {
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: messageId,
    });
  }

  async uploadMedia(connectionId: string, file: Express.Multer.File) {
    const credentials = await this.connections.credentials(connectionId);
    const phoneNumberId = credentials.phoneNumberId;
    const form = new FormData();
    const blob = new Blob([new Uint8Array(file.buffer)], { type: file.mimetype });
    form.append('file', blob, file.originalname);
    form.append('messaging_product', 'whatsapp');
    form.append('type', file.mimetype);

    const response = await fetch(`${this.graphBase(credentials.graphApiVersion)}/${phoneNumberId}/media`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${credentials.accessToken}`,
      },
      body: form,
    });

    if (!response.ok) {
      
      throw new ServiceUnavailableException(`WhatsApp media upload failed: ${response.status}`);
    }

    return response.json() as Promise<{ id: string }>;
  }

  async resolveMediaUrl(connectionId: string, mediaId: string) {
    const credentials = await this.connections.credentials(connectionId);
    const response = await fetch(`${this.graphBase(credentials.graphApiVersion)}/${mediaId}`, {
      headers: {
        Authorization: `Bearer ${credentials.accessToken}`,
      },
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as { url?: string; mime_type?: string };
    return data.url ? { url: data.url, mimeType: data.mime_type } : null;
  }

  getPublicMediaUrl(mediaId: string) {
    const baseUrl = this.config.get<string>('PUBLIC_API_URL') ?? 'http://localhost:4000';
    return `${baseUrl}/api/v1/whatsapp/media/${encodeURIComponent(mediaId)}`;
  }

  async downloadMedia(mediaId: string) {
    const message = await this.prisma.message.findFirst({ where: { mediaId }, select: { conversation: { select: { whatsappConnectionId: true } } } });
    const credentials = await this.connections.credentials(message?.conversation.whatsappConnectionId ?? null);
    const resolved = await this.resolveMediaUrl(credentials.id, mediaId);

    if (!resolved?.url) {
      throw new ServiceUnavailableException('WhatsApp media URL could not be resolved');
    }

    const response = await fetch(resolved.url, {
      headers: {
        Authorization: `Bearer ${credentials.accessToken}`,
      },
    });

    if (!response.ok) {
      
      throw new ServiceUnavailableException(`WhatsApp media download failed: ${response.status}`);
    }

    const arrayBuffer = await response.arrayBuffer();

    return {
      buffer: Buffer.from(arrayBuffer),
      mimeType:
        response.headers.get('content-type') ?? resolved.mimeType ?? 'application/octet-stream',
      contentLength: response.headers.get('content-length'),
    };
  }

  private async sendMessage(connectionId: string, payload: Record<string, unknown>) {
    const credentials = await this.connections.credentials(connectionId);
    const phoneNumberId = credentials.phoneNumberId;
    const response = await fetch(`${this.graphBase(credentials.graphApiVersion)}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${credentials.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      
      throw new ServiceUnavailableException(`WhatsApp Cloud API failed: ${response.status}`);
    }

    const data = (await response.json()) as CloudApiResponse;
    return data.messages?.[0]?.id ?? null;
  }

  private graphBase(version: string) {
    return `https://graph.facebook.com/${version}`;
  }
}
