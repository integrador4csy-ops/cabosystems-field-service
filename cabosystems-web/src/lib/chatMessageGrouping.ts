export function startsSenderGroup(
  messages: readonly { remitente_id: string; tipo?: string; created_at?: string }[],
  index: number
): boolean {
  if (index === 0) return true;
  const prev = messages[index - 1];
  const curr = messages[index];
  if (prev.remitente_id !== curr.remitente_id) return true;
  if (prev.tipo === 'sistema') return true;
  if (prev.created_at && curr.created_at) {
    if (new Date(prev.created_at).toDateString() !== new Date(curr.created_at).toDateString()) {
      return true;
    }
  }
  return false;
}
