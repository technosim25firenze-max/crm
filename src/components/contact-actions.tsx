import { Mail, Phone } from "lucide-react";
import { CopyButton } from "@/components/copy-button";

/**
 * Telefono ed email da copiare con un clic (si contatta da altri dispositivi: niente app che si aprono).
 * `compact` = solo icone (schede ed elenchi); altrimenti si vede il valore.
 */
export function ContactActions({ phone, email, compact = false }: { phone?: string | null; email?: string | null; compact?: boolean }) {
  if (!phone && !email) return null;
  return (
    <div className="flex min-w-0 flex-wrap gap-1.5">
      {phone && <CopyButton compact={compact} text={phone} label={`Copia il numero ${phone}`} icon={compact ? <Phone size={14} aria-hidden="true" /> : undefined}>{phone}</CopyButton>}
      {email && <CopyButton compact={compact} text={email} label={`Copia l'email ${email}`} icon={compact ? <Mail size={14} aria-hidden="true" /> : undefined}>{email}</CopyButton>}
    </div>
  );
}
