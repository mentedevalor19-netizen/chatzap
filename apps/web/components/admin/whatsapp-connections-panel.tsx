'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface Connection {
  id: string; name: string; displayPhone: string; phoneNumberId: string;
  businessAccountId: string; graphApiVersion: string; isActive: boolean; webhookUrl: string;
}
const blank = { name: '', displayPhone: '', phoneNumberId: '', businessAccountId: '', graphApiVersion: '', isActive: true, accessToken: '', appSecret: '', verifyToken: '' };
type Form = typeof blank;
const fields: Array<{ key: keyof Omit<Form, 'isActive'>; label: string; secret?: boolean; placeholder?: string }> = [
  { key: 'name', label: 'Nome da conexão', placeholder: 'Comercial' },
  { key: 'displayPhone', label: 'Número exibido', placeholder: '+55 34 99999-9999' },
  { key: 'phoneNumberId', label: 'Phone Number ID' },
  { key: 'businessAccountId', label: 'WhatsApp Business Account ID (WABA)' },
  { key: 'graphApiVersion', label: 'Versão da Graph API', placeholder: 'Versão utilizada no seu app Meta (vXX.0)' },
  { key: 'accessToken', label: 'Token de acesso', secret: true },
  { key: 'appSecret', label: 'App Secret do aplicativo Meta', secret: true },
  { key: 'verifyToken', label: 'Token de verificação do webhook (mínimo 16 caracteres)', secret: true },
];

export function WhatsappConnectionsPanel() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['whatsapp-connections'], queryFn: () => apiFetch<Connection[]>('/whatsapp/connections') });
  const [form, setForm] = useState<Form>({ ...blank });
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bindId, setBindId] = useState<string | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true);
    try {
      const { accessToken, appSecret, verifyToken, ...details } = form;
      await apiFetch(`/whatsapp/connections${editing ? `/${editing}` : ''}`, {
        method: editing ? 'PUT' : 'POST', body: JSON.stringify({ ...details,
          ...(accessToken ? { accessToken } : {}), ...(appSecret ? { appSecret } : {}), ...(verifyToken ? { verifyToken } : {}),
        }),
      });
      setForm({ ...blank }); setEditing(null);
      await client.invalidateQueries({ queryKey: ['whatsapp-connections'] });
      await client.invalidateQueries({ queryKey: ['conversations'] });
      toast.success('Conexão salva. Configure o webhook na Meta para receber mensagens.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }

  async function bind() {
    if (!bindId) return; setBusy(true);
    try {
      const result = await apiFetch<{ count: number }>(`/whatsapp/connections/${bindId}/bind-legacy`, { method: 'POST' });
      await client.invalidateQueries({ queryKey: ['conversations'] });
      toast.success(`${result.count} conversa(s) vinculada(s).`); setBindId(null);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível vincular.'); }
    finally { setBusy(false); }
  }

  return <section className="space-y-6">
    <div><h2 className="text-lg font-semibold">Conexões WhatsApp</h2>
      <p className="text-sm text-muted-foreground">Cadastre cada número oficial. As respostas usam o número que recebeu a conversa. Tokens ficam criptografados e não são exibidos novamente.</p></div>
    {query.isLoading && <p>Carregando conexões...</p>}
    {query.isError && <p role="alert">Não foi possível carregar as conexões. <Button variant="outline" onClick={() => void query.refetch()}>Tentar novamente</Button></p>}
    {query.data?.length === 0 && <p>Nenhum número cadastrado.</p>}
    <div className="space-y-3">{query.data?.map(c => <article key={c.id} className="space-y-2 rounded-md border p-4">
      <h3 className="font-semibold">{c.name} · {c.displayPhone} · {c.isActive ? 'Ativa' : 'Inativa'}</h3>
      <p className="text-xs text-muted-foreground">Phone Number ID: {c.phoneNumberId}</p>
      <label className="block text-sm">URL de callback do webhook<Input readOnly value={c.webhookUrl} onFocus={e => e.target.select()} /></label>
      <div className="flex flex-wrap gap-2"><Button disabled={busy} variant="outline" onClick={() => {
        setEditing(c.id); setForm({ name: c.name, displayPhone: c.displayPhone, phoneNumberId: c.phoneNumberId, businessAccountId: c.businessAccountId, graphApiVersion: c.graphApiVersion, isActive: c.isActive, accessToken: '', appSecret: '', verifyToken: '' });
      }}>Editar conexão</Button>
      <Button disabled={busy || !c.isActive} variant="outline" onClick={() => setBindId(c.id)}>Vincular histórico antigo</Button></div>
      {bindId === c.id && <div className="space-y-2 rounded-md bg-muted p-3"><p className="text-sm">Todas as conversas ainda sem conexão serão vinculadas a {c.name} ({c.displayPhone}). Use apenas se este for o número que atendia essas conversas antes da atualização.</p>
        <Button disabled={busy} onClick={() => void bind()}>Confirmar vínculo</Button>{' '}<Button disabled={busy} variant="outline" onClick={() => setBindId(null)}>Cancelar</Button></div>}
    </article>)}</div>
    <form onSubmit={save} className="space-y-4 rounded-md border p-4">
      <h3 className="font-semibold">{editing ? 'Editar conexão' : 'Adicionar número'}</h3>
      {editing && <p className="text-sm text-muted-foreground">Deixe os campos secretos vazios para manter as credenciais atuais. Para desativar, desmarque “Conexão ativa”.</p>}
      <div className="grid gap-4 md:grid-cols-2">{fields.map(field => <label key={field.key} className="space-y-1 text-sm">{field.label}
        <Input type={field.secret ? 'password' : 'text'} autoComplete={field.secret ? 'new-password' : 'off'} value={form[field.key]} placeholder={field.placeholder}
          required={!field.secret || !editing} disabled={busy || (field.key === 'phoneNumberId' && !!editing)}
          minLength={field.key === 'verifyToken' ? 16 : undefined} onChange={e => setForm(f => ({ ...f, [field.key]: e.target.value }))} />
      </label>)}</div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isActive} onChange={e => setForm(f => ({ ...f, isActive: e.target.checked }))} />Conexão ativa</label>
      <Button disabled={busy} type="submit">{busy ? 'Salvando...' : 'Salvar conexão'}</Button>{' '}
      {editing && <Button disabled={busy} variant="outline" type="button" onClick={() => { setEditing(null); setForm({ ...blank }); }}>Cancelar edição</Button>}
    </form>
    <p className="text-sm text-muted-foreground">Na Meta, configure a URL de callback e o mesmo token de verificação informado aqui; assine o campo messages. Números do mesmo aplicativo Meta podem compartilhar uma URL: mantenha o App Secret correspondente em todos os cadastros. Ao desativar a conexão usada como callback, configure a URL de outra conexão ativa na Meta.</p>
  </section>;
}
