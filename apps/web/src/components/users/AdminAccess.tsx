'use client';

import { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { ApiError } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';

// Botão discreto no rodapé que abre o PIN do administrador.
export function AdminAccess() {
  const { login } = useAuth();
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function close() {
    setOpen(false);
    setPin('');
    setError(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login('Administrador', pin);
      close();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível entrar. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-auto self-end text-[10px] text-muted opacity-20 transition hover:opacity-100 focus:opacity-100"
      >
        ADM
      </button>
      <Modal open={open} onClose={close} title="Administrador">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <input
            autoFocus
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
            placeholder="PIN"
            aria-label="PIN do administrador"
            className="rounded-xl border border-surface-border bg-transparent px-4 py-2.5 text-center text-lg tracking-widest outline-none focus:border-accent"
          />
          {error && <p className="text-sm text-danger">{error}</p>}
          <button
            type="submit"
            disabled={submitting || pin.length !== 4}
            className="rounded-xl bg-accent px-4 py-2.5 font-medium text-white disabled:opacity-60"
          >
            {submitting ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      </Modal>
    </>
  );
}
